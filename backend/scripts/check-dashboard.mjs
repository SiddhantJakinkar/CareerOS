// Optional manual smoke test. Uses a synthetic student and reads the public job catalog.
// Only measurements are printed. All test writes belong to an aborted Atlas transaction.
import 'dotenv/config';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { env } from '../src/config/env.ts';
import { logger } from '../src/utils/logger.ts';

logger.silent = true;
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
mongoose.set('sanitizeFilter', true);
mongoose.set('transactionAsyncLocalStorage', true);
mongoose.set('bufferCommands', false);
const { Profile, Resume, Interview, CodingResult, ActivityLog, Application } = await import('../src/models/index.ts');
const { getDashboard } = await import('../src/controllers/dashboard.controller.ts');
const { invalidateUserCaches } = await import('../src/utils/cache.ts');
const userId = new mongoose.Types.ObjectId().toString();
const abort = new Error('rollback');
const models = [Profile, Resume, Interview, CodingResult, ActivityLog, Application];

async function dashboard(view) {
  let data;
  await getDashboard({ user: { userId }, query: { view } },
    { json: body => { data = body.data; } }, error => { throw error; });
  return JSON.parse(JSON.stringify(data));
}

async function measure() {
  await Profile.create({ userId, interviewScore: 70, codingScore: 80, atsScore: 82,
    academicStream: 'engineering', skills: { languages: ['TypeScript'] } });
  await Resume.create({ userId, fileName: 'sample.pdf', fileUrl: 'https://example.org/sample.pdf',
    publicId: userId, rawText: 'Private resume', analyzedAt: new Date(),
    analysis: { atsScore: 82, extractedSkills: ['TypeScript'] } });
  await Interview.create({ userId, domain: 'react', type: 'mock', status: 'completed',
    questions: ['Private question'], feedback: 'Private feedback', overallScore: 70, completedAt: new Date() });
  await CodingResult.create({ userId, testId: new mongoose.Types.ObjectId(), category: 'practice',
    answers: [{ questionId: '1', answer: 'Private answer' }], percentage: 80, completedAt: new Date() });
  await ActivityLog.create({ userId, action: 'Completed', entity: 'practice', metadata: { detail: 'Private metadata' } });
  await Application.create({ userId, jobId: new mongoose.Types.ObjectId(), status: 'applied', notes: 'Private notes' });

  const full = await dashboard();
  const summary = await dashboard('summary');
  for (const key of ['scores', 'placementReadiness', 'resume', 'applicationStats', 'skillGaps']) {
    assert.deepEqual(summary[key], full[key]);
  }
  assert.equal(summary.resume.atsScore, 82);
  assert.equal(summary.applicationStats.applied, 1);
  assert.equal(summary.codingProgress.length, 1);
  assert.equal(summary.interviewProgress[0].status, 'completed');
  assert.deepEqual(summary.recommendedJobs, full.recommendedJobs.slice(0, 4).map(job => ({
    _id: job._id, title: job.title, company: job.company, location: job.location,
    matchScore: { totalScore: job.matchScore.totalScore },
  })));
  const json = JSON.stringify(summary);
  assert.doesNotMatch(json, /Private|practiceAnswers|"answers"|metadata|description|applications/);
  const fullBytes = Buffer.byteLength(JSON.stringify(full));
  const summaryBytes = Buffer.byteLength(json);
  assert.ok(summaryBytes < fullBytes);
  return { fullBytes, summaryBytes, matchingScores: true, privateFieldsExcluded: true,
    recommendationsChecked: summary.recommendedJobs.length };
}

try {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 8000 });
  let measurements;
  try {
    await mongoose.connection.transaction(async () => {
      await invalidateUserCaches(userId);
      measurements = await measure();
      throw abort;
    });
  } catch (error) {
    if (error !== abort) throw error;
  } finally {
    await invalidateUserCaches(userId);
    for (const model of models) assert.equal(await model.exists({ userId }), null);
    console.log(JSON.stringify({ rollbackVerified: true, collectionsChecked: models.length }));
  }
  console.log(JSON.stringify({ atlas: /\.mongodb\.net$/i.test(mongoose.connection.host), ...measurements }));
} catch (error) {
  process.exitCode = 1;
  console.error(JSON.stringify({ ok: false, type: error.name, code: error.code,
    step: error.stack?.split('\n').find(line => line.includes('check-dashboard.mjs:'))?.match(/mjs:\d+/)?.[0] }));
} finally {
  await mongoose.disconnect();
}
