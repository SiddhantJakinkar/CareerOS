import { openListings } from '../jobs/catalogRules.js';
import { Job, type IJob } from '../models/Job.js';
import { buildIndiaLocationMongoQuery } from '../constants/indiaJobs.js';
import { Profile, IProfile } from '../models/Profile.js';
import { Resume } from '../models/Resume.js';
import { CodingResult } from '../models/CodingResult.js';
import { Interview } from '../models/Interview.js';
import { logger } from '../utils/logger.js';
import { getAllSkillsFromProfile, getReadinessWeights, isTechStream } from '../constants/academicStreams.js';
import { CacheKey, cacheDel, invalidateDashboard, invalidateUserCaches } from '../utils/cache.js';

export function getAllSkills(profile: IProfile): string[] {
  return getAllSkillsFromProfile(profile);
}

const techWeights = { skillsMatch: 40, preferencesMatch: 20, educationMatch: 15, codingScore: 10, interviewScore: 10, locationMatch: 5 };
const otherWeights = { ...techWeights, skillsMatch: 45, codingScore: 5 };

function normalizedWords(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();
}

function includesPhrase(text: string, phrase: string) {
  return !!phrase && (' ' + text + ' ').includes(' ' + phrase + ' ');
}

export interface MatchScoreBreakdown {
  weights: typeof techWeights;
  skillsMatch: number;
  preferencesMatch: number;
  educationMatch: number;
  codingScore: number;
  interviewScore: number;
  locationMatch: number;
  totalScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  reason: string;
}

export function calculateJobMatch(
  profile: IProfile,
  jobSkills: string[],
  jobTitle: string,
  jobLocation: string,
  jobType: string,
  jobWorkMode: string
): MatchScoreBreakdown {
  const userSkills = new Set(getAllSkills(profile).map((s) => s.trim().toLowerCase()).filter(Boolean));
  const requiredSkills = [...new Set(jobSkills.map((s) => s.trim().toLowerCase()).filter(Boolean))];

  let skillsMatch: number;
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  if (requiredSkills.length > 0) {
    for (const skill of requiredSkills) {
      if (userSkills.has(skill)) {
        matchedSkills.push(skill);
      } else {
        missingSkills.push(skill);
      }
    }
    skillsMatch = Math.round((matchedSkills.length / requiredSkills.length) * 100);
  } else {
    skillsMatch = 50;
  }

  let preferencesMatch = 0;
  const prefs = profile.careerPreferences;
  const targetRole = normalizedWords(prefs?.targetRole ?? '');
  if (includesPhrase(normalizedWords(jobTitle), targetRole)) {
    preferencesMatch += 50;
  }
  if (prefs?.jobType === jobType) preferencesMatch += 25;
  if (prefs?.workMode === jobWorkMode) preferencesMatch += 25;
  preferencesMatch = Math.min(preferencesMatch, 100);

  let educationMatch = 50;
  if (profile.education.degree) educationMatch += 25;
  if (profile.education.branch) educationMatch += 25;
  educationMatch = Math.min(educationMatch, 100);

  const codingScore = profile.codingScore || 0;
  const interviewScore = profile.interviewScore || 0;

  let locationMatch = 50;
  const preferred = (prefs?.preferredLocations ?? []).map(normalizedWords).filter(Boolean);
  const location = normalizedWords(jobLocation);
  if (location && preferred.some(l => includesPhrase(location, l) || includesPhrase(l, location))) {
    locationMatch = 100;
  } else if (jobWorkMode === 'remote') {
    locationMatch = 90;
  }

  const weights = isTechStream(profile.academicStream) ? techWeights : otherWeights;
  const factors = { skillsMatch, preferencesMatch, educationMatch, codingScore, interviewScore, locationMatch };
  const weightedSum = (Object.keys(weights) as Array<keyof typeof weights>)
    .reduce((sum, key) => sum + factors[key] * weights[key], 0);
  const totalScore = Math.round(weightedSum / 100);

  const reasons: string[] = [];
  if (matchedSkills.length > 0) reasons.push(`Skills match: ${matchedSkills.slice(0, 3).join(', ')}`);
  if (preferencesMatch >= 50) reasons.push('Career preferences aligned');
  if (locationMatch === 100) reasons.push('Location preference matched');
  else if (locationMatch === 90) reasons.push('Remote role');

  return {
    weights,
    skillsMatch,
    preferencesMatch: Math.round(preferencesMatch),
    educationMatch: Math.round(educationMatch),
    codingScore,
    interviewScore,
    locationMatch: Math.round(locationMatch),
    totalScore,
    matchedSkills,
    missingSkills,
    reason: reasons.join('. ') || 'Based on profile analysis',
  };
}

export function readinessScore(profile: IProfile): number {
  const weights = getReadinessWeights(profile.academicStream);
  return Math.round(
    profile.atsScore * weights.ats +
      profile.codingScore * weights.assessment +
      profile.interviewScore * weights.interview +
      profile.jobMatchScore * weights.jobMatch
  );
}

type RankedJob = Pick<IJob, '_id' | 'company' | 'title' | 'skills' | 'location' | 'jobType' | 'workMode'> & { matchScore: MatchScoreBreakdown };

export async function rankedJobs(profile: IProfile, summaryOnly = false): Promise<RankedJob[]> {
  const query = Job.find({ ...openListings(), ...buildIndiaLocationMongoQuery('India') }).sort({ postedAt: -1, _id: -1 }).limit(100);
  if (summaryOnly) query.select('title company skills location jobType workMode');
  const jobs = await query.lean();
  return jobs.map(job => ({
    ...job,
    matchScore: calculateJobMatch(profile, job.skills ?? [], job.title, job.location, job.jobType, job.workMode),
  })).sort((a, b) => b.matchScore.totalScore - a.matchScore.totalScore);
}

function applyMatch(profile: IProfile, matches: RankedJob[]) {
  profile.jobMatchScore = matches[0]?.matchScore.totalScore ?? 0;
  profile.placementReadinessScore = readinessScore(profile);
}

// Recommendations, the dashboard and progress reports should agree after a job catalog change.
export async function syncRecommendationScores(profile: IProfile, matches: RankedJob[]) {
  const { jobMatchScore, placementReadinessScore } = profile;
  applyMatch(profile, matches);
  if (jobMatchScore === profile.jobMatchScore && placementReadinessScore === profile.placementReadinessScore) return;
  await profile.save();
  const id = profile.userId.toString();
  await Promise.all([invalidateDashboard(id), cacheDel(CacheKey.profile(id))]);
}

export async function refreshProfileScores(profile: IProfile) {
  applyMatch(profile, await rankedJobs(profile, true));
  await profile.save();
  await invalidateUserCaches(profile.userId.toString());
  return profile.placementReadinessScore;
}

export async function updatePlacementReadiness(userId: string): Promise<number> {
  const profile = await Profile.findOne({ userId });
  if (!profile) return 0;

  const latestResume = await Resume.findOne({ userId, isActive: true, generatedForJobId: null }, 'analysis.atsScore').sort({ createdAt: -1, _id: -1 });
  if (latestResume?.analysis?.atsScore != null) {
    profile.atsScore = latestResume.analysis.atsScore;
  }

  const latestCoding = await CodingResult.findOne({ userId }, 'percentage').sort({ completedAt: -1, _id: -1 });
  if (latestCoding) {
    profile.codingScore = latestCoding.percentage;
  }

  const latestInterview = await Interview.findOne({ userId, status: 'completed' }, 'overallScore').sort({ completedAt: -1, _id: -1 });
  if (latestInterview) {
    profile.interviewScore = latestInterview.overallScore;
  }

  return refreshProfileScores(profile);
}

export async function logActivity(
  userId: string,
  action: string,
  entity: string,
  entityId?: string,
  metadata?: Record<string, unknown>
): Promise<void> {
  try {
    const { ActivityLog } = await import('../models/ActivityLog.js');
    await ActivityLog.create({ userId, action, entity, entityId, metadata });
  } catch (error) {
    logger.warn('Failed to log activity', { error });
  }
}

export async function createNotification(
  userId: string,
  title: string,
  message: string,
  type: 'job_match' | 'resume_analysis' | 'interview' | 'application' | 'roadmap' | 'system',
  link?: string
): Promise<void> {
  try {
    const { Notification } = await import('../models/Notification.js');
    await Notification.create({ userId, title, message, type, link });
  } catch (error) {
    logger.warn('Failed to create notification', { error });
  }
}
