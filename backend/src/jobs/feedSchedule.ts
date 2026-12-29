import { model, Schema, trusted } from 'mongoose';
import { JOB_CATEGORIES, PRIMARY_SYNC_CITIES } from '../constants/jobCategories.js';

export type Feed = 'jsearch' | 'adzuna';
const HOUR = 3_600_000;
export const intervalMs = { jsearch: 4 * HOUR, adzuna: HOUR / 2 };

const FeedSchedule = model('JobFeedSchedule', new Schema({
  _id: { type: String, required: true },
  nextAt: { type: Date, required: true },
  cursor: { type: Number, required: true },
}, { versionKey: false }));

// Round-robin across disciplines before moving to another role or city.
// Alternate broad India searches with city-specific searches on each pass.
export function scheduledSearch(feed: Feed, cursor: number): string {
  const index = cursor % JOB_CATEGORIES.length;
  const pass = Math.floor(cursor / JOB_CATEGORIES.length);
  const { queries } = JOB_CATEGORIES[index];
  const round = Math.floor(pass / 2);
  const roleIndex = round % queries.length;
  const role = queries[roleIndex];
  // Shift each role's city once per complete role cycle, even for even-sized categories.
  const cityIndex = index + roleIndex + Math.floor(round / queries.length);
  const city = PRIMARY_SYNC_CITIES[cityIndex % PRIMARY_SYNC_CITIES.length];
  const local = (index + pass + (feed === 'adzuna' ? 1 : 0)) % 2;
  return role + ' ' + (local ? city : 'India');
}

// Reserve before making a single-page request. Four hours between reservations
// bounds even a rolling 31-day period to 186 calls, including failed requests.
export async function reserveSearch(feed: Feed, now = new Date()): Promise<string | null> {
  try {
    const state = await FeedSchedule.findOneAndUpdate(
      { _id: feed, nextAt: trusted({ $lte: now }) },
      { $set: { nextAt: new Date(now.getTime() + intervalMs[feed]) }, $inc: { cursor: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: false, writeConcern: { w: 'majority' } }
    ).lean();
    return scheduledSearch(feed, state.cursor - 1);
  } catch (error) {
    // A not-yet-due reservation, including a concurrent winner, owns this unique _id.
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
}

export function quotaReset(now: Date, retryAfter?: string | null): Date {
  const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  const parsed = retryAfter && /^\d+$/.test(retryAfter)
    ? now.getTime() + Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '');
  const later = Number.isFinite(new Date(parsed).getTime()) ? parsed : 0;
  return new Date(Math.max(nextMonth, later, now.getTime() + intervalMs.jsearch));
}

export async function pauseJSearch(until: Date) {
  const state = await FeedSchedule.findOneAndUpdate({ _id: 'jsearch' },
    { $max: { nextAt: until }, $setOnInsert: { cursor: 0 } },
    { upsert: true, new: true, writeConcern: { w: 'majority' } }).lean();
  return state.nextAt;
}
