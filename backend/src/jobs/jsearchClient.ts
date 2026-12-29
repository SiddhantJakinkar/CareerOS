import { pauseJSearch, quotaReset, reserveSearch } from './feedSchedule.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

// The scheduler is the sole JSearch caller. One reservation buys exactly one page.
export async function scheduledJSearch(): Promise<unknown[] | null> {
  const key = env.JSEARCH_API_KEY?.trim();
  if (!key || key === 'your-jsearch-api-key') return null;
  const query = await reserveSearch('jsearch');
  if (!query) return null;

  const ninja = key.startsWith('ak_');
  const url = new URL(ninja ? 'https://api.openwebninja.com/jsearch/search' : 'https://jsearch.p.rapidapi.com/search');
  url.search = new URLSearchParams({
    query, country: 'in', date_posted: '3days', page: '1', num_pages: '1',
  }).toString();
  const response = await fetch(url, {
    headers: ninja ? { 'x-api-key': key } : { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'jsearch.p.rapidapi.com' },
    signal: AbortSignal.timeout(12_000), redirect: 'error',
  });
  if (response.status === 429) {
    const until = await pauseJSearch(quotaReset(new Date(), response.headers.get('retry-after')));
    logger.warn('JSearch quota pause', { until });
    return [];
  }
  if (!response.ok) throw new Error('JSearch returned HTTP ' + response.status);
  const data = await response.json() as { data?: unknown[] };
  if (!Array.isArray(data.data)) throw new Error('Invalid JSearch response');
  return data.data;
}
