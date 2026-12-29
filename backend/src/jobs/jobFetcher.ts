import { trusted } from 'mongoose';
import { env } from '../config/env.js';
import { cacheDelPrefix } from '../utils/cache.js';
import { Job } from '../models/Job.js';
import { JobSyncLog } from '../models/JobSyncLog.js';
import { logger } from '../utils/logger.js';
import { escapeRegex, sanitizeForAI } from '../utils/sanitize.js';
import { getDefaultTargetRole } from '../constants/academicStreams.js';
import {
  isIndiaJob,
  normalizeIndiaLocation,
} from '../constants/indiaJobs.js';
import { openListings } from './catalogRules.js';
import { reserveSearch } from './feedSchedule.js';
import { refreshCatalog } from './maintainCatalog.js';
import { storeListing } from './storeListing.js';
import { inferJobPublisher } from './jobPublisher.js';
import { scheduledJSearch } from './jsearchClient.js';
import { acceptIndiaJob, resolveIndiaLocation } from './indiaJobFilter.js';
import { adzunaRow, jsearchRow, remotiveRow, validRows } from './providerRows.js';
import { inferWorkMode } from './workMode.js';

export interface NetworkFetchOptions {
  search?: string;
  location?: string;
  jobType?: string;
  academicStream?: string;
  targetRole?: string;
}

export interface NetworkFetchStats {
  remotive: number;
  arbeitnow: number;
  jsearch: number;
  remoteok: number;
  adzuna: number;
  skipped?: boolean;
}

const FETCH_COOLDOWN_MS = 3 * 60 * 1000;
let lastFetchKey = '';
let lastFetchTime = 0;
let syncInProgress = false;

function defaultJobLocation(options: NetworkFetchOptions): string {
  return options.location?.trim() || env.DEFAULT_JOB_COUNTRY || 'India';
}

function mustBeIndiaJob(location: string, description: string, country?: string): boolean {
  return acceptIndiaJob(location, description, country);
}

const commonSkills = [
  'Java', 'Python', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'Spring Boot',
  'MongoDB', 'PostgreSQL', 'AWS', 'Docker', 'Kubernetes', 'SQL', 'Git',
  'Angular', 'Vue', 'Django', 'Flask', 'Express', 'GraphQL', 'REST', 'CI/CD',
  'Machine Learning', 'AI', 'Data Science', 'TensorFlow', 'PyTorch',
  'Accounting', 'Finance', 'Marketing', 'Sales', 'HR', 'Legal', 'Nursing',
  'Communication', 'Excel', 'Tally', 'SAP', 'Research', 'Content Writing',
].map(skill => ({ skill, pattern: new RegExp('\\b' + escapeRegex(skill) + '\\b', 'i') }));

function extractSkillsFromText(text: string): string[] {
  return commonSkills.filter(({ pattern }) => pattern.test(text)).map(({ skill }) => skill);
}

function normalizeJobType(raw?: string): string {
  const value = (raw ?? 'full-time').toLowerCase();
  if (value.includes('intern')) return 'internship';
  if (value.includes('part')) return 'part-time';
  if (value.includes('contract')) return 'contract';
  if (value.includes('full')) return 'full-time';
  return value;
}

function matchesJobTypeFilter(jobType: string | undefined, filter?: string): boolean {
  if (!filter) return true;
  const normalized = normalizeJobType(jobType);
  if (filter === 'internship') return normalized === 'internship';
  if (filter === 'full-time') return normalized === 'full-time';
  if (filter === 'part-time') return normalized === 'part-time';
  if (filter === 'contract') return normalized === 'contract';
  return normalized.includes(filter);
}

function matchesLocationFilter(location: string, filter?: string): boolean {
  if (!filter?.trim()) return isIndiaJob(location);
  const normalizedFilter = filter.trim().toLowerCase();
  if (normalizedFilter === 'india') return isIndiaJob(location);
  return location.toLowerCase().includes(normalizedFilter);
}

export function buildNetworkSearchQuery(options: NetworkFetchOptions): string {
  const location = defaultJobLocation(options);

  if (options.search?.trim()) {
    const search = options.search.trim();
    if (location.toLowerCase().includes('india') && !search.toLowerCase().includes('india')) {
      return `${search} in ${location}`;
    }
    return search;
  }

  const role = options.targetRole || getDefaultTargetRole(options.academicStream);
  const typePrefix =
    options.jobType === 'internship'
      ? 'internship'
      : options.jobType === 'part-time'
        ? 'part time'
        : '';

  return [typePrefix, role, location].filter(Boolean).join(' ').trim() || `graduate jobs in ${location}`;
}

async function fetchRemotiveJobs(options: NetworkFetchOptions): Promise<number> {
  try {
    const query = buildNetworkSearchQuery(options);
    const url = new URL('https://remotive.com/api/remote-jobs');
    url.searchParams.set('limit', '50');
    if (query) url.searchParams.set('search', query);

    const response = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' });
    if (!response.ok) return 0;

    const data = (await response.json()) as { jobs?: unknown[] };
    if (!Array.isArray(data?.jobs)) throw new Error('Invalid Remotive response');
    let count = 0;

    for (const job of validRows(remotiveRow, data.jobs)) {
      if (!matchesJobTypeFilter(job.job_type, options.jobType)) continue;
      const sanitized = sanitizeForAI(job.description, 5000);
      const jobLocation = normalizeIndiaLocation(job.candidate_required_location || '', 'India');
      if (!acceptIndiaJob(jobLocation, sanitized)) continue;
      if (options.location?.trim() && !matchesLocationFilter(jobLocation, options.location)) continue;

      const written = await storeListing({
        externalId: job.id,
        title: job.title,
        company: job.company_name,
        location: jobLocation,
        salary: job.salary,
        jobType: normalizeJobType(job.job_type),
        workMode: 'remote',
        description: sanitized,
        skills: extractSkillsFromText(sanitized),
        source: 'remotive',
        publisher: inferJobPublisher(job.url, 'Remotive'),
        applyUrl: job.url,
        postedAt: new Date(job.publication_date ?? ''),
      });
      if (written !== 'skipped') count++;
    }
    return count;
  } catch (error) {
    logger.error('Failed to fetch Remotive jobs', { error });
    return 0;
  }
}

async function fetchJSearchJobs(): Promise<number | null> {
  const jobs = await scheduledJSearch();
  return jobs ? importJSearchRows(jobs) : null;
}

export async function importJSearchRows(jobs: unknown[]): Promise<number> {
  let count = 0;
  for (const job of validRows(jsearchRow, jobs)) {
    const jobType = normalizeJobType(job.job_employment_type);

    const sanitized = sanitizeForAI(job.job_description, 5000);
    const jobLocation = resolveIndiaLocation(job.job_city, job.job_state, job.job_country);
    if (!mustBeIndiaJob(jobLocation, sanitized, job.job_country)) continue;
    if (job.job_country && !/^(in|india)$/i.test(job.job_country.trim())) continue;
    const workMode = inferWorkMode(sanitized, job.job_is_remote, job.job_title);

    const written = await storeListing({
      externalId: job.job_id,
      title: job.job_title,
      company: job.employer_name,
      location: jobLocation,
      salaryMin: job.job_min_salary,
      salaryMax: job.job_max_salary,
      jobType,
      workMode,
      description: sanitized,
      skills: extractSkillsFromText(sanitized),
      source: 'jsearch',
      publisher: inferJobPublisher(job.job_apply_link, job.job_publisher),
      applyUrl: job.job_apply_link,
      postedAt: new Date(job.job_posted_at_datetime_utc || ''),
      deadline: job.job_offer_expiration_datetime_utc ? new Date(job.job_offer_expiration_datetime_utc) : undefined,
    });
    if (written !== 'skipped') count++;
  }

  return count;
}

async function fetchAdzunaIndiaJobs(): Promise<number | null> {
  if (!env.ADZUNA_APP_ID || !env.ADZUNA_APP_KEY) return null;
  const search = await reserveSearch('adzuna');
  if (!search) return null;
  const url = new URL('https://api.adzuna.com/v1/api/jobs/in/search/1');
  url.searchParams.set('app_id', env.ADZUNA_APP_ID);
  url.searchParams.set('app_key', env.ADZUNA_APP_KEY);
  url.searchParams.set('results_per_page', '50');
  const split = search.lastIndexOf(' ');
  url.searchParams.set('what', search.slice(0, split));
  url.searchParams.set('where', search.slice(split + 1));
  url.searchParams.set('sort_by', 'date');
  url.searchParams.set('max_days_old', '3');
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), redirect: 'error' });
  if (!response.ok) throw new Error('Adzuna returned HTTP ' + response.status);
  let count = 0;
  const data = (await response.json()) as { results?: unknown[] };
  if (!Array.isArray(data?.results)) throw new Error('Invalid Adzuna response');

  for (const job of validRows(adzunaRow, data.results)) {
    const jobType = normalizeJobType(job.contract_type);

    const jobLocation =
      job.location?.display_name ||
      job.location?.area?.join(', ') ||
      'India';
    const sanitized = sanitizeForAI(job.description, 5000);
    if (!acceptIndiaJob(jobLocation, sanitized, 'India')) continue;

    const workMode = inferWorkMode(sanitized, null, job.title);

    const written = await storeListing({
      externalId: job.id,
      title: job.title,
      company: job.company.display_name,
      location: jobLocation,
      salaryMin: job.salary_min,
      salaryMax: job.salary_max,
      jobType,
      workMode,
      description: sanitized,
      skills: extractSkillsFromText(sanitized),
      source: 'adzuna',
      publisher: inferJobPublisher(job.redirect_url, 'Adzuna'),
      applyUrl: job.redirect_url,
      postedAt: new Date(job.created ?? ''),
    });
    if (written !== 'skipped') count++;
  }
  return count;
}

export async function fetchJobsFromNetwork(
  options: NetworkFetchOptions = {},
  force = false
): Promise<NetworkFetchStats> {
  const fetchKey = JSON.stringify(options);
  if (!force && fetchKey === lastFetchKey && Date.now() - lastFetchTime < FETCH_COOLDOWN_MS) {
    return { remotive: 0, arbeitnow: 0, jsearch: 0, remoteok: 0, adzuna: 0, skipped: true };
  }

  const resolvedOptions: NetworkFetchOptions = {
    ...options,
    location: defaultJobLocation(options),
  };

  const remotive = await fetchRemotiveJobs(resolvedOptions);
  // The existing ad-hoc route can use the public remote board only.
  if (remotive) await cacheDelPrefix('dashboard:');
  lastFetchKey = fetchKey;
  lastFetchTime = Date.now();

  return { remotive, arbeitnow: 0, jsearch: 0, remoteok: 0, adzuna: 0 };
}

export async function fetchAllJobs(): Promise<NetworkFetchStats> {
  if (syncInProgress) {
    logger.warn('Job sync already in progress, skipping');
    return { remotive: 0, arbeitnow: 0, jsearch: 0, remoteok: 0, adzuna: 0, skipped: true };
  }

  syncInProgress = true;
  try {
    return await runJobSync();
  } finally {
    syncInProgress = false;
  }
}

async function runJobSync(): Promise<NetworkFetchStats> {
  const syncLog = await JobSyncLog.create({
    startedAt: new Date(),
    status: 'running',
    queriesRun: 0,
    stats: { remotive: 0, jsearch: 0, adzuna: 0, totalUpserted: 0 },
  });

  try {
    // Keep provider failures independent and skip paid requests if the reservation is unavailable.
    await refreshCatalog();
    const results = await Promise.allSettled([fetchJSearchJobs(), fetchAdzunaIndiaJobs()]);
    const [jsearch, adzuna] = results.map(result => result.status === 'fulfilled' ? result.value ?? 0 : 0);
    const totalUpserted = jsearch + adzuna;
    const totals = { remotive: 0, arbeitnow: 0, jsearch, remoteok: 0, adzuna };
    syncLog.stats = { remotive: 0, jsearch, adzuna, totalUpserted };
    syncLog.queriesRun = results.filter(result => result.status === 'rejected' || result.value !== null).length;
    if (totalUpserted || results.some(result => result.status === 'rejected')) await cacheDelPrefix('dashboard:');

    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const top = await Job.find({ ...openListings(), postedAt: trusted({ $gte: weekAgo }) })
      .sort({ viewCount: -1, postedAt: -1, _id: -1 }).limit(20).select('_id').lean();
    const ids = top.map(job => job._id);
    await Job.updateMany({ isTrending: true, _id: trusted({ $nin: ids }) }, { $set: { isTrending: false } }, { timestamps: false });
    await Job.updateMany({ _id: trusted({ $in: ids }), isTrending: false }, { $set: { isTrending: true } }, { timestamps: false });

    const failures = results.flatMap((result, i) => result.status === 'rejected' ? [i ? 'Adzuna' : 'JSearch'] : []);
    if (failures.length) throw new Error('Sync failed for ' + failures.join(', '));
    syncLog.status = 'completed';
    syncLog.completedAt = new Date();
    await syncLog.save();
    logger.info('Scheduled job sync completed', { queriesRun: syncLog.queriesRun, totalUpserted });
    return totals;
  } catch (error) {
    syncLog.status = 'failed';
    syncLog.completedAt = new Date();
    syncLog.error = error instanceof Error ? error.message : 'Unknown error';
    await syncLog.save();
    logger.error('Scheduled job sync failed', { error });
    throw error;
  }
}

export async function getJobSyncStatus() {
  const latest = await JobSyncLog.findOne().sort({ startedAt: -1 }).lean();
  const totalJobs = await Job.countDocuments(openListings());
  const publisherCounts = await Job.aggregate([
    { $match: openListings() },
    { $group: { _id: '$publisher', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 15 },
  ]);

  return {
    lastSync: latest,
    totalJobs,
    publisherCounts: publisherCounts.map((p) => ({ publisher: p._id ?? 'Unknown', count: p.count })),
    nextBatchSize: 2,
    syncIntervalMinutes: 30,
    sources: ['JSearch (LinkedIn, Indeed, Naukri, Internshala, Apna, Foundit)', 'Adzuna India', 'Remotive'],
  };
}

export function isJobSyncRunning(): boolean {
  return syncInProgress;
}
