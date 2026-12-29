import { withCacheStore } from '../config/redis.js';
import { MemoryCache } from './memoryCache.js';

const memoryStore = new MemoryCache();
const inflight = new Map<string, Promise<unknown>>();

export const CacheTTL = {
  SHORT: 60 * 1000,
  MEDIUM: 5 * 60 * 1000,
  LONG: 30 * 60 * 1000,
} as const;

export function cacheGet<T>(key: string): Promise<T | undefined> {
  return withCacheStore<T | undefined>(async redis => {
    const raw = await redis.get('cache:' + key);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }, () => memoryStore.get<T>(key));
}

export async function cacheSet<T>(key: string, value: T, ttlMs: number): Promise<void> {
  if (ttlMs <= 0) return cacheDel(key);
  await withCacheStore(async redis => {
    await redis.set('cache:' + key, JSON.stringify(value), { PX: ttlMs });
  }, () => memoryStore.set(key, value, ttlMs));
}

export async function cacheGetOrSet<T>(
  key: string,
  ttlMs: number,
  factory: () => Promise<T>
): Promise<T> {
  const cached = await cacheGet<T>(key);
  if (cached !== undefined) return cached;

  const pending = inflight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = factory()
    .then(async (value) => {
      if (inflight.get(key) === promise) await cacheSet(key, value, ttlMs);
      return value;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

export async function cacheDel(key: string): Promise<void> {
  inflight.delete(key);
  await withCacheStore(async redis => {
    await redis.del('cache:' + key);
  }, () => memoryStore.delete(key));
}

export async function cacheDelPrefix(prefix: string): Promise<void> {
  for (const key of inflight.keys()) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
  await withCacheStore(async redis => {
    let cursor = '0';
    do {
      const result = await redis.scan(cursor, { MATCH: 'cache:' + prefix + '*', COUNT: 100 });
      cursor = result.cursor;
      if (result.keys.length) await redis.del(result.keys);
    } while (cursor !== '0');
  }, () => memoryStore.deletePrefix(prefix));
}

export const CacheKey = {
  assessmentHub: (userId: string) => `hub:${userId}`,
  assessmentTest: (testId: string) => `test:${testId}`,
  assessmentCatalog: () => 'catalog:tests',
  profile: (userId: string) => `profile:${userId}`,
  dashboardSummary: (userId: string) => `dashboard:summary:${userId}`,
  dashboard: (userId: string) => `dashboard:${userId}`,
  notifUnread: (userId: string) => `notif:unread:${userId}`,
  interviewDomains: (userId: string) => `interview:domains:${userId}`,
};

export async function invalidateDashboard(userId: string): Promise<void> {
  await Promise.all([cacheDel(CacheKey.dashboard(userId)), cacheDel(CacheKey.dashboardSummary(userId))]);
}

export async function invalidateUserCaches(userId: string): Promise<void> {
  await Promise.all([
    cacheDel(CacheKey.assessmentHub(userId)),
    cacheDel(CacheKey.profile(userId)),
    invalidateDashboard(userId),
    cacheDel(CacheKey.notifUnread(userId)),
    cacheDel(CacheKey.interviewDomains(userId)),
  ]);
}

export async function invalidateAssessmentCatalog(): Promise<void> {
  await cacheDel(CacheKey.assessmentCatalog());
  await cacheDelPrefix('hub:');
  await cacheDelPrefix('test:');
}
