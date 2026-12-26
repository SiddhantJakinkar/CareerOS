import { DOMAIN_LABELS } from '../constants/interviewDomains.js';
import { Request, Response, NextFunction } from 'express';
import { Profile } from '../models/Profile.js';
import { Resume } from '../models/Resume.js';
import { Application } from '../models/Application.js';
import { Interview } from '../models/Interview.js';
import { CodingResult } from '../models/CodingResult.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { Report } from '../models/Report.js';
import { rankedJobs, syncRecommendationScores } from '../services/recommendation.service.js';
import { getRecommendedJobs } from '../services/job.service.js';
import { Types, trusted } from 'mongoose';
import { AppError } from '../middleware/errorHandler.js';
import { cacheGetOrSet, CacheKey, CacheTTL } from '../utils/cache.js';

async function loadDashboard(userId: string) {
  const profileQuery = Profile.findOne({ userId }).exec();
  const [profile, resume, applications, interviews, codingResults, activities, recommendedJobs, gap, counts] =
    await Promise.all([
      profileQuery,
      Resume.findOne({ userId, isActive: true, generatedForJobId: null }).sort({ createdAt: -1 }).lean(),
      Application.find({ userId, status: trusted({ $ne: 'saved' }) }).populate('jobId').sort({ updatedAt: -1 }).limit(10).lean(),
      Interview.find({ userId, status: 'completed' }).sort({ completedAt: -1 }).limit(5).lean(),
      CodingResult.find({ userId }).sort({ completedAt: -1 }).limit(5).lean(),
      ActivityLog.find({ userId }).sort({ createdAt: -1 }).limit(10).lean(),
      profileQuery.then((doc) => doc ? getRecommendedJobs(userId, 5, doc) : []),
      Report.findOne({ userId, type: 'skill_gap' }).sort({ createdAt: -1 }).select('data.missingSkills').lean(),
      Application.aggregate<{ _id: string; count: number }>([
        { $match: { userId: new Types.ObjectId(userId) } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

  if (!profile) throw new AppError('Profile not found', 404);

  const missing = gap?.data?.missingSkills;
  const skillGaps = Array.isArray(missing) ? missing.filter((s) => typeof s === 'string').slice(0, 5) : [];
  const count = (...statuses: string[]) => counts.reduce((sum, row) =>
    sum + (!statuses.length || statuses.includes(row._id) ? row.count : 0), 0);
  const applicationStats = {
    total: count() - count('saved'),
    applied: count('applied'),
    interviews: count('interview_scheduled', 'technical_round', 'hr_round'),
    selected: count('selected', 'offer_received'),
    rejected: count('rejected'),
  };

  return {
    placementReadiness: profile.placementReadinessScore,
    scores: {
      ats: profile.atsScore,
      coding: profile.codingScore,
      interview: profile.interviewScore,
      jobMatch: profile.jobMatchScore,
    },
    resume: resume?.analyzedAt || resume?.analysis?.summary || resume?.analysis?.atsScore
      ? {
          atsScore: resume.analysis.atsScore ?? 0,
          status: 'analyzed',
          topSkills: (resume.analysis.extractedSkills ?? []).slice(0, 5),
        }
      : { atsScore: 0, status: resume ? 'pending' : 'not_uploaded', topSkills: [] },
    recommendedJobs,
    skillGaps,
    academicStream: profile.academicStream,
    codingProgress: codingResults,
    interviewProgress: interviews,
    applications,
    applicationStats,
    recentActivities: activities,
  };
}

export async function getDashboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const data = await cacheGetOrSet(CacheKey.dashboard(userId), CacheTTL.MEDIUM, () =>
      loadDashboard(userId)
    );

    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function getReports(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const reports = await Report.find({ userId: req.user!.userId }).sort({ createdAt: -1 });
    res.json({ success: true, data: reports });
  } catch (error) {
    next(error);
  }
}

export async function getAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;

    const progress = req.query.view === 'progress';
    const reportQuery = Report.find({ userId }).sort({ createdAt: -1 });
    if (progress) {
      // Include historical feedback without sending full answer submissions or profile content.
      reportQuery.select([
        'title type score createdAt data.result._id data.interviewId',
        'data.summary data.missingKeywords data.suggestions data.missingSkills data.recommendations',
        'data.headline.suggestions data.about.suggestions data.skills.suggestions',
        'data.experience.suggestions data.projects.suggestions data.overallSuggestions',
      ].join(' '));
    } else {
      reportQuery.limit(50);
    }

    const [reports, codingResults, interviews, profile] = await Promise.all([
      reportQuery.lean(),
      CodingResult.find({ userId }).sort({ completedAt: -1 })
        .select('completedAt percentage category testId weakAreas recommendations')
        .populate<{ testId: { title: string; isPersonalized: boolean } | null }>('testId', 'title isPersonalized').lean(),
      Interview.find({ userId, status: 'completed' }).sort({ completedAt: -1 })
        .select('completedAt createdAt overallScore domain feedback suggestions focusAreas').lean(),
      Profile.findOne({ userId }).select(
        'userId academicStream skills education careerPreferences placementReadinessScore atsScore codingScore interviewScore jobMatchScore'
      ),
    ]);

    if (profile) await syncRecommendationScores(profile, await rankedJobs(profile, true));

    const placementTrend = reports
      .filter(r => r.type === 'placement_readiness' && Number.isFinite(r.score))
      .map(r => ({ date: r.createdAt, score: r.score }));

    res.json({
      success: true,
      data: {
        placementReadiness: profile?.placementReadinessScore ?? 0,
        scores: {
          ats: profile?.atsScore ?? 0,
          coding: profile?.codingScore ?? 0,
          interview: profile?.interviewScore ?? 0,
          jobMatch: profile?.jobMatchScore ?? 0,
        },
        codingHistory: codingResults.map((r) => ({
          date: r.completedAt,
          score: r.percentage,
          category: r.category,
          _id: r._id,
          title: r.testId?.title ?? r.category,
          personalized: r.testId?.isPersonalized,
          weakAreas: r.weakAreas,
          suggestions: r.recommendations,
        })),
        interviewHistory: interviews.map((i) => ({
          date: i.completedAt ?? i.createdAt,
          score: i.overallScore,
          domain: i.domain,
          _id: i._id,
          title: DOMAIN_LABELS[i.domain] ?? i.domain,
          feedback: i.feedback,
          weakAreas: i.focusAreas,
          suggestions: i.suggestions,
        })),
        placementTrend,
        reports,
      },
    });
  } catch (error) {
    next(error);
  }
}
