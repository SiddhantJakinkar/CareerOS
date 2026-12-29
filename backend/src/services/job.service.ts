import { AppError } from '../middleware/errorHandler.js';
import { isClosed, openListings } from '../jobs/catalogRules.js';
import { trusted } from 'mongoose';
import { Job, IJob } from '../models/Job.js';
import { Profile, type IProfile } from '../models/Profile.js';
import { rankedJobs, MatchScoreBreakdown, syncRecommendationScores } from './recommendation.service.js';
import { escapeRegex, sanitizeMongoQuery } from '../utils/sanitize.js';
import {
  fetchJobsFromNetwork,
  getJobSyncStatus,
  type NetworkFetchOptions,
  type NetworkFetchStats,
} from '../jobs/jobFetcher.js';
import { env } from '../config/env.js';
import {
  buildIndiaLocationMongoQuery,
} from '../constants/indiaJobs.js';

export interface JobWithMatch extends IJob {
  matchScore?: MatchScoreBreakdown;
}

export interface JobSearchFilters {
  search?: string;
  location?: string;
  experience?: string;
  jobType?: string;
  workMode?: string;
  remote?: boolean;
  salaryMin?: number;
  page?: number;
  limit?: number;
  live?: boolean;
  forceFetch?: boolean;
  userId?: string;
}

export interface JobSearchResult {
  jobs: IJob[];
  total: number;
  fetchedFromNetwork?: NetworkFetchStats;
}

function resolveSearchLocation(filters: JobSearchFilters, profile: IProfile | null): string {
  if (filters.location?.trim()) {
    const loc = filters.location.trim();
    return loc === 'India (All)' ? 'India' : loc;
  }
  if (profile?.careerPreferences?.preferredLocations?.[0]) return profile.careerPreferences.preferredLocations[0];
  if (profile?.location?.trim()) return profile.location.trim();
  return env.DEFAULT_JOB_COUNTRY || 'India';
}

function applyIndiaOnlyLocation(query: Record<string, unknown>, cityFilter?: string): void {
  const filter = cityFilter?.trim() === 'India (All)' ? 'India' : cityFilter;
  Object.assign(query, buildIndiaLocationMongoQuery(filter || 'India'));
}

async function runJobQuery(
  filters: JobSearchFilters
): Promise<{ jobs: IJob[]; total: number }> {
  const page = filters.page ?? 1;
  const limit = Math.min(filters.limit ?? 20, 50);
  const skip = (page - 1) * limit;

  const query: Record<string, unknown> = openListings();

  if (filters.search) {
    const sanitized = sanitizeMongoQuery(filters.search);
    query.$text = trusted({ $search: sanitized });
  }
  // CareerOS is India-only — always restrict to Indian locations
  applyIndiaOnlyLocation(query, filters.location || 'India');
  if (filters.experience) {
    query.experience = new RegExp(escapeRegex(sanitizeMongoQuery(filters.experience)), 'i');
  }
  if (filters.jobType) {
    const jobTypePatterns: Record<string, RegExp> = {
      internship: /intern(ship)?/i,
      'full-time': /full[- ]?time|fulltime/i,
      'part-time': /part[- ]?time|parttime/i,
      contract: /contract(or)?/i,
    };
    const pattern = jobTypePatterns[filters.jobType];
    query.jobType = pattern ?? filters.jobType;
  }
  if (filters.workMode) query.workMode = filters.workMode;
  if (filters.remote) query.workMode = 'remote';
  if (filters.salaryMin) query.salaryMin = trusted({ $gte: filters.salaryMin });

  let [jobs, total] = await Promise.all([
    Job.find(query).sort({ postedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Job.countDocuments(query),
  ]);

  if (filters.search && total === 0) {
    const sanitized = escapeRegex(sanitizeMongoQuery(filters.search));
    const regexQuery: Record<string, unknown> = {
      ...query,
      $or: [
        { title: new RegExp(sanitized, 'i') },
        { company: new RegExp(sanitized, 'i') },
        { description: new RegExp(sanitized, 'i') },
      ],
    };
    delete regexQuery.$text;

    [jobs, total] = await Promise.all([
      Job.find(regexQuery).sort({ postedAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
      Job.countDocuments(regexQuery),
    ]);
  }

  return { jobs: jobs as unknown as IJob[], total };
}

export async function syncOnlineJobs(
  options: NetworkFetchOptions,
  force = false
): Promise<NetworkFetchStats> {
  return fetchJobsFromNetwork(options, force);
}

export async function searchJobs(filters: JobSearchFilters): Promise<JobSearchResult> {
  // Students always read the catalog, even when an older client sends live/forceFetch.
  const profile = !filters.location?.trim() && filters.userId
    ? await Profile.findOne({ userId: filters.userId }) : null;
  const resolvedLocation = resolveSearchLocation(filters, profile);

  const { jobs, total } = await runJobQuery({
    ...filters,
    location: filters.location || resolvedLocation,
  });
  return { jobs, total };
}

export async function getRecommendedJobs(userId: string, limit = 10, currentProfile?: IProfile): Promise<JobWithMatch[]> {
  const profile = currentProfile ?? await Profile.findOne({ userId });
  if (!profile) return [];

  const scored = await rankedJobs(profile);
  await syncRecommendationScores(profile, scored);

  return scored.slice(0, limit) as unknown as JobWithMatch[];
}

export async function getTrendingJobs(limit = 10): Promise<IJob[]> {
  const indiaQuery = { ...openListings(), ...buildIndiaLocationMongoQuery('India') };
  const jobs = await Job.find({ ...indiaQuery, isTrending: true }).sort({ viewCount: -1 }).limit(limit).lean();
  return jobs as unknown as IJob[];
}

export async function getLatestJobs(limit = 20): Promise<IJob[]> {
  const indiaQuery = { ...openListings(), ...buildIndiaLocationMongoQuery('India') };
  const jobs = await Job.find(indiaQuery).sort({ postedAt: -1, _id: -1 }).limit(limit).lean();
  return jobs as unknown as IJob[];
}

export async function getJobSyncStatusInfo() {
  return getJobSyncStatus();
}

export async function requireOpenJob(jobId: string) {
  const job = await Job.findById(jobId);
  if (!job) throw new AppError('Job not found', 404);
  if (isClosed(job)) throw new AppError('This listing is no longer available to save.', 410);
}

export async function getJobById(jobId: string): Promise<IJob | null> {
  // A view is not a content edit. Avoid invalidating concurrent catalog updates.
  return Job.findByIdAndUpdate(jobId, { $inc: { viewCount: 1 } }, { new: true, timestamps: false });
}
