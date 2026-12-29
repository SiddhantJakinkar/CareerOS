import './env.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response as ExpressResponse } from 'express';
import { zipSync, strToU8 } from 'fflate';
import { User } from '../models/User.js';
import { Profile } from '../models/Profile.js';
import { Resume } from '../models/Resume.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { cloudinary } from '../config/cloudinary.js';
import { getCollegesList } from '../controllers/placement.controller.js';
import { uploadResume } from '../controllers/resume.controller.js';

const userId = '507f1f77bcf86cd799439011';
const user = { userId, role: 'counselor' };
const fail = (error?: unknown) => { throw error; };

it('filters unread notifications for the signed-in student before limiting results', async t => {
  const { Notification } = await import('../models/Notification.js');
  const { getNotifications } = await import('../controllers/notification.controller.js');
  const filters: unknown[] = [];
  t.mock.method(Notification, 'find', (query: unknown) => {
    filters.push(query);
    return { sort: () => ({ limit: (limit: number) => { assert.equal(limit, 50); return []; } }) };
  });
  for (const query of [{}, { unread: '1' }]) {
    await getNotifications({ user, query } as Request, { json() {} } as ExpressResponse, fail);
  }
  assert.deepEqual(filters, [{ userId }, { userId, isRead: false }]);
});

it('uses the assigned college instead of the editable education profile', async (t) => {
  const query = (row: object) => ({ select: () => ({ lean: async () => row }) });
  t.mock.method(User, 'findById', () => query({ role: 'counselor', assignedCollege: 'Assigned' }));
  t.mock.method(Profile, 'findOne', () => query({ education: { collegeName: 'Editable' } }));
  let colleges;
  await getCollegesList({ user } as Request, { json: ({ data }: { data: string[] }) => { colleges = data; } } as ExpressResponse, fail);
  assert.deepEqual(colleges, ['Assigned']);
});

it('extracts text from a DOCX before replacing the active resume', async (t) => {
  const file = {
    originalname: 'resume.docx',
    mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(zipSync({
      'word/document.xml': strToU8('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Design &amp; testing</w:t></w:r></w:p></w:body></w:document>'),
    })),
  };
  t.mock.method(cloudinary.uploader, 'upload_stream', (_options: unknown, done: (err: null, result: object) => void) => ({
    end: () => done(null, { secure_url: 'https://example.org/resume', public_id: 'id' }),
  }));
  const deactivate = t.mock.method(Resume, 'updateMany', async () => ({}));
  t.mock.method(Resume, 'create', async (input: object) => new Resume(input));
  const profile = new Profile({ userId, placementReadinessScore: 30, atsScore: 0 });
  t.mock.method(Profile, 'findOneAndUpdate', async () => profile);
  let readinessUpdate;
  t.mock.method(Profile, 'updateOne', async (_where: unknown, values: unknown) => { readinessUpdate = values; });
  t.mock.method(ActivityLog, 'create', async () => ({}));
  let saved;
  const res = { status: () => ({ json: ({ data }: { data: { rawText: string } }) => { saved = data.rawText; } }) } as unknown as ExpressResponse;
  await uploadResume({ user, file } as unknown as Request, res, fail);
  assert.equal(saved, 'Design & testing');
  assert.deepEqual(readinessUpdate, { placementReadinessScore: 0 });
  file.buffer = Buffer.from(zipSync({ 'empty.txt': strToU8('blank') }));
  await assert.rejects(uploadResume({ user, file } as unknown as Request, res, fail), { statusCode: 400 });
  assert.equal(deactivate.mock.callCount(), 1);
});

it('keeps job-specific drafts separate from the primary resume', () => {
  assert.equal(new Resume({ generatedForJobId: userId }).isActive, false);
  assert.equal(new Resume({ userId }).isActive, true);
});

it('rejects duplicate question IDs and accepts different questions', async () => {
  const { submitTestSchema } = await import('../controllers/coding.controller.js');
  const answer = { questionId: 'first', answer: 'A' };
  assert.throws(() => submitTestSchema.parse({ testId: userId, answers: [answer, answer] }));
  assert.doesNotThrow(() => submitTestSchema.parse({
    testId: userId, answers: [answer, { ...answer, questionId: 'second' }],
  }));
});

it('matches whole skills, ignoring case and whitespace', async () => {
  const { calculateJobMatch } = await import('../services/recommendation.service.js');
  const profile = new Profile({ userId, skills: { languages: ['JavaScript', ' C++ '] } });
  const match = calculateJobMatch(profile, ['Java', 'c', 'C++', 'javascript'], '', '', '', '');
  assert.equal(match.skillsMatch, 50);
  assert.deepEqual(match.missingSkills, ['java', 'c']);
});

it('requires a completed sign-in for an access token', async () => {
  const { generateTwoFactorToken, verifyAccessToken } = await import('../utils/jwt.js');
  assert.throws(() => verifyAccessToken(generateTwoFactorToken(userId)));
});

it('reports an invalid refresh credential as a session expiry', async () => {
  const { refresh } = await import('../controllers/auth.controller.js');
  const req = { cookies: {}, body: { refreshToken: 'invalid' } } as Request;
  await assert.rejects(refresh(req, {} as ExpressResponse, fail), { statusCode: 401 });
});

it('treats disabled job sync flags as false and an empty work mode as unset', async () => {
  const { jobSearchSchema } = await import('../controllers/job.controller.js');
  const query = jobSearchSchema.parse({ live: 'false', forceFetch: 'false', workMode: '' });
  assert.equal(query.live, false);
  assert.equal(query.forceFetch, false);
  assert.equal(query.workMode, undefined);
});

it('rejects malformed and out-of-range AI reports before persistence', async (t) => {
  const { analyzeSkillGap } = await import('../ai/prompts/index.js');
  const { TokenUsage } = await import('../models/TokenUsage.js');
  t.mock.method(TokenUsage, 'create', async () => ({}));
  let payload = '{}';
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ content: { role: 'model', parts: [{ text: payload }] } }],
  }));
  const analyze = () => analyzeSkillGap(userId, ['SQL'], 'Analyst');
  await assert.rejects(analyze(), { statusCode: 502 });
  const data = { currentSkills: ['SQL'], requiredSkills: ['SQL'], missingSkills: [], recommendations: [] };
  payload = JSON.stringify({ ...data, matchPercentage: 150 });
  await assert.rejects(analyze(), { statusCode: 502 });
  payload = JSON.stringify({ ...data, matchPercentage: 100 });
  assert.equal((await analyze()).matchPercentage, 100);
});

it('does not cache stale reads that finish after invalidation', async () => {
  const { cacheDel, cacheGetOrSet, cacheGet } = await import('../utils/cache.js');
  let finish!: (value: number) => void;
  const pending = new Promise<number>((resolve) => { finish = resolve; });
  const read = cacheGetOrSet('test:stale', 60000, () => pending);
  await new Promise((resolve) => setImmediate(resolve));
  await cacheDel('test:stale');
  finish(42);
  await read;
  assert.equal(await cacheGet('test:stale'), undefined);
});

it('keeps the assessment seed filter valid with database sanitization enabled', async (t) => {
  const { default: mongoose } = await import('mongoose');
  const { CodingTest } = await import('../models/CodingTest.js');
  const { seedAssessmentTestsIfNeeded } = await import('../controllers/coding.controller.js');
  mongoose.set('sanitizeFilter', true);
  t.after(() => { mongoose.set('sanitizeFilter', false); });
  const updates = t.mock.method(CodingTest.collection, 'findOneAndUpdate', async () => null);
  await seedAssessmentTestsIfNeeded();
  assert.ok(updates.mock.callCount() > 0);
});

it('preserves text and city filters through Mongoose job search', async (t) => {
  const { default: mongoose } = await import('mongoose');
  const { Job } = await import('../models/Job.js');
  const { searchJobs } = await import('../services/job.service.js');
  mongoose.set('sanitizeFilter', true);
  t.after(() => { mongoose.set('sanitizeFilter', false); });
  t.mock.method(Job.collection, 'find', (query: { location: RegExp; $text: { $search: string } }) => {
    assert.equal(query.$text.$search, 'engineer');
    assert.ok(query.location.test('Pune'));
    return { toArray: async () => [] };
  });
  t.mock.method(Job.collection, 'countDocuments', async () => 1);
  const results = await searchJobs({ location: 'Pune', search: 'engineer' });
  assert.equal(results.total, 1);
});

it('loads cached dashboard stats from stored reports without an AI request', async (t) => {
  const { getDashboard } = await import('../controllers/dashboard.controller.js');
  const { Application, CodingResult, Interview, Job, Report } = await import('../models/index.js');
  const query = (result: unknown) => ({
    sort() { return this; }, select() { return this; }, limit() { return this; },
    populate() { return this; }, lean: async () => result, exec: async () => result,
  });
  const profile = t.mock.method(Profile, 'findOne', () => query(new Profile({ userId })));
  t.mock.method(Resume, 'findOne', () => query(null));
  t.mock.method(Report, 'findOne', () => query({ data: { missingSkills: ['SQL'] } }));
  t.mock.method(Job, 'find', () => query([]));
  t.mock.method(ActivityLog, 'find', () => query([]));
  t.mock.method(CodingResult, 'find', () => query([]));
  t.mock.method(Interview, 'find', () => query([]));
  t.mock.method(Application, 'find', () => query([]));
  t.mock.method(Application, 'aggregate', async () => [
    { _id: 'saved', count: 6 }, { _id: 'applied', count: 4 }, { _id: 'hr_round', count: 1 }, { _id: 'technical_round', count: 2 },
  ]);
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network request'); });
  const json = t.mock.fn();
  const res = { json } as unknown as ExpressResponse;
  await getDashboard({ user } as Request, res, fail);
  await getDashboard({ user } as Request, res, fail);
  const { data } = json.mock.calls[0].arguments[0];
  assert.deepEqual(data.skillGaps, ['SQL']);
  assert.equal(data.applicationStats.interviews, 3);
  assert.equal(data.applicationStats.total, 7);
  assert.equal(profile.mock.callCount(), 1);
  assert.equal(network.mock.callCount(), 0);
});

it('only displays bookmarked saved entries and preserves submitted applications after unsaving', async t => {
  const { getApplications } = await import('../controllers/application.controller.js');
  const { Application, SavedJob } = await import('../models/index.js');
  const rows = [
    { jobId: { _id: 'active' }, status: 'saved' },
    { jobId: { _id: 'removed' }, status: 'saved', notes: 'keep for later' },
    { jobId: { _id: 'submitted' }, status: 'interview_scheduled', notes: 'tomorrow' },
  ];
  t.mock.method(Application, 'find', () => ({ populate: () => ({ sort: async () => rows }) }));
  t.mock.method(SavedJob, 'distinct', async (field: string, scope: object) => {
    assert.equal(field, 'jobId');
    assert.deepEqual(scope, { userId });
    return ['active'];
  });
  const json = t.mock.fn();
  await getApplications({ user } as Request, { json } as unknown as ExpressResponse, fail);
  assert.deepEqual(json.mock.calls[0].arguments[0].data, [rows[0], rows[2]]);
});

it('saves application notes without sending a status change or duplicating the timeline', async t => {
  const { updateApplication } = await import('../controllers/application.controller.js');
  const { Application, Notification } = await import('../models/index.js');
  const row = { status: 'applied', notes: '', timeline: [{ status: 'applied' }], save: async () => {} };
  t.mock.method(Application, 'findOne', async () => row);
  const notify = t.mock.method(Notification, 'create', async () => ({}));
  await updateApplication({ user, params: { id: userId }, body: { notes: 'Send portfolio' } } as unknown as Request,
    { json() {} } as ExpressResponse, fail);
  assert.equal(row.notes, 'Send portfolio');
  assert.equal(row.timeline.length, 1);
  assert.equal(notify.mock.callCount(), 0);
});

it('distinguishes a completed zero ATS analysis from the default empty analysis', () => {
  const resume = new Resume({ userId, analyzedAt: new Date(), analysis: { atsScore: 0, summary: '' } });
  assert.ok(resume.get('analyzedAt'));
  assert.equal(new Resume({ userId }).get('analyzedAt'), undefined);
});

it('opens the student’s existing roadmap without erasing progress or making another AI request', async t => {
  const { generateRoadmapHandler } = await import('../controllers/skills.controller.js');
  const { Roadmap } = await import('../models/Roadmap.js');
  const plan = { targetRole: 'Data Analyst', progress: 50 };
  t.mock.method(Roadmap, 'findOne', (query: object) => {
    assert.deepEqual(query, { userId, targetRole: 'data analyst' });
    return { collation: async () => plan };
  });
  const profile = t.mock.method(Profile, 'findOne', async () => null);
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected AI request'); });
  const json = t.mock.fn();
  await generateRoadmapHandler({ user, body: { targetRole: 'data analyst' } } as Request,
    { json } as unknown as ExpressResponse, fail);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(profile.mock.callCount(), 0);
  assert.equal(json.mock.calls[0].arguments[0].data.progress, 50);
});

it('uses the actual number of roadmap weeks when a legacy total is stale', async t => {
  const { updateRoadmapProgress } = await import('../controllers/skills.controller.js');
  const { Roadmap } = await import('../models/Roadmap.js');
  const plan = { weeks: [{ completed: false }, { completed: false }], progress: 0, totalWeeks: 0, save: async () => {} };
  t.mock.method(Roadmap, 'findOne', async () => plan);
  await updateRoadmapProgress({ user, params: { id: userId }, body: { weekIndex: 0, completed: true } } as unknown as Request,
    { json() {} } as ExpressResponse, fail);
  assert.equal(plan.progress, 50);
  assert.equal(plan.totalWeeks, 2);
});

it('compares an uploaded resume with the student’s previous analyzed file, including zero scores', async t => {
  const { getResumeReport } = await import('../controllers/resume.controller.js');
  const current = { _id: 'new', fileName: 'current.pdf', analysis: { atsScore: 67, summary: 'Feedback' } };
  const previous = { fileName: 'earlier.pdf', rawText: 'private', analysis: { atsScore: 0, missingKeywords: ['SQL'] } };
  t.mock.method(Resume, 'findOne', (filter: { userId: string; isActive?: boolean; generatedForJobId: null; _id?: { $lt: string } }) => {
    assert.equal(filter.userId, userId);
    assert.equal(filter.generatedForJobId, null);
    if (!filter.isActive) assert.equal(filter._id?.$lt, current._id);
    return {
      sort() { return this; },
      select() { return this; },
      lean: async () => filter.isActive ? current : previous,
    };
  });
  const json = t.mock.fn();
  await getResumeReport({ user } as Request, { json } as unknown as ExpressResponse, fail);
  assert.deepEqual(json.mock.calls[0].arguments[0].data.previousAnalysis, {
    fileName: 'earlier.pdf', atsScore: 0, missingKeywords: ['SQL'],
  });
});

it('keeps practice scores out of placement trends and returns only the signed-in student’s progress', async t => {
  const { getAnalytics } = await import('../controllers/dashboard.controller.js');
  const { Report } = await import('../models/Report.js');
  const { CodingResult } = await import('../models/CodingResult.js');
  const { Interview } = await import('../models/Interview.js');
  const reports = [
    { type: 'ats', score: 90, createdAt: '2026-03-02' },
    { type: 'placement_readiness', createdAt: '2026-03-01' },
    { type: 'placement_readiness', score: 0, createdAt: '2026-02-20' },
  ];
  const query = (rows: unknown) => {
    const cursor = { then: (resolve: (data: unknown) => void) => resolve(rows), sort: () => cursor, select: () => cursor, limit: () => cursor, populate: () => cursor, lean: async () => rows };
    return cursor;
  };
  t.mock.method(Report, 'find', (filter: object) => {
    assert.deepEqual(filter, { userId });
    return query(reports);
  });
  t.mock.method(CodingResult, 'find', (filter: object) => {
    assert.deepEqual(filter, { userId });
    return query([{ _id: 'a', testId: { title: 'SQL' }, percentage: 0, score: 15, answers: ['private'], weakAreas: ['Joins'] }]);
  });
  t.mock.method(Interview, 'find', (filter: object) => {
    assert.deepEqual(filter, { userId, status: 'completed' });
    return query([{ _id: 'i', domain: 'hr', overallScore: 80, questions: ['private'], feedback: 'Good structure' }]);
  });
  const { Job } = await import('../models/Job.js');
  const { calculateJobMatch, readinessScore } = await import('../services/recommendation.service.js');
  const profile = new Profile({ userId, jobMatchScore: 0, codingScore: 15, interviewScore: 80 });
  const listing = new Job({ title: 'Engineer', skills: ['C++'], location: 'Pune' });
  t.mock.method(profile, 'save', async () => profile);
  t.mock.method(Profile, 'findOne', () => query(profile));
  t.mock.method(Job, 'find', () => query([listing.toObject()]));
  let result;
  await getAnalytics({ user, query: { view: 'progress' } } as unknown as Request, {
    json: ({ data }: { data: unknown }) => { result = data; },
  } as ExpressResponse, fail);
  const data = result as unknown as { scores: { jobMatch: number }; placementReadiness: number; placementTrend: unknown[]; codingHistory: Record<string, unknown>[]; interviewHistory: Record<string, unknown>[] };
  assert.equal(data.scores.jobMatch, calculateJobMatch(profile, listing.skills, listing.title, listing.location, listing.jobType, listing.workMode).totalScore);
  assert.equal(data.placementReadiness, readinessScore(profile));
  assert.deepEqual(data.placementTrend, [{ score: 0, date: '2026-02-20' }]);
  assert.equal(data.codingHistory[0].score, 0);
  assert.equal(data.codingHistory[0].title, 'SQL');
  assert.deepEqual(data.codingHistory[0].weakAreas, ['Joins']);
  assert.equal(data.interviewHistory[0].feedback, 'Good structure');
  assert.equal(JSON.stringify(data).includes('private'), false);
});

it('reports every student below 50 while limiting the review list and matching the selected college exactly', async t => {
  const { getOverview } = await import('../controllers/placement.controller.js');
  const { Application } = await import('../models/Application.js');
  const people = Array.from({ length: 14 }, (_, index) => new User({ name: 'Student ' + index }));
  const profiles = people.map((person, index) => new Profile({
    userId: person._id, placementReadinessScore: index === 13 ? 50 : 10 + index,
    education: { collegeName: 'East (A)', branch: 'CS' },
  }));
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => ({ role: 'admin' }) }) }));
  t.mock.method(User, 'find', () => ({ select: async () => people }));
  t.mock.method(Profile, 'find', async (filter: Record<string, RegExp>) => {
    assert.ok(filter['education.collegeName'].test('East (A)'));
    assert.ok(!filter['education.collegeName'].test('East (A) Extension'));
    return profiles;
  });
  t.mock.method(Application, 'find', () => ({ populate: async () => [] }));
  const json = t.mock.fn();
  await getOverview({ user: { userId, role: 'admin' }, query: { college: 'East (A)' } } as unknown as Request,
    { json } as unknown as ExpressResponse, fail);
  const { data } = json.mock.calls[0].arguments[0];
  assert.equal(data.atRiskCount, 13);
  assert.equal(data.atRiskStudents.length, 10);
  assert.equal(data.atRiskStudents[0].readiness, 10);
  assert.equal(data.totalStudents, 14);
});

it('creates a new conversation only when both the question and reply are ready', async t => {
  const { sendMessage } = await import('../services/chat.service.js');
  const { Chat } = await import('../models/Chat.js');
  const { Application } = await import('../models/Application.js');
  const { geminiService } = await import('../ai/gemini.service.js');
  t.mock.method(Profile, 'findOne', async () => null);
  t.mock.method(User, 'findById', () => ({ select: async () => null }));
  t.mock.method(Resume, 'findOne', () => ({ sort: async () => null }));
  t.mock.method(Application, 'countDocuments', async () => 0);
  t.mock.method(Chat, 'create', async () => { throw new Error('Premature write'); });
  const saved = t.mock.method(Chat.prototype, 'save', async () => {});
  let available = false;
  t.mock.method(geminiService, 'chat', async () => {
    if (!available) throw new Error('Service unavailable');
    return 'Sample reply';
  });
  await assert.rejects(sendMessage(userId, 'A question'), /Service unavailable/);
  assert.equal(saved.mock.callCount(), 0);
  available = true;
  const { chat } = await sendMessage(userId, 'A question');
  assert.equal(saved.mock.callCount(), 1);
  assert.deepEqual(chat.messages.map(m => m.content), ['A question', 'Sample reply']);
});
