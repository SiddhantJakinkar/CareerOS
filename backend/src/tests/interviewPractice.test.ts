import './env.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { Interview } from '../models/Interview.js';
import { Profile } from '../models/Profile.js';
import { Job } from '../models/Job.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { geminiService } from '../ai/gemini.service.js';
import { startInterview, startInterviewSchema, submitAnswer } from '../controllers/interview.controller.js';
import { inferInterviewDomainFromJob } from '../constants/interviewDomains.js';
import { calculateJobMatch } from '../services/recommendation.service.js';

const userId = '507f1f77bcf86cd799439011';
const jobId = '507f1f77bcf86cd799439012';
const req = (body: unknown) => ({ user: { userId }, body }) as Request;
const fail = (error?: unknown) => { throw error; };
const evaluation = (score: number) => ({
  score, technicalKnowledge: score, communication: score, clarity: score, confidence: score, problemSolving: score,
  feedback: 'feedback', improvements: ['Add examples'], strengths: ['Clear'],
});

it('requires real role keywords and distinguishes JavaScript from Java', () => {
  assert.equal(inferInterviewDomainFromJob({ title: 'JavaScript', description: 'Develop web interfaces' }), 'react');
  assert.equal(inferInterviewDomainFromJob({ title: 'Design intern', description: 'Make email layouts' }), 'design');
  assert.equal(inferInterviewDomainFromJob({ title: 'Sales intern', description: 'Retail sales' }), 'marketing');
});

it('matches whole locations, compares skill names once and handles a missing skill list', () => {
  const profile = new Profile({ skills: { languages: ['JavaScript'] }, careerPreferences: { preferredLocations: ['Goa'] } });
  const result = calculateJobMatch(profile, ['javascript', ' JavaScript ', 'SQL'], 'Developer', 'Goa, India', '', '');
  assert.equal(result.skillsMatch, 50);
  assert.equal(result.locationMatch, 100);
  assert.equal(calculateJobMatch(profile, [], '', '', '', '').locationMatch, 50);
  assert.equal(calculateJobMatch(profile, [], '', 'Goatown', '', '').locationMatch, 50);
});

it('grounds the selected round in the stored listing and respects the requested length', async t => {
  assert.throws(() => startInterviewSchema.parse({ domain: 'react', count: 100 }));
  assert.throws(() => startInterviewSchema.parse({ domain: 'react', jobId: 'invalid' }));
  const body = startInterviewSchema.parse({ domain: 'react', count: 3, jobId, company: 'Fake' });
  t.mock.method(Profile, 'findOne', () => ({ lean: async () => null }));
  t.mock.method(Job, 'findById', (id: string) => {
    assert.equal(id, jobId);
    return new Job({ _id: id, company: 'Example Labs', title: 'Frontend Engineer', skills: ['React'], description: 'Build calendars' });
  });
  t.mock.method(ActivityLog, 'create', async () => ({}));
  t.mock.method(geminiService, 'generateJSON', async (...args: unknown[]) => {
    const prompt = String(args.at(-1));
    assert.match(prompt, /Build calendars/);
    assert.match(prompt, /Example Labs/);
    assert.doesNotMatch(prompt, /Fake/);
    return { questions: ['first', 'second', 'third'] };
  });
  t.mock.method(Interview, 'create', async (fields: object) => new Interview(fields));
  const json = t.mock.fn();
  await startInterview(req(body), { status: () => ({ json }) } as unknown as Response, fail);
  const { interview } = json.mock.calls[0].arguments[0].data;
  assert.equal(interview.liveMeta.jobId.toString(), jobId);
  assert.equal(interview.questions.length, 3);
});

it('rejects a stale answer before evaluation or persistence', async t => {
  const interview = new Interview({ userId, type: 'mock', domain: 'react', questions: ['a', 'b'], currentQuestionIndex: 1 });
  t.mock.method(Interview, 'findOne', async () => interview);
  const evaluate = t.mock.method(geminiService, 'generateJSON', async () => { throw new Error('unexpected evaluation'); });
  await assert.rejects(submitAnswer(req({ interviewId: interview.id, questionIndex: 0, answer: 'old' }), {} as Response, fail), { statusCode: 409 });
  assert.equal(evaluate.mock.callCount(), 0);
});

it('weights all answers equally, keeps zeros and excludes skipped live questions', async () => {
  const { scoreAnswer } = await import('../services/interviewScoring.js');
  const interview = new Interview({ userId, type: 'voice', domain: 'react' });
  scoreAnswer(interview, evaluation(0), true);
  interview.currentQuestionIndex++;
  scoreAnswer(interview, evaluation(99));
  assert.equal(interview.metrics.clarity, 99);
  scoreAnswer(interview, evaluation(0));
  scoreAnswer(interview, evaluation(0), true);
  scoreAnswer(interview, evaluation(21));
  assert.equal(interview.metrics.communication, 40);
  assert.equal(interview.overallScore, 40);
});

it('atomically stores voice feedback and progress and rejects a concurrent save', async t => {
  const { recordPracticeAnswer } = await import('../services/practice.service.js');
  const doc = new Interview({ userId, type: 'voice', domain: 'react', questions: ['Explain hooks', 'Next'],
    liveMeta: { companyName: 'Example Labs', jobTitle: 'Developer', jobSkills: ['React'] } });
  t.mock.method(geminiService, 'generateJSON', async (...args: unknown[]) => {
    assert.match(String(args.at(-1)), /Example Labs/);
    return evaluation(86);
  });
  let saved = false;
  t.mock.method(Interview.collection, 'findOneAndUpdate', (filter: { userId: unknown; currentQuestionIndex: number }, update: {
    $set: { metrics: { clarity: number } }; $inc: { currentQuestionIndex: number };
    $push: { practiceAnswers: { evaluation: { score: number }; transcript: string } };
  }) => {
    assert.equal(String(filter.userId), userId);
    assert.equal(filter.currentQuestionIndex, 0);
    assert.equal(update.$inc.currentQuestionIndex, 1);
    assert.equal(update.$push.practiceAnswers.evaluation.score, 86);
    assert.equal(update.$push.practiceAnswers.transcript, 'My answer');
    assert.equal(update.$set.metrics.clarity, 86);
    if (saved) return Promise.resolve(null);
    saved = true;
    return Promise.resolve({ ...doc.toObject(), currentQuestionIndex: 1 });
  });
  const answer = () => recordPracticeAnswer(userId, Interview.hydrate(doc.toObject()), 'My answer', 0, { transcript: 'My answer' });
  const result = await answer();
  assert.equal(result.nextQuestion, 'Next');
  await assert.rejects(answer(), { statusCode: 409 });
});

it('retrieves embedded and earlier answers in order for the signed-in student only', async t => {
  const { getInterviewReport } = await import('../controllers/interview.controller.js');
  const { InterviewAnswer } = await import('../models/InterviewAnswer.js');
  const doc = new Interview({ userId, type: 'voice', domain: 'hr', questions: ['One', 'Two'], currentQuestionIndex: 2,
    practiceAnswers: [{ userId, interviewId: jobId, question: 'Two', questionIndex: 1, answer: 'Hi', evaluation: evaluation(71) }] });
  t.mock.method(Interview.collection, 'findOne', (filter: { userId: unknown }, opts: { projection?: Record<string, number> }) => {
    assert.equal(String(filter.userId), userId);
    assert.notEqual(opts.projection?.practiceAnswers, 0);
    return Promise.resolve(doc.toObject());
  });
  t.mock.method(InterviewAnswer, 'find', (where: { userId: string }) => {
    assert.equal(where.userId, userId);
    return { sort: () => ({ lean: async () => [{ question: 'One' }] }) };
  });
  const json = t.mock.fn();
  await getInterviewReport(Object.assign(req({}), { params: { id: doc.id } }), { json } as unknown as Response, fail);
  const { interview, answers } = json.mock.calls[0].arguments[0].data;
  assert.equal(interview.practiceAnswers, undefined);
  assert.equal(answers[0].question, 'One');
  assert.equal(answers[1].evaluation.score, 71);
});

it('does not save a live response if the next question fails, then saves the retry once', async t => {
  const { processLiveTurn } = await import('../services/liveInterview.service.js');
  const doc = new Interview({ userId, type: 'live', domain: 'react', questions: ['Why React?'] });
  const { InterviewAnswer } = await import('../models/InterviewAnswer.js');
  t.mock.method(InterviewAnswer, 'create', async () => { throw new Error('Turn saved before generation'); });
  const run = () => processLiveTurn(userId, doc.id, { transcript: 'I use React to build a portal.', questionIndex: 0 });
  t.mock.method(Interview.collection, 'findOne', async () => doc.toObject());
  t.mock.method(Profile, 'findOne', async () => null);
  let calls = 0;
  t.mock.method(geminiService, 'generateJSON', async () => {
    calls++;
    if (calls === 2) throw new Error('AI unavailable');
    return calls === 4 ? { question: 'Describe a component.' } : evaluation(85);
  });
  const saves = t.mock.method(Interview.collection, 'findOneAndUpdate', async (filter: { currentQuestionIndex: number }, update: {
    $push: { practiceAnswers: { questionIndex: number } };
  }) => {
    assert.equal(filter.currentQuestionIndex, 0);
    assert.equal(update.$push.practiceAnswers.questionIndex, 0);
    return { ...doc.toObject(), currentQuestionIndex: 1 };
  });
  await assert.rejects(run(), /AI unavailable/);
  assert.equal(saves.mock.callCount(), 0);
  const turn = await run();
  assert.equal(turn.nextQuestion, 'Describe a component.');
  assert.equal(saves.mock.callCount(), 1);
  await assert.rejects(processLiveTurn(userId, doc.id, { questionIndex: 1, transcript: 'stale' }), { statusCode: 409 });
});

it('uses the displayed weights for role matching and counts preferences on word boundaries', () => {
  const profile = new Profile({ academicStream: 'engineering', careerPreferences: { targetRole: 'Java' } });
  const result = calculateJobMatch(profile, [], 'JavaScript developer', 'Pune', 'contract', 'remote');
  assert.equal(result.preferencesMatch, 0);
  assert.equal(Object.values(result.weights).reduce((sum, weight) => sum + weight, 0), 100);
  assert.equal(result.weights.skillsMatch, 40);
  const match = calculateJobMatch(profile, [], 'Junior Java Developer', 'Pune', 'contract', 'remote');
  assert.equal(match.preferencesMatch, 50);
  const weighted = (Object.keys(match.weights) as Array<keyof typeof match.weights>)
    .reduce((sum, key) => sum + match.weights[key] * match[key], 0);
  assert.equal(Math.round(weighted / 100), match.totalScore);
});

it('preserves the persisted aggregate if the last live turn is skipped', async () => {
  const { scoreAnswer } = await import('../services/interviewScoring.js');
  const live = new Interview({ userId, type: 'live', domain: 'react' });
  scoreAnswer(live, evaluation(87));
  const resumed = Interview.hydrate({ ...live.toObject(), currentQuestionIndex: 1, overallScore: 0 });
  scoreAnswer(resumed, evaluation(0), true);
  assert.equal(resumed.overallScore, 87);
  assert.equal(resumed.scoreTotals?.count, 1);
});

it('returns a match that can be calculated using the six visible percentages', () => {
  const profile = new Profile({ academicStream: 'engineering', skills: { languages: ['JS'] },
    education: { degree: 'BTech', branch: 'CS' }, codingScore: 72, interviewScore: 80,
    careerPreferences: { preferredLocations: ['Pune'] } });
  const match = calculateJobMatch(profile, ['JS', 'SQL', 'Go'], 'Developer', 'Pune', 'full-time', 'hybrid');
  assert.equal(match.skillsMatch, 33);
  assert.equal(match.totalScore, 58);
});

it('separates authenticated students even when their requests share a network and header prefix', async () => {
  const { keyByUserOrIp } = await import('../middleware/rateLimiter.js');
  const headers = { authorization: 'Bearer shared.header.prefix.placeholder' };
  const a = { headers, ip: '127.0.0.1', user: { userId } } as unknown as Request;
  const b = { ...a, user: { userId: jobId } } as unknown as Request;
  assert.notEqual(keyByUserOrIp(a), keyByUserOrIp(b));
  assert.equal(keyByUserOrIp({ headers, ip: '127.0.0.1' } as Request), 'ip:127.0.0.1');
});

it('refreshes the job score before calculating readiness for a newly completed interview', async t => {
  const { updatePlacementReadiness, readinessScore } = await import('../services/recommendation.service.js');
  const { CodingResult, Resume } = await import('../models/index.js');
  const profile = new Profile({ userId, jobMatchScore: 0, interviewScore: 0 });
  const listing = { title: 'Developer', location: 'Pune', skills: ['JS'], workMode: 'hybrid', jobType: 'full-time' };
  const query = (data: unknown) => ({ sort: async () => data });
  t.mock.method(Profile, 'findOne', async () => profile);
  t.mock.method(profile, 'save', async () => profile);
  t.mock.method(Resume, 'findOne', () => query(null));
  t.mock.method(Interview, 'findOne', () => query({ overallScore: 85 }));
  t.mock.method(CodingResult, 'findOne', () => query(null));
  t.mock.method(Job, 'find', () => ({
    sort() { return this; }, limit() { return this; }, select() { return this; }, lean: async () => [listing],
  }));
  const readiness = await updatePlacementReadiness(userId);
  assert.equal(profile.interviewScore, 85);
  assert.equal(profile.jobMatchScore, calculateJobMatch(profile, listing.skills, listing.title, listing.location, listing.jobType, listing.workMode).totalScore);
  assert.equal(readiness, readinessScore(profile));
});

it('claims a screening link only once and saves the winning interview in the same transaction', async t => {
  const { startLiveInterview } = await import('../services/liveInterview.service.js');
  const { InterviewInvite } = await import('../models/InterviewInvite.js');
  const invite = new InterviewInvite({
    token: 'a'.repeat(48), status: 'active', domain: 'hr', maxQuestions: 3,
    companyName: 'Example Studio', jobTitle: 'Developer', expiresAt: new Date(Date.now() + 60000),
  });
  t.mock.method(InterviewInvite, 'findOne', async () => invite);
  t.mock.method(Profile, 'findOne', async () => null);
  t.mock.method(geminiService, 'generateJSON', async () => ({ question: 'Tell me about your last project.' }));
  const transaction = {};
  t.mock.method(Interview.db, 'transaction', async (fn: (session: object) => Promise<void>) => fn(transaction));
  let claimed: string | undefined;
  t.mock.method(InterviewInvite, 'updateOne', async (
    filter: { _id: unknown; status: string; expiresAt: { $gt: Date } },
    update: { $set: { status: string; interviewId: unknown } }, options: { session: unknown }
  ) => {
    assert.equal(filter._id, invite._id);
    assert.equal(filter.status, 'active');
    assert.ok(filter.expiresAt.$gt instanceof Date);
    assert.equal(options.session, transaction);
    assert.equal(update.$set.status, 'used');
    if (claimed) return { modifiedCount: 0 };
    claimed = String(update.$set.interviewId);
    return { modifiedCount: 1 };
  });
  const saves = t.mock.method(Interview.prototype, 'save', async (options: { session: unknown }) => {
    assert.equal(options.session, transaction);
  });
  const attempts = await Promise.allSettled([userId, jobId].map(id => startLiveInterview(id, { inviteToken: invite.token })));
  const winner = attempts.find(result => result.status === 'fulfilled');
  assert.ok(winner && winner.status === 'fulfilled');
  assert.equal(winner.value.interview.id, claimed);
  assert.equal(winner.value.interview.liveMeta?.maxQuestions, 3);
  assert.equal(saves.mock.callCount(), 1);
  const conflict = attempts.find(result => result.status === 'rejected');
  assert.equal(conflict?.reason.statusCode, 409);
});

it('keeps a Whisper quota failure actionable and only sends audio to Gemini on request', async t => {
  const { transcribeVoice } = await import('../controllers/voice.controller.js');
  const { env } = await import('../config/env.js');
  const original = env.WHISPER_API_KEY;
  env.WHISPER_API_KEY = 'test-only';
  t.after(() => { env.WHISPER_API_KEY = original; });
  const whisper = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: { code: 'insufficient_quota' } }, { status: 429 }));
  const gemini = t.mock.method(geminiService, 'transcribeSpeech', async () => 'My sample answer');
  const file = { originalname: 'recording.webm', mimetype: 'audio/webm', buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) };
  const json = t.mock.fn();
  const send = (provider?: string) => transcribeVoice(Object.assign(req({ provider }), { file }), { json } as unknown as Response, fail);
  await assert.rejects(send(), { statusCode: 429, code: 'WHISPER_QUOTA', message: /quota exhausted/ });
  assert.equal(gemini.mock.callCount(), 0);
  await send('gemini');
  assert.equal(gemini.mock.callCount(), 1);
  assert.equal(whisper.mock.callCount(), 1);
  assert.equal(json.mock.calls[0].arguments[0].data.transcript, 'My sample answer');
});

it('saves a silent retry as a skip without uploading the recording or losing earlier scores', async t => {
  const { processLiveTurn } = await import('../services/liveInterview.service.js');
  const { scoreAnswer } = await import('../services/interviewScoring.js');
  const doc = new Interview({ userId, type: 'live', domain: 'react', questions: ['First', 'Second'],
    liveMeta: { maxQuestions: 2 }, practiceAnswers: [{ question: 'First', answer: 'My answer', evaluation: evaluation(82) }] });
  scoreAnswer(doc, evaluation(82));
  doc.currentQuestionIndex = 1;
  doc.overallScore = 0;
  t.mock.method(Interview.collection, 'findOne', async () => doc.toObject());
  t.mock.method(Profile, 'findOne', async () => null);
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected upload'); });
  t.mock.method(geminiService, 'generateJSON', async () => { throw new Error('Use local summary'); });
  t.mock.method(Interview.collection, 'findOneAndUpdate', async (_filter: unknown, update: {
    $set: { overallScore: number; status: string }; $push: { practiceAnswers: { answer: string } };
  }) => {
    assert.equal(update.$set.overallScore, 82);
    assert.equal(update.$set.status, 'completed');
    assert.equal(update.$push.practiceAnswers.answer, '(no answer)');
    return { ...doc.toObject(), ...update.$set, currentQuestionIndex: 2 };
  });
  const result = await processLiveTurn(userId, doc.id, {
    questionIndex: 1, silenceTimeout: true, afterRetry: true, audioBuffer: Buffer.from('silent'), audioMime: 'audio/webm',
  });
  assert.ok(result.wasSkipped && result.isComplete);
  assert.equal(result.interview.overallScore, 82);
  assert.equal(upstream.mock.callCount(), 0);
});

it('requires an unambiguous question index on every answer endpoint, including multipart uploads', async () => {
  const { answerSchema, videoAnswerSchema } = await import('../controllers/interview.controller.js');
  const { liveTurnSchema } = await import('../controllers/liveInterview.controller.js');
  const { voiceEvaluateSchema } = await import('../controllers/voice.controller.js');
  const body = { interviewId: userId, answer: 'An answer', transcript: 'An answer' };
  for (const schema of [answerSchema, liveTurnSchema, voiceEvaluateSchema, videoAnswerSchema]) {
    for (const questionIndex of [undefined, null, false, '', ' ', [], -1, 1.5]) {
      assert.equal(schema.safeParse({ ...body, questionIndex }).success, false, 'Invalid index ' + String(questionIndex));
    }
    assert.equal(schema.parse({ ...body, questionIndex: 0 }).questionIndex, 0);
    assert.equal(schema.parse({ ...body, questionIndex: '2' }).questionIndex, 2);
  }
});

it('rejects a stale voice recording before sending any audio upstream', async t => {
  const { evaluateVoice } = await import('../controllers/voice.controller.js');
  const interview = new Interview({ userId, type: 'voice', domain: 'hr', questions: ['a', 'b'], currentQuestionIndex: 1 });
  t.mock.method(Interview, 'findOne', async () => interview);
  const upstream = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected audio'); });
  const file = { originalname: 'sample.webm', mimetype: 'audio/webm', buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3]) };
  const request = Object.assign(req({ interviewId: interview.id, questionIndex: 0 }), { file });
  await assert.rejects(evaluateVoice(request, {} as Response, fail), { statusCode: 409 });
  assert.equal(upstream.mock.callCount(), 0);
});

it('recovers only the original screening start after the response was lost', async t => {
  const { startLiveInterview } = await import('../services/liveInterview.service.js');
  const { InterviewInvite } = await import('../models/InterviewInvite.js');
  const { startLiveSchema } = await import('../controllers/liveInterview.controller.js');
  const start = { inviteToken: 'c'.repeat(48), attemptId: 'c5d25934-27ec-4eb2-b191-a675e26a8846' };
  const invite = new InterviewInvite({
    token: start.inviteToken, status: 'used', usedBy: userId, attemptId: start.attemptId,
    expiresAt: new Date(Date.now() + 60000), interviewId: jobId,
  });
  const interview = new Interview({ _id: jobId, userId, domain: 'hr', type: 'live', questions: ['Ready?'],
    liveMeta: { inviteId: invite._id, maxQuestions: 3 } });
  t.mock.method(InterviewInvite, 'findOne', async () => invite);
  let advanced = false;
  t.mock.method(Interview, 'findOne', async (filter: Record<string, unknown>) => {
    assert.equal(String(filter._id), jobId);
    assert.equal(String(filter.userId), userId);
    assert.equal(filter.status, 'in_progress');
    assert.equal(filter.currentQuestionIndex, 0);
    return advanced ? null : interview;
  });
  const generate = t.mock.method(geminiService, 'generateJSON', async () => { throw new Error('Unexpected generation'); });
  const resumed = await startLiveInterview(userId, startLiveSchema.parse(start));
  assert.equal(resumed.interview.id, jobId);
  assert.equal(resumed.currentQuestion, 'Ready?');
  await assert.rejects(startLiveInterview(jobId, start), { statusCode: 409 });
  await assert.rejects(startLiveInterview(userId, { inviteToken: start.inviteToken }), { statusCode: 409 });
  await assert.rejects(startLiveInterview(userId, { ...start, attemptId: '41e5daf9-262a-4d6f-99d8-761ec6eb9f65' }), { statusCode: 409 });
  advanced = true;
  await assert.rejects(startLiveInterview(userId, start), { statusCode: 409 });
  assert.equal(generate.mock.callCount(), 0);
});

it('invalidates an old dashboard on a recommendation change and repairs stale readiness even if match is unchanged', async t => {
  const { getRecommendedJobs } = await import('../services/job.service.js');
  const { readinessScore } = await import('../services/recommendation.service.js');
  const { cacheSet, cacheGet, CacheKey } = await import('../utils/cache.js');
  const profile = new Profile({ userId, jobMatchScore: 5, codingScore: 80, interviewScore: 85 });
  const job = new Job({ title: 'Developer', location: 'Pune', skills: ['SQL'] });
  const save = t.mock.method(profile, 'save', async () => profile);
  t.mock.method(Job, 'find', () => ({ sort() { return this; }, limit() { return this; }, lean: async () => [job.toObject()] }));
  await cacheSet(CacheKey.dashboardSummary(userId), { old: true }, 30000);
  await cacheSet(CacheKey.dashboard(userId), { old: true }, 30000);
  await cacheSet(CacheKey.profile(userId), { old: true }, 30000);
  const jobs = await getRecommendedJobs(userId, 5, profile);
  assert.equal(profile.jobMatchScore, jobs[0].matchScore?.totalScore);
  assert.equal(await cacheGet(CacheKey.dashboardSummary(userId)), undefined);
  assert.equal(await cacheGet(CacheKey.dashboard(userId)), undefined);
  assert.equal(await cacheGet(CacheKey.profile(userId)), undefined);
  profile.placementReadinessScore = 0;
  await getRecommendedJobs(userId, 5, profile);
  assert.equal(profile.placementReadinessScore, readinessScore(profile));
  await getRecommendedJobs(userId, 5, profile);
  assert.equal(save.mock.callCount(), 2);
});

it('keeps graded zeros in a reloaded round with skipped middle and final questions', async () => {
  const { scoreAnswer } = await import('../services/interviewScoring.js');
  let session = new Interview({ userId, type: 'live', domain: 'hr' });
  for (const score of [90, null, 0, 75, null]) {
    scoreAnswer(session, evaluation(score ?? 0), score == null);
    session.currentQuestionIndex++;
    if (session.currentQuestionIndex < 5) session = Interview.hydrate({ ...session.toObject(), overallScore: 0 });
  }
  assert.equal(session.overallScore, 55);
  assert.equal(session.metrics.communication, 55);
  assert.equal(session.scoreTotals?.count, 3);
});

it('applies separate limits to verified students behind the same IP and keeps anonymous traffic IP-based', async t => {
  const { generalLimiter, aiLimiter, keyByUserOrIp } = await import('../middleware/rateLimiter.js');
  const { authenticate, optionalAuthenticate } = await import('../middleware/auth.js');
  const { generateAccessToken } = await import('../utils/jwt.js');
  const token = (id: string) => generateAccessToken({ userId: id, role: 'user', email: id + '@example.org' });
  const { User } = await import('../models/User.js');
  t.mock.method(User, 'exists', async () => ({ _id: userId }));
  const hit = async (bearer: string, limiter: typeof aiLimiter) => {
    const request = { headers: { authorization: 'Bearer ' + bearer }, ip: '192.0.2.6' } as Request;
    let code = 200;
    const response = {
      setHeader() {}, status(status: number) { code = status; return this; }, send() {},
    } as unknown as Response;
    const identify = limiter === generalLimiter ? optionalAuthenticate : authenticate;
    await identify(request, response, error => { if (error) throw error; });
    await limiter(request, response, error => { if (error) throw error; });
    return { code, key: keyByUserOrIp(request) };
  };
  const a = token(userId);
  const b = token(jobId);
  t.after(async () => {
    for (const key of ['user:' + userId, 'user:' + jobId, 'ip:192.0.2.6']) {
      await generalLimiter.resetKey(key);
      await aiLimiter.resetKey(key);
    }
  });
  assert.notEqual((await hit(a, generalLimiter)).key, (await hit(b, generalLimiter)).key);
  assert.equal((await hit('invalid', generalLimiter)).key, 'ip:192.0.2.6');
  for (let i = 0; i < 15; i++) assert.equal((await hit(a, aiLimiter)).code, 200);
  assert.equal((await hit(a, aiLimiter)).code, 429);
  assert.equal((await hit(b, aiLimiter)).code, 200);
});
