import './env.js';
import assert from 'node:assert/strict';
import { it } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { env } from '../config/env.js';
import { Job } from '../models/Job.js';
import { catalogVersion, expiry, isClosed, listingKey, openListings, planCatalog } from '../jobs/catalogRules.js';
import { intervalMs, quotaReset, reserveSearch, scheduledSearch } from '../jobs/feedSchedule.js';
import { scheduledJSearch } from '../jobs/jsearchClient.js';
import { storeListing } from '../jobs/storeListing.js';
import { JOB_CATEGORIES, PRIMARY_SYNC_CITIES } from '../constants/jobCategories.js';
import { importJSearchRows } from '../jobs/jobFetcher.js';
import { searchJobs } from '../services/job.service.js';
import { refreshCatalog } from '../jobs/maintainCatalog.js';

const now = new Date('2026-12-20T07:00:00Z');
const day = 86_400_000;
const sample = {
  _id: new Types.ObjectId(), company: 'Studio Labs', location: 'Pune, India', jobType: 'full-time',
  workMode: 'hybrid', description: 'Build accessible, keyboard friendly forms and components for a student dashboard. Test changes in Chrome and Safari.',
  externalId: 'first', source: 'jsearch' as const, title: 'React engineer', skills: ['React'],
  applyUrl: 'https://careers.example.org/job?id=7&utm_source=feed', postedAt: now, createdAt: now, updatedAt: now,
};

it('matches the same listing across source IDs while preserving separate requisitions, modes and descriptions', () => {
  const key = listingKey(sample);
  assert.ok(key);
  const next = { ...sample, externalId: 'new', company: '  Studio   LABS ', applyUrl: 'https://careers.example.org/job?id=7' };
  assert.equal(listingKey(next), key);
  assert.notEqual(listingKey({ ...next, applyUrl: next.applyUrl + '1' }), key);
  assert.notEqual(listingKey({ ...next, workMode: 'remote' }), key);
  assert.notEqual(listingKey({ ...next, description: next.description + ' Second opening.' }), key);
  assert.equal(listingKey({ ...next, applyUrl: 'https://example.org/' }), undefined);
  assert.equal(listingKey({ ...next, description: 'short' }), undefined);
  assert.equal(listingKey({ ...next, applyUrl: 'javascript:void(0)' }), undefined);
});

it('plans reversible cleanup with stable IDs, merges missing data, excludes manual jobs and converges', () => {
  const primary = { ...sample, expiresAt: expiry(now, now), catalogKey: listingKey(sample), catalogVersion };
  const copy = { ...sample, _id: new Types.ObjectId(), source: 'adzuna', skills: ['SQL'], salaryMin: 100 };
  const closed = { ...sample, _id: new Types.ObjectId(), title: 'Old', postedAt: new Date(+now - 31 * day) };
  const manual = { ...closed, source: 'manual' };
  const plan = planCatalog([copy, primary, closed, manual], now);
  assert.equal(plan.keep.length, 1);
  assert.equal(plan.keep[0].row._id, primary._id);
  assert.deepEqual(plan.keep[0].extra, { skills: ['React', 'SQL'], salaryMin: 100 });
  assert.equal(plan.duplicates[0].row._id, copy._id);
  assert.equal(plan.duplicates[0].primary._id, primary._id);
  assert.deepEqual(plan.expired, [closed]);
  assert.equal(planCatalog([primary], now).duplicates.length, 0);
});

it('uses the posting date for expiry even when jobs were reimported and respects deadlines', () => {
  const published = new Date(+now - 30 * day);
  assert.equal(+expiry(published, now), +now);
  assert.equal(+expiry(new Date('invalid'), now), +now + 30 * day);
  assert.equal(+expiry(new Date(+now + day), now), +now + 30 * day);
  assert.ok(isClosed({ ...sample, postedAt: published, expiresAt: new Date(+now + day) }, now));
  assert.ok(isClosed({ ...sample, deadline: now }, now));
  assert.ok(isClosed({ ...sample, archivedAt: now }, now));
  assert.ok(!isClosed({ ...sample, source: 'manual', postedAt: published }, now));
  assert.ok(!isClosed(sample, now));
});

it('avoids re-writing unchanged listings or extending their lifetime when a provider changes its ID', async t => {
  const row = { ...sample, expiresAt: expiry(now, now), catalogKey: listingKey(sample) };
  t.mock.method(Job, 'find', () => ({ select() { return this; }, limit() { return this; }, lean: async () => [row] }));
  let written;
  const update = t.mock.method(Job, 'updateOne', async (_selector: unknown, patch: unknown) => {
    written = patch;
    return { matchedCount: 1, modifiedCount: 1 };
  });
  const insert = t.mock.method(Job, 'create', async () => {});
  const later = new Date(+now + day);
  assert.equal(await storeListing({ ...sample, postedAt: later }, later), 'skipped');
  assert.equal(await storeListing({ ...sample, externalId: 'other', postedAt: later }, later), 'skipped');
  assert.equal(update.mock.callCount() + insert.mock.callCount(), 0);
  assert.equal(await storeListing({ ...sample, salaryMin: 1234 }, later), 'updated');
  assert.deepEqual(written, { $set: { salaryMin: 1234, catalogKey: row.catalogKey } });
});

it('handles concurrent inserts only if a matching listing won the unique key', async t => {
  assert.ok(Job.schema.indexes().some(([keys, options]) => keys.catalogKey && options.unique && options.partialFilterExpression));
  let available = false;
  const row = { ...sample, expiresAt: expiry(now, now), catalogKey: listingKey(sample) };
  t.mock.method(Job, 'find', () => ({
    select() { return this; }, limit() { return this; }, lean: async () => available ? [row] : [],
  }));
  const create = t.mock.method(Job, 'create', async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); });
  let winner = true;
  t.mock.method(Job, 'exists', async () => {
    available = winner;
    return winner ? { _id: sample._id } : null;
  });
  assert.equal(await storeListing(sample, now), 'skipped');
  available = false;
  winner = false;
  await assert.rejects(storeListing(sample, now), { code: 11000 });
  assert.equal(await storeListing({ ...sample, postedAt: new Date(+now - day * 31) }, now), 'skipped');
  assert.equal(create.mock.callCount(), 2);
});

it('spaces JSearch requests four hours apart, rotates categories and persists a quota pause across year boundaries', () => {
  assert.equal(31 * day / intervalMs.jsearch, 186);
  assert.equal(new Set(Array.from({ length: 18 }, (_, i) => scheduledSearch('jsearch', i))).size, 18);
  assert.notEqual(scheduledSearch('jsearch', 0), scheduledSearch('jsearch', 18));
  assert.notEqual(scheduledSearch('jsearch', 0), scheduledSearch('adzuna', 0));
  assert.equal(quotaReset(now).toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(quotaReset(now, 'Sat, 02 Jan 2027 00:00:00 GMT').toISOString(), '2027-01-02T00:00:00.000Z');
  assert.equal(+quotaReset(now, String(15 * 86400)), +now + 15 * day);
});

it('lets one scheduler claim the slot, limits calls to one page and blocks restarts after HTTP 429', async t => {
  const original = env.JSEARCH_API_KEY;
  env.JSEARCH_API_KEY = 'ak_test';
  t.after(() => { env.JSEARCH_API_KEY = original; });
  let nextAt = 0;
  let cursor = 0;
  const feed = mongoose.model('JobFeedSchedule');
  t.mock.method(feed.collection, 'findOneAndUpdate', async (
    filter: { nextAt?: { $lte: Date } }, update: { $max?: { nextAt: Date }; $set: { nextAt: Date } }
  ) => {
    if (update.$max) nextAt = Math.max(nextAt, +update.$max.nextAt);
    else {
      if (nextAt > +filter.nextAt!.$lte) throw Object.assign(new Error('reserved'), { code: 11000 });
      nextAt = +update.$set.nextAt;
      cursor++;
    }
    return { _id: 'jsearch', nextAt: new Date(nextAt), cursor };
  });
  const network = t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(url.searchParams.get('date_posted'), '3days');
    assert.equal(url.searchParams.get('num_pages'), '1');
    assert.equal(url.searchParams.get('country'), 'in');
    return new Response('', { status: 429 });
  });
  await Promise.all([scheduledJSearch(), scheduledJSearch(), scheduledJSearch()]);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(await scheduledJSearch(), null);
  assert.ok(nextAt >= +quotaReset(new Date()) - 1000);
  assert.ok(await reserveSearch('jsearch', new Date(nextAt)));
  assert.equal(cursor, 2);
});

it('keeps student searches local and applies the archive filter to text and fallback searches', async t => {
  mongoose.set('sanitizeFilter', true);
  t.after(() => { mongoose.set('sanitizeFilter', false); });
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected network call'); });
  const find = t.mock.method(Job.collection, 'find', (filter: ReturnType<typeof openListings>) => {
    assert.equal(filter.archivedAt, null);
    assert.equal(filter.$and.length, 3);
    return { toArray: async () => [] };
  });
  t.mock.method(Job.collection, 'countDocuments', async () => 0);
  await searchJobs({ userId: String(sample._id), location: 'India', search: 'React', live: true, forceFetch: true });
  assert.equal(network.mock.callCount(), 0);
  assert.equal(find.mock.callCount(), 2);
  t.mock.method(Job, 'exists', async () => null);
  const archive = t.mock.method(Job.collection, 'updateMany', async (_filter: unknown, update: { $unset?: object }) => {
    assert.equal(update.$unset, undefined);
    return { modifiedCount: 0 };
  });
  await refreshCatalog();
  assert.equal(archive.mock.callCount(), 1);
});

it('visits every role in all cities and nationwide for each feed, including even-sized categories', () => {
  for (const feed of ['jsearch', 'adzuna'] as const) {
    JOB_CATEGORIES.forEach(({ queries }, index) => {
      const count = 2 * queries.length * PRIMARY_SYNC_CITIES.length;
      const searches = new Set(Array.from({ length: count }, (_, pass) =>
        scheduledSearch(feed, pass * JOB_CATEGORIES.length + index)));
      for (const role of queries) {
        for (const place of [...PRIMARY_SYNC_CITIES, 'India']) {
          assert.ok(searches.has(role + ' ' + place), [feed, role, place].join(' '));
        }
      }
    });
  }
});

it('carries the first known expiry and earliest deadline across archived duplicates', () => {
  const createdAt = new Date(+now - 31 * day);
  const older = { ...sample, createdAt, archivedAt: now, duplicateOf: sample._id, _id: new Types.ObjectId(), deadline: now };
  const primary = { ...sample, catalogKey: listingKey(sample), deadline: new Date(+now + day) };
  const plan = planCatalog([older, primary], now);
  assert.equal(isClosed({ ...sample, createdAt }, now), true);
  assert.deepEqual(plan.expired, [primary]);
  assert.equal(plan.duplicates.length, 0);
  const [owner] = plan.canonical;
  assert.equal(owner.key, primary.catalogKey);
  assert.deepEqual(owner.extra, { expiresAt: new Date(+now - day), deadline: now });
  const repeat = planCatalog([older, { ...primary, ...owner.extra, archivedAt: now }], now);
  assert.equal(repeat.expired.length + repeat.keep.length + repeat.duplicates.length, 0);
  assert.deepEqual(repeat.canonical[0].extra, {});
});

it('retains the identity after expiry and blocks a new ID even when the provider omits its date', async t => {
  const old = { ...sample, archivedAt: now, catalogKey: listingKey(sample) };
  t.mock.method(Job, 'find', (filter: { $or: object[] }) => {
    assert.deepEqual(filter.$or[1], { catalogKey: old.catalogKey });
    return { select() { return this; }, limit() { return this; }, lean: async () => [old] };
  });
  const insert = t.mock.method(Job, 'create', async () => {});
  for (const postedAt of [new Date('invalid'), now]) {
    assert.equal(await storeListing({ ...sample, externalId: 'replacement', postedAt }, now), 'skipped');
  }
  assert.equal(insert.mock.callCount(), 0);
});

it('applies an earlier provider deadline to the live owner even when the provider ID belongs to a copy', async t => {
  const primary = { ...sample, catalogKey: listingKey(sample), expiresAt: expiry(now, now) };
  const copy = { ...sample, archivedAt: now, duplicateOf: sample._id, externalId: 'other', _id: new Types.ObjectId() };
  t.mock.method(Job, 'find', () => ({
    select() { return this; }, limit() { return this; }, lean: async () => [copy, primary],
  }));
  let retries = 0;
  t.mock.method(Job, 'updateOne', async (filter: { _id: unknown }, patch: unknown) => {
    assert.equal(filter._id, sample._id);
    assert.deepEqual(patch, { $set: { deadline: now, archivedAt: now, isTrending: false, catalogKey: primary.catalogKey } });
    retries++;
    return { matchedCount: retries === 1 ? 0 : 1, modifiedCount: 1 };
  });
  assert.equal(await storeListing({ ...sample, externalId: 'other', deadline: now }, now), 'updated');
  assert.equal(retries, 2);
});

it('keeps valid jobs around malformed JSearch rows, enforces provider deadlines and surfaces database errors', async t => {
  const job = {
    job_id: '123', job_title: 'Developer', employer_name: 'Example', job_country: 'IN', job_min_salary: null,
    job_description: 'Maintain JavaScript web applications and PostgreSQL on our digital team.',
    job_apply_link: 'https://example.org/apply/123', job_posted_at_datetime_utc: null,
    job_offer_expiration_datetime_utc: new Date(Date.now() + day).toISOString(),
  };
  const inserted: Array<{ externalId: string; deadline: Date; skills: string[] }> = [];
  t.mock.method(Job, 'find', () => ({ select() { return this; }, limit() { return this; }, lean: async () => [] }));
  t.mock.method(Job, 'create', async (row: typeof inserted[number]) => {
    if (row.externalId === 'offline') throw new Error('Database offline');
    inserted.push(row);
  });
  const count = await importJSearchRows([
    job, null, { ...job, job_id: {} }, { ...job, job_description: {} }, { ...job, job_min_salary: 'invalid' },
    { ...job, job_employment_type: [] }, { ...job, job_apply_link: 'javascript:void(0)' },
    { ...job, job_offer_expiration_datetime_utc: 'malformed' },
    { ...job, job_offer_expiration_datetime_utc: new Date(0).toISOString() },
    { ...job, job_id: 456, job_apply_link: 'https://example.org/apply/456' },
  ]);
  assert.equal(count, 2);
  assert.deepEqual(inserted.map(row => row.externalId), ['123', '456']);
  assert.deepEqual(inserted[0].skills, ['JavaScript', 'PostgreSQL']);
  assert.equal(inserted[0].deadline.toISOString(), job.job_offer_expiration_datetime_utc);
  await assert.rejects(importJSearchRows([{ ...job, job_id: 'offline' }]), /Database offline/);
});

it('rejects closed and missing listings on each bookmark path before any write', async t => {
  const { saveJob } = await import('../controllers/job.controller.js');
  const { createApplication, updateApplication } = await import('../controllers/application.controller.js');
  const { SavedJob } = await import('../models/SavedJob.js');
  const { Application } = await import('../models/Application.js');
  const userId = String(new Types.ObjectId());
  const jobId = String(sample._id);
  const req = { user: { userId }, params: { id: jobId }, body: { jobId, status: 'saved' } };
  let missing = false;
  t.mock.method(Job, 'findById', async () => missing ? null : { ...sample, archivedAt: now });
  t.mock.method(Application, 'findOne', async () => ({ jobId, status: 'applied' }));
  const save = t.mock.method(SavedJob, 'updateOne', async () => {});
  const upsert = t.mock.method(SavedJob, 'findOneAndUpdate', async () => {});
  for (const handler of [saveJob, createApplication, updateApplication]) {
    for (missing of [false, true]) {
      await assert.rejects(handler(req as never, {} as never, error => { throw error; }), { statusCode: missing ? 404 : 410 });
    }
  }
  assert.equal(save.mock.callCount() + upsert.mock.callCount(), 0);
});

it('rechecks v1 archives in a transaction and aborts if the content changed during cleanup', async t => {
  const old = { ...sample, archivedAt: now, catalogChecked: true };
  const session = { transaction: true };
  t.mock.method(Job, 'exists', async (filter: { catalogVersion: { $ne: number } }) => {
    assert.equal(filter.catalogVersion.$ne, catalogVersion);
    return { _id: old._id };
  });
  const transaction = t.mock.method(Job.db, 'transaction', async (work: (s: unknown) => unknown) => work(session));
  t.mock.method(Job, 'find', () => ({
    select() { return this; }, session(value: unknown) { assert.equal(value, session); return this; }, lean: async () => [old],
  }));
  t.mock.method(Job, 'bulkWrite', async (
    writes: Array<{ updateOne: { update: { $set: Record<string, unknown> } } }>, options: { session: unknown }
  ) => {
    assert.equal(options.session, session);
    const patch = writes[0].updateOne.update.$set;
    assert.equal(patch.catalogVersion, catalogVersion);
    assert.equal(patch.catalogKey, listingKey(sample));
    assert.equal(patch.archivedAt, now);
    return { matchedCount: 0, modifiedCount: 0 };
  });
  await assert.rejects(refreshCatalog(), /Catalog changed/);
  assert.equal(transaction.mock.callCount(), 1);
});
