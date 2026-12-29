import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';
import {
  searchJobs,
  requireOpenJob,
  getRecommendedJobs,
  getTrendingJobs,
  getLatestJobs,
  getJobById,
  syncOnlineJobs,
  getJobSyncStatusInfo,
} from '../services/job.service.js';
import { Job } from '../models/Job.js';
import { getAllSkillsFromProfile } from '../constants/academicStreams.js';
import { inferInterviewDomainFromJob, DOMAIN_LABELS } from '../constants/interviewDomains.js';
import { SavedJob } from '../models/SavedJob.js';
import { Application } from '../models/Application.js';
import { Profile } from '../models/Profile.js';
import { calculateJobMatch, logActivity } from '../services/recommendation.service.js';
import { analyzeJobMatch } from '../ai/prompts/index.js';
import { AppError } from '../middleware/errorHandler.js';
import { invalidateDashboard } from '../utils/cache.js';

const booleanFlag = z.union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

export const jobSearchSchema = z.object({
  search: z.string().trim().max(120).optional(),
  location: z.string().trim().max(100).optional(),
  experience: z.string().trim().max(60).optional(),
  jobType: z.string().trim().max(40).optional(),
  workMode: z.preprocess((value) => value === '' ? undefined : value, z.enum(['remote', 'hybrid', 'onsite']).optional()),
  remote: booleanFlag.optional(),
  salaryMin: z.coerce.number().min(0).max(100_000_000).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  live: booleanFlag.optional(),
  forceFetch: booleanFlag.optional(),
});

export const jobSyncSchema = z.object({
  search: z.string().trim().max(120).optional(),
  location: z.string().trim().max(100).optional(),
  jobType: z.string().trim().max(40).optional(),
  forceFetch: booleanFlag.optional(),
});

export async function listJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await searchJobs({
      ...(req.query as z.infer<typeof jobSearchSchema>),
      userId: req.user?.userId,
    });
    res.json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
}

export async function syncJobsFromNetwork(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body as z.infer<typeof jobSyncSchema>;
    const profile = req.user?.userId
      ? await Profile.findOne({ userId: req.user.userId })
      : null;

    const stats = await syncOnlineJobs(
      {
        search: body.search,
        location: body.location || profile?.location || profile?.careerPreferences?.preferredLocations?.[0] || 'India',
        jobType: body.jobType,
        academicStream: profile?.academicStream,
        targetRole: profile?.careerPreferences?.targetRole,
      },
      body.forceFetch ?? false
    );

    res.json({ success: true, data: stats });
  } catch (error) {
    next(error);
  }
}

export async function getSyncStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const status = await getJobSyncStatusInfo();
    res.json({ success: true, data: status });
  } catch (error) {
    next(error);
  }
}

export async function getRecommended(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobs = await getRecommendedJobs(req.user!.userId);
    res.json({ success: true, data: jobs });
  } catch (error) {
    next(error);
  }
}

export async function getTrending(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobs = await getTrendingJobs();
    res.json({ success: true, data: jobs });
  } catch (error) {
    next(error);
  }
}

export async function getLatest(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobs = await getLatestJobs();
    res.json({ success: true, data: jobs });
  } catch (error) {
    next(error);
  }
}

export async function getJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobId = String(req.params.id);
    const job = await getJobById(jobId);
    if (!job) throw new AppError('Job not found', 404);

    let matchAnalysis = null;
    if (req.user) {
      const profile = await Profile.findOne({ userId: req.user.userId });
      if (profile) {
        const algorithmic = calculateJobMatch(
          profile,
          job.skills,
          job.title,
          job.location,
          job.jobType,
          job.workMode
        );
        matchAnalysis = { algorithmic };
      }
    }

    const domain = inferInterviewDomainFromJob(job);
    res.json({ success: true, data: { job, matchAnalysis, practiceDomain: { id: domain, label: DOMAIN_LABELS[domain] } } });
  } catch (error) {
    next(error);
  }
}

export async function getJobMatchAnalysis(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jobId = String(req.params.id);
    const job = await Job.findById(jobId);
    if (!job) throw new AppError('Job not found', 404);

    const profile = await Profile.findOne({ userId: req.user!.userId });
    if (!profile) throw new AppError('Profile not found', 404);

    const algorithmic = calculateJobMatch(
      profile,
      job.skills,
      job.title,
      job.location,
      job.jobType,
      job.workMode
    );

    const profileData = JSON.stringify({
      skills: getAllSkillsFromProfile(profile),
      education: profile.education,
      preferences: profile.careerPreferences,
    });

    const aiAnalysis = await analyzeJobMatch(req.user!.userId, profileData, JSON.stringify({
      title: job.title, company: job.company, skills: job.skills, description: job.description,
    }));

    res.json({ success: true, data: { algorithmic, ai: aiAnalysis } });
  } catch (error) {
    next(error);
  }
}

export async function saveJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    const jobId = String(req.params.id);

    await requireOpenJob(jobId);
    const saved = await SavedJob.findOneAndUpdate(
      { userId, jobId },
      { userId, jobId },
      { upsert: true, new: true }
    );

    await Application.findOneAndUpdate(
      { userId, jobId },
      {
        $setOnInsert: { status: 'saved', timeline: [{ status: 'saved', date: new Date() }] },
      },
      { upsert: true, new: true }
    );

    await invalidateDashboard(userId);
    await logActivity(userId, 'save', 'job', jobId);
    res.json({ success: true, data: saved });
  } catch (error) {
    next(error);
  }
}

export async function unsaveJob(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!.userId;
    await SavedJob.deleteOne({ userId, jobId: req.params.id });
    await invalidateDashboard(userId);
    res.json({ success: true, message: 'Job unsaved' });
  } catch (error) {
    next(error);
  }
}

export async function getSavedJobs(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const saved = await SavedJob.find({ userId: req.user!.userId }).populate('jobId');
    res.json({ success: true, data: saved });
  } catch (error) {
    next(error);
  }
}
