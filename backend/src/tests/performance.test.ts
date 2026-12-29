import './env.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import type { Server } from 'node:http';
import { createShutdown } from '../utils/shutdown.js';
import { ActivityLog, Application, CodingResult, Interview, Job, Profile, Report, Resume } from '../models/index.js';
import { getDashboard } from '../controllers/dashboard.controller.js';
import { MemoryCache } from '../utils/memoryCache.js';
import { cacheSet, CacheKey, cacheGet, invalidateUserCaches } from '../utils/cache.js';
import { fetchAllJobs, isJobSyncRunning } from '../jobs/jobFetcher.js';
import { JobSyncLog } from '../models/JobSyncLog.js';

it('expires cache entries on the deadline and evicts least recently used entries under pressure', t => {
  let now = 1000;
  t.mock.method(Date, 'now', () => now);
  const cache = new MemoryCache(2);
  cache.set('a', 0, 20);
  cache.set('b', 2, 100);
  assert.equal(cache.get('a'), 0);
  cache.set('c', 3, 100);
  assert.equal(cache.get('b'), undefined);
  now += 20;
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('c'), 3);
  cache.set('c', 2, 0);
  assert.equal(cache.get('c'), undefined);
});

it('counts serialized UTF-8 bytes, releases replacements and avoids oversized cached values', () => {
  const cache = new MemoryCache(10, 12);
  cache.set('a', 'abc', 1000);
  cache.set('a', 'xyz', 1000);
  cache.set('b', 'def', 1000);
  assert.equal(cache.get('a'), 'xyz');
  cache.set('c', '🙂', 1000);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), undefined);
  cache.set('d', 'oversized data', 1000);
  assert.equal(cache.get('d'), undefined);
  assert.equal(cache.get('c'), '🙂');
  cache.deletePrefix('c');
  assert.equal(cache.get('c'), undefined);
});

it('requests only dashboard summaries, without answers, transcripts, application records or job descriptions', async t => {
  const userId = '507f1f77bcf86cd799439020';
  const profile = new Profile({ userId, skills: { languages: ['SQL'] }, codingScore: 75 });
  t.mock.method(Profile, 'findOne', () => ({ exec: async () => profile }));
  t.mock.method(profile, 'save', async () => profile);
  t.mock.method(Resume.collection, 'findOne', async (_query: unknown, opts: { projection: Record<string, number> }) => {
    assert.equal(opts.projection['analysis.atsScore'], 1);
    assert.equal(opts.projection.rawText, undefined);
    return null;
  });
  t.mock.method(Report.collection, 'findOne', async () => null);
  t.mock.method(Application, 'find', () => { throw new Error('unexpected application read'); });
  t.mock.method(Application, 'aggregate', async () => [{ _id: 'applied', count: 3 }]);
  const cursor = (fields: string, limit: number, rows: unknown[]) =>
    (_filter: unknown, opts: { projection: Record<string, number>; limit: number }) => {
      assert.deepEqual(Object.keys(opts.projection).sort(), fields.split(' ').sort());
      assert.equal(opts.limit, limit);
      return { toArray: async () => rows };
    };
  t.mock.method(Job.collection, 'find', cursor('title skills location jobType workMode company', 100,
    [{ _id: 'job', title: 'Analyst', skills: ['SQL'], location: 'Pune', company: 'Example' }]));
  t.mock.method(CodingResult.collection, 'find', cursor('_id', 1, [{ _id: 'attempt' }]));
  t.mock.method(Interview.collection, 'find', cursor('status', 1, [{ _id: 'round', status: 'completed' }]));
  t.mock.method(ActivityLog.collection, 'find', cursor('action entity createdAt', 5, []));
  await cacheSet(CacheKey.dashboard(userId), { applications: ['legacy'] }, 60000);
  const json = t.mock.fn();
  const req = { user: { userId }, query: { view: 'summary' } } as unknown as Request;
  await getDashboard(req, { json } as unknown as Response, err => { throw err; });
  const { data } = json.mock.calls[0].arguments[0];
  assert.equal(data.applicationStats.total, 3);
  assert.equal(data.applications, undefined);
  assert.equal(data.interviewProgress[0].status, 'completed');
  assert.equal(data.codingProgress.length, 1);
  assert.ok(data.scores.jobMatch > 0);
  assert.deepEqual(data.recommendedJobs[0], {
    _id: 'job', company: 'Example', title: 'Analyst', location: 'Pune', matchScore: { totalScore: data.scores.jobMatch },
  });
  await invalidateUserCaches(userId);
  assert.equal(await cacheGet(CacheKey.dashboardSummary(userId)), undefined);
  assert.equal(await cacheGet(CacheKey.dashboard(userId)), undefined);
});

it('releases the sync lock even when MongoDB fails to create the job log', async t => {
  const insert = t.mock.method(JobSyncLog, 'create', async () => { throw new Error('database offline'); });
  await assert.rejects(fetchAllJobs(), /database offline/);
  assert.equal(isJobSyncRunning(), false);
  await assert.rejects(fetchAllJobs(), /database offline/);
  assert.equal(insert.mock.callCount(), 2);
});

it('drains requests and the scheduled sync once before disconnecting storage', async t => {
  let close!: () => void;
  let finish!: () => void;
  const sync = new Promise<void>(resolve => { finish = resolve; });
  const stop = t.mock.fn(() => sync);
  const disconnect = t.mock.fn(async () => {});
  const server = {
    close: t.mock.fn((callback: () => void) => { close = callback; }),
    closeIdleConnections: t.mock.fn(),
  };
  const shutdown = createShutdown(server as unknown as Server, stop, disconnect);
  const draining = shutdown();
  assert.equal(shutdown(), draining);
  assert.equal(server.close.mock.callCount(), 1);
  assert.equal(server.closeIdleConnections.mock.callCount(), 1);
  assert.equal(stop.mock.callCount(), 1);
  close();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(disconnect.mock.callCount(), 0);
  finish();
  await draining;
  assert.equal(disconnect.mock.callCount(), 1);
});

it('closes storage even after a scheduled job fails during shutdown', async t => {
  const server = { close(callback: () => void) { callback(); }, closeIdleConnections() {} };
  const disconnect = t.mock.fn(async () => {});
  const shutdown = createShutdown(server as unknown as Server, async () => { throw new Error('sync failed'); }, disconnect);
  await assert.rejects(shutdown(), /sync failed/);
  assert.equal(disconnect.mock.callCount(), 1);
});
