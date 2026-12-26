// Windows only. Generate a test phrase in memory and encode it with the same Chrome recorder as the UI.
// No microphone, user recordings, transcript logs or saved audio. Uses real provider quota.
// --whisper checks the default provider. --live-turn grades a synthetic final answer and reads the report.
import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import mongoose from 'mongoose';
import { strict as assert } from 'node:assert';
import { env } from '../src/config/env.ts';

mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
mongoose.set('sanitizeFilter', true);
mongoose.set('transactionAsyncLocalStorage', true);
const { transcribeVoice } = await import('../src/controllers/voice.controller.ts');
const { TokenUsage } = await import('../src/models/TokenUsage.ts');
const { Interview } = await import('../src/models/Interview.ts');
const { Report } = await import('../src/models/Report.ts');
const { Notification } = await import('../src/models/Notification.ts');
const { liveTurn, liveTurnSchema } = await import('../src/controllers/liveInterview.controller.ts');
const { getInterviewReport } = await import('../src/controllers/interview.controller.ts');
const provider = process.argv.includes('--whisper') ? 'whisper' : 'gemini';
const withTurn = process.argv.includes('--live-turn');
const fail = error => { throw error; };

async function verifyFinalTurn(userId, transcript) {
  const user = { userId };
  const interview = await Interview.create({
    userId, type: 'live', domain: 'react', liveMeta: { maxQuestions: 1 },
    questions: ['Tell me about a web form you built. How did you test accessibility?'],
  });
  const body = liveTurnSchema.parse({ interviewId: interview.id, questionIndex: '0', transcript, durationSeconds: '4' });
  let turn;
  await liveTurn({ user, body }, { json: ({ data }) => { turn = data; } }, fail);
  assert.equal(turn.isComplete, true);
  assert.ok(turn.evaluation.feedback && Number.isFinite(turn.evaluation.score));
  let review;
  await getInterviewReport({ user, params: { id: interview.id } }, { json: ({ data }) => { review = data; } }, fail);
  assert.equal(review.interview.status, 'completed');
  assert.equal(review.answers.length, 1);
  assert.equal(review.answers[0].transcript, transcript);
  assert.equal(review.answers[0].evaluation.score, turn.evaluation.score);
  const report = await Report.findOne({ userId, type: 'interview' }).lean();
  assert.equal(String(report.data.interviewId), interview.id);
  assert.equal(report.score, review.interview.overallScore);
  assert.ok(await Notification.exists({ userId, type: 'interview' }));
  return { savedAnswer: true, evaluated: true, report: true, notification: true };
}
const { chromium } = createRequire(new URL('../../frontend/package.json', import.meta.url))('@playwright/test');

const wav = execFileSync('powershell.exe', ['-NoProfile', '-Command', `
  $ErrorActionPreference = 'Stop'
  Add-Type -AssemblyName System.Speech
  $voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $stream = New-Object System.IO.MemoryStream
  try {
    $voice.SetOutputToWaveStream($stream)
    $voice.Speak('I built a web form and tested keyboard navigation.')
    $voice.SetOutputToNull()
    [Convert]::ToBase64String($stream.ToArray())
  } finally {
    $voice.Dispose()
    $stream.Dispose()
  }
`], { windowsHide: true, encoding: 'utf8' }).trim();

const chrome = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await chrome.newPage();
  await page.route('**/*', route => route.abort());
  const { bytes, mimetype } = await page.evaluate(async encoded => {
    const context = new AudioContext();
    await context.resume();
    const source = context.createBufferSource();
    source.buffer = await context.decodeAudioData(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer);
    const dest = context.createMediaStreamDestination();
    source.connect(dest);
    const recorder = new MediaRecorder(dest.stream);
    const parts = [];
    recorder.ondataavailable = event => parts.push(event.data);
    const done = new Promise(resolve => { recorder.onstop = resolve; });
    source.onended = () => setTimeout(() => recorder.stop(), 150);
    recorder.start();
    source.start();
    await done;
    await context.close();
    return { bytes: Array.from(new Uint8Array(await new Blob(parts).arrayBuffer())), mimetype: recorder.mimeType.split(';')[0] };
  }, wav);
  assert.equal(mimetype, 'audio/webm');
  const userId = new mongoose.Types.ObjectId().toString();
  const file = { buffer: Buffer.from(bytes), originalname: 'recording.webm', mimetype };
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const rollback = new Error('rollback');
  let matched = false;
  let liveTurnCheck;
  try {
    await mongoose.connection.transaction(async () => {
      let transcript;
      await transcribeVoice({ user: { userId }, body: { provider }, file },
        { json: ({ data }) => { transcript = data.transcript; } }, fail);
      matched = /keyboard/i.test(transcript) && /navigation/i.test(transcript);
      if (matched && withTurn) liveTurnCheck = await verifyFinalTurn(userId, transcript);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  const leftovers = await Promise.all([TokenUsage, Interview, Report, Notification].map(model => model.exists({ userId })));
  const clean = leftovers.every(result => !result);
  console.log(JSON.stringify({ provider, mimetype, audioBytes: bytes.length, matched, liveTurnCheck, rollbackVerified: clean }));
  if (!matched || !clean) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ provider, ok: false, type: error.name, status: error.statusCode,
    quota: /quota exhausted/.test(error.message), assertion: error.code === 'ERR_ASSERTION' ? error.operator : undefined }));
  process.exitCode = 1;
} finally {
  await chrome.close();
  await mongoose.disconnect();
}
