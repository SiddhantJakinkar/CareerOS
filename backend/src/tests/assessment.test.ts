import './env.js';
import { it, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { CodingResult, type ICodingResult } from '../models/CodingResult.js';
import { CodingTest } from '../models/CodingTest.js';
import { Profile } from '../models/Profile.js';
import { Report } from '../models/Report.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { submitTest, submitTestSchema } from '../controllers/coding.controller.js';

const userId = '507f1f77bcf86cd799439011';
const testId = '507f1f77bcf86cd799439077';
const attemptId = 'd729f2ff-27fa-488d-9498-e8cec6845469';
const payload = { attemptId, testId, answers: [{ questionId: 'a', answer: 'HTML' }], timeTaken: 8 };

function setup(t: TestContext) {
  const results = new Map<string, ICodingResult>();
  const reports = new Set<string>();
  const activity = t.mock.method(ActivityLog, 'create', async () => ({}));
  t.mock.method(Profile, 'findOne', async () => null);
  t.mock.method(CodingTest, 'findById', async () => ({
    title: 'Web basics', category: 'javascript', totalPoints: 30,
    questions: [
      { id: 'a', topic: 'Web', correctAnswer: 'HTML', points: 10 },
      { id: 'b', topic: 'Web', correctAnswer: 'CSS', points: 10 },
      { id: 'c', topic: 'Node.js', correctAnswer: 'Labels', points: 10 },
    ],
  }));
  type AttemptKey = { userId: string; attemptId: string };
  const key = (record: AttemptKey) => record.userId + ':' + record.attemptId;
  t.mock.method(CodingResult, 'create', async (record: AttemptKey) => {
    if (results.has(key(record))) throw Object.assign(new Error('Duplicate attempt'), { code: 11000 });
    const result = new CodingResult(record);
    assert.equal(result.validateSync(), undefined);
    results.set(key(record), result);
    return result;
  });
  t.mock.method(CodingResult, 'findOne', async (filter: AttemptKey) => results.get(key(filter)));
  const reportWrite = t.mock.method(Report, 'updateOne', async (
    filter: { _id: unknown; type: string },
    update: { $setOnInsert: { data: { result: ICodingResult } } },
    options: { upsert: boolean }
  ) => {
    assert.ok(options.upsert);
    assert.equal(filter.type, 'coding');
    assert.equal(String(filter._id), String(update.$setOnInsert.data.result._id));
    const id = String(filter._id);
    const inserted = !reports.has(id);
    reports.add(id);
    return { upsertedCount: Number(inserted) };
  });
  async function submit(body = payload, owner = userId) {
    let result!: ICodingResult;
    const req = { user: { userId: owner }, body: submitTestSchema.parse(body) } as unknown as Request;
    const res = { json: ({ data }: { data: ICodingResult }) => { result = data; } } as unknown as Response;
    await submitTest(req, res, err => { throw err; });
    return result;
  }
  return { submit, results, reports, activity, reportWrite };
}

it('counts skipped questions in each topic and rejects unknown questions', async t => {
  const { submit } = setup(t);
  const result = await submit();
  assert.equal(result.percentage, 33);
  assert.deepEqual(result.toJSON().topicAnalysis, {
    Web: { correct: 1, total: 2, percentage: 50 }, 'Node.js': { correct: 0, total: 1, percentage: 0 },
  });
  assert.deepEqual([...result.weakAreas], ['Web', 'Node.js']);
  await assert.rejects(submit({ ...payload, answers: [{ questionId: 'other', answer: 'HTML' }] }), { statusCode: 400 });
});

it('keeps a single result, report and activity for simultaneous deliveries and lost responses', async t => {
  const { submit, results, reports, activity } = setup(t);
  assert.ok(CodingResult.schema.indexes().some(([keys, options]) =>
    keys.userId && keys.attemptId && options.unique && options.partialFilterExpression));
  const [a, b] = await Promise.all([submit(), submit()]);
  const c = await submit();
  assert.equal(String(a._id), String(b._id));
  assert.equal(String(a._id), String(c._id));
  assert.equal(results.size, 1);
  assert.equal(reports.size, 1);
  assert.equal(activity.mock.callCount(), 1);
  await assert.rejects(submit({ ...payload, answers: [] }), { statusCode: 409 });
  await submit(payload, '507f1f77bcf86cd799439022');
  await submit({ ...payload, attemptId: '19c4482c-405e-4fdd-8918-95449f1488ec' });
  assert.equal(results.size, 3);
  assert.equal(reports.size, 3);
});

it('repairs a failed report write without grading a second attempt', async t => {
  const { submit, results, reports, reportWrite } = setup(t);
  reportWrite.mock.mockImplementationOnce(async () => { throw new Error('Report unavailable'); });
  await assert.rejects(submit(), /Report unavailable/);
  assert.equal(results.size, 1);
  assert.equal(reports.size, 0);
  await submit();
  assert.equal(results.size, 1);
  assert.equal(reports.size, 1);
});

it('accepts a racing report insert only when the stored report belongs to this student and result', async t => {
  const { submit, reportWrite, activity } = setup(t);
  const first = await submit();
  const duplicate = Object.assign(new Error('Concurrent report insert'), { code: 11000 });
  reportWrite.mock.mockImplementation(async () => { throw duplicate; });
  let matchingReport = true;
  const exists = t.mock.method(Report, 'exists', async (query: Record<string, unknown>) => {
    assert.equal(String(query._id), String(first._id));
    assert.equal(query.userId, userId);
    assert.equal(query.type, 'coding');
    assert.equal(String(query['data.result._id']), String(first._id));
    return matchingReport ? { _id: first._id } : null;
  });
  assert.equal(String((await submit())._id), String(first._id));
  assert.equal(activity.mock.callCount(), 1);
  matchingReport = false;
  await assert.rejects(submit(), { code: 11000 });
  assert.equal(exists.mock.callCount(), 2);
  assert.equal(activity.mock.callCount(), 1);
});
