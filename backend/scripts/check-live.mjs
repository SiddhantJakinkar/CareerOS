// Run manually from backend with node --import tsx scripts/check-live.mjs.
// Never run by CI. No user accounts, credentials or existing application records are read for the test.
import 'dotenv/config';
import mongoose from 'mongoose';
import { logger } from '../src/utils/logger.ts';
import { env } from '../src/config/env.ts';

mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
mongoose.set('sanitizeFilter', true);
mongoose.set('transactionAsyncLocalStorage', true);
mongoose.set('bufferCommands', false);
logger.silent = true;
const { Interview } = await import('../src/models/Interview.ts');
const { TokenUsage } = await import('../src/models/TokenUsage.ts');
const { generateInterviewQuestions, evaluateInterviewAnswer } = await import('../src/ai/prompts/index.ts');
const { recordPracticeAnswer } = await import('../src/services/practice.service.ts');
const { getInterviewReport } = await import('../src/controllers/interview.controller.ts');
const userId = new mongoose.Types.ObjectId().toString();
const scratch = new mongoose.Types.ObjectId();
const abort = new Error('intentional rollback');

function failure(step, error) {
  process.exitCode = 1;
  const text = String(error?.message || '');
  const known = text.match(/(rate limited|invalid gemini api key|model is unavailable|all configured gemini api keys failed|incomplete or invalid result|invalid response|authentication failed|querySrv|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|ETIMEDOUT|IP whitelist|allowlist|transaction numbers|certificate|not authorized|rollback failed)/i);
  console.log(JSON.stringify({ step, ok: false, type: error?.name, status: error?.statusCode, code: error?.code, reason: known?.[0] }));
}

async function rollback(work) {
  try {
    await mongoose.connection.transaction(async session => {
      await work(session);
      throw abort;
    });
  } catch (error) {
    if (error !== abort) throw error;
  }
}

async function database() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 8000 });
  const db = mongoose.connection.db;
  const ping = await db.command({ ping: 1 });
  const atlas = /\.mongodb\.net$/i.test(mongoose.connection.host);
  console.log(JSON.stringify({ step: 'database', atlas, ping: ping.ok === 1, namedDatabase: !!db.databaseName }));
  await rollback(async session => {
    await new Interview({ _id: scratch, userId, domain: 'react', type: 'mock', questions: ['Synthetic connection check'] }).save({ session });
    const found = await Interview.findOne({ _id: scratch, userId }).session(session).lean();
    if (found?.questions[0] !== 'Synthetic connection check') throw new Error('round trip failed');
  });
  if (await Interview.exists({ _id: scratch })) throw new Error('rollback failed');
  console.log(JSON.stringify({ step: 'mongoose', write: true, read: true, rollbackVerified: true }));
}

async function practice(connected) {
  const role = { jobTitle: 'Frontend developer', companyName: 'Example Studio', jobSkills: ['React', 'Testing'],
    jobDescription: 'Build keyboard accessible forms and test them with screen readers.' };
  const questions = await generateInterviewQuestions(userId, 'React', 3, undefined, role);
  console.log(JSON.stringify({ step: 'gemini', questions: questions.length, nonempty: questions.every(Boolean) }));
  const answer = 'I used native form labels and keyboard focus order. I tested tab and enter with a keyboard, then added an automated focus test.';
  if (!connected) {
    const evaluation = await evaluateInterviewAnswer(userId, questions[0], answer, 'React', role);
    console.log(JSON.stringify({ step: 'gemini evaluation', score: evaluation.score, feedback: !!evaluation.feedback }));
    return;
  }
  const session = await Interview.create({ _id: scratch, userId, domain: 'react', type: 'mock', questions, liveMeta: role });
  const result = await recordPracticeAnswer(userId, session, answer, 0);
  let review;
  await getInterviewReport({ user: { userId }, params: { id: scratch.toString() } },
    { json: ({ data }) => { review = data; } }, error => { throw error; });
  const roundTrip = review.answers.length === 1 && review.answers[0].answer === answer &&
    review.answers[0].evaluation.score === result.evaluation.score && review.interview.currentQuestionIndex === 1 &&
    review.interview.metrics.clarity === Math.round(result.evaluation.clarity);
  if (!roundTrip) throw new Error('round trip failed');
  console.log(JSON.stringify({ step: 'live interview', feedback: !!result.evaluation.feedback, score: result.evaluation.score, roundTrip }));
}

try {
  let connected = false;
  try {
    await database();
    connected = true;
  } catch (error) {
    failure('database', error);
    await mongoose.disconnect();
  }
  if (!process.argv.includes('--database-only')) {
    try {
      if (connected) await rollback(() => practice(true));
      else await practice(false);
    } catch (error) {
      failure('gemini interview', error);
    }
    if (connected) {
      const remaining = !!await Interview.exists({ _id: scratch }) || !!await TokenUsage.exists({ userId });
      console.log(JSON.stringify({ step: 'test records', rollbackVerified: !remaining }));
      if (remaining) process.exitCode = 1;
    }
  }
} catch (error) {
  failure('cleanup', error);
} finally {
  await mongoose.disconnect();
}
