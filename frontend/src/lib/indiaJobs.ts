import type { Job } from '@/types';

export const INDIA_CITIES = [
  'India (All)',
  'Bangalore',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
  'Kolkata',
  'Gurgaon',
  'Noida',
  'Ahmedabad',
  'Jaipur',
  'Kochi',
  'Indore',
  'Lucknow',
  'Chandigarh',
] as const;

export function getDefaultIndiaLocation(profile?: {
  location?: string;
  careerPreferences?: { preferredLocations?: string[] };
} | null): string {
  const preferred = profile?.careerPreferences?.preferredLocations?.[0];
  if (preferred?.trim()) return preferred.trim();
  if (profile?.location?.trim()) return profile.location.trim();
  return 'India';
}

// A saved or tracked listing can outlive its public search window.
export function isJobClosed(job: Job, now = Date.now()) {
  if (job.archivedAt || job.duplicateOf ||
      (job.deadline && Date.parse(job.deadline) <= now) ||
      (job.expiresAt && Date.parse(job.expiresAt) <= now)) return true;
  if (!job.source || job.source === 'manual') return false;
  const dates = [Date.parse(job.postedAt), Date.parse(job.createdAt ?? '')].filter(Number.isFinite);
  return !dates.length || Math.min(...dates) + 30 * 86_400_000 <= now;
}
