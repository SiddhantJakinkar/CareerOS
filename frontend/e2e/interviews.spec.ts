import { expect, test, type Page } from '@playwright/test';

async function simulateMedia(page: Page) {
  // No real camera, microphone, speaker or transcription service is used in this suite.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: {
      speak: (utterance: SpeechSynthesisUtterance) => utterance.dispatchEvent(new Event('end')),
      cancel: () => {},
    } });
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, name, { configurable: true, value: undefined });
    }
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      const root = document.documentElement;
      if (root.dataset.deny === 'yes') throw new Error('Permission denied');
      const stream = new MediaStream();
      root.dataset.capturing = 'yes';
      stream.getTracks = () => [{ stop: () => { root.dataset.capturing = 'no'; } } as MediaStreamTrack];
      return stream;
    } });
    HTMLMediaElement.prototype.play = async () => {};
    class FakeRecorder {
      state = 'inactive';
      mimeType = 'audio/webm';
      stream: MediaStream;
      ondataavailable?: (ev: { data: Blob }) => void;
      onstop?: () => void;
      constructor(stream: MediaStream) { this.stream = stream; }
      start() {
        if (document.documentElement.dataset.recordFail === 'yes') throw new Error('Recording unavailable');
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['example audio'], { type: this.mimeType }) });
        this.onstop?.();
      }
    }
    Object.defineProperty(window, 'MediaRecorder', { value: FakeRecorder });
  });
}

for (const width of [320, 390, 1440]) {
  test('practice a saved role, resume it and review every answer at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 925 });
    await simulateMedia(page);
    const user = { id: 's1', role: 'user', name: 'Anita Rao', email: 'student@example.org', onboardingCompleted: true };
    const job = { _id: '507f1f77bcf86cd799439011', title: 'Frontend Engineer', company: 'Example Labs', location: 'Pune, India',
      skills: ['React', 'TypeScript', 'Testing'], jobType: 'Full-time', workMode: 'Hybrid', experience: '0–2 years',
      description: 'Build accessible analytics tools for university students. Collaborate with product designers and backend engineers.',
      responsibilities: ['Create charts for placement data', 'Improve page load time on mobile'],
      requirements: ['Experience with component testing', 'Familiarity with accessible HTML'] };
    const session = {
      _id: '507f1f77bcf86cd799439012', type: width < 800 ? 'voice' : 'mock', domain: 'react', createdAt: new Date().toISOString(),
      status: 'in_progress', currentQuestionIndex: 0, liveMeta: { jobTitle: job.title, companyName: job.company, jobId: job._id },
      questions: ['How would you design an accessible chart?', 'Tell us about a bug you fixed.', 'How do you test a component?'],
      metrics: { technicalKnowledge: 75, communication: 80, clarity: 80, problemSolving: 70, confidence: 85 },
      overallScore: 78, feedback: 'Focus on problem solving.', suggestions: ['Give an example of a tradeoff.'],
    };
    const answers: unknown[] = [];
    const errors: string[] = [];
    let started = false;
    let adviceCalls = 0;
    let listingCalls = 0;
    let videoStarts = 0;
    let videoTurns = 0;
    let savedLiveIndex = 0;
    let practiceSubmissions = 0;
    const quotaError = { status: 429, json: { code: 'WHISPER_QUOTA', message: 'Whisper quota exhausted. Type your answer to continue.' } };
    const voiceProviders: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      const responses: Record<string, unknown> = {
        '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
        '/api/dashboard': { scores: { ats: 70, coding: 82, interview: 0, jobMatch: 75 }, applicationStats: {}, recommendedJobs: [job] },
        '/api/profile': { academicStream: 'engineering' },
        '/api/jobs/saved': [{ jobId: job }, { jobId: null }],
        '/api/interview/domains': { recommended: 'hr', reason: 'Based on your profile',
          domains: [{ id: 'hr', label: 'HR', description: 'Communication skills' }], targetRole: 'Developer' },
        '/api/interview': started ? [session] : [],
        '/api/skills/roadmap': [],
        '/api/interview/start': { interview: session },
        '/api/voice/transcribe': { transcript: 'A transcript for review.' },
      };
      if (path === '/api/jobs/' + job._id) {
        listingCalls++;
        responses[path] = { job, practiceDomain: { id: 'react', label: 'React' }, matchAnalysis: { algorithmic: {
          weights: { skillsMatch: 40, educationMatch: 15, codingScore: 10, interviewScore: 10, preferencesMatch: 20, locationMatch: 5 },
          totalScore: 75, matchedSkills: ['react', 'typescript'], missingSkills: ['testing'], skillsMatch: 67,
          educationMatch: 100, codingScore: 82, interviewScore: 0, preferencesMatch: 90, locationMatch: 100,
        } } };
      }
      if (path.endsWith('/match')) {
        adviceCalls++;
        responses[path] = { ai: { strengthAreas: ['User interfaces'], reason: 'Strong experience with React.', recommendations: ['Show a test case.'] } };
      }
      if (path.endsWith('/voice/transcribe')) {
        const body = route.request().postDataBuffer()?.toString() ?? '';
        if (!body.includes('example audio')) errors.push('Original clip missing');
        voiceProviders.push(body.includes('gemini') ? 'gemini' : 'whisper');
        if (width === 320 && voiceProviders.length === 1) return route.fulfill(quotaError);
        if (width === 390 && voiceProviders.length === 1) return route.abort('failed');
      }
      if (path.endsWith('/live/start')) {
        videoStarts++;
        responses[path] = { interview: session, currentQuestion: 'Describe the tradeoff.',
          config: { maxQuestions: 3, questionTimeSeconds: 120, silenceSeconds: 10 } };
      }
      if (path.endsWith('/live/turn')) {
        videoTurns++;
        const body = route.request().postDataBuffer()?.toString() ?? '';
        if (!body.includes('name="questionIndex"') || body.includes('video/webm')) errors.push('Wrong live recording');
        if (width === 320) {
          if (!body.includes('A transcript for review.') || body.includes('audio/webm')) errors.push('Expected Gemini transcript only');
        } else if (videoTurns === 1 && !body.includes('audio/webm')) errors.push('Missing live recording');
        if (width === 390 && videoTurns === 1) return route.fulfill(quotaError);
        if (videoTurns === 2 && (body.includes('audio/webm') || !body.includes('I typed this answer.'))) errors.push('Wrong retry payload');
        savedLiveIndex = 1;
        if (width === 1440) return route.abort('failed'); // Server has saved this answer but the response was lost.
        responses[path] = { evaluation: { feedback: 'Good.' }, nextQuestion: 'What else did you try?', questionNumber: 1, isComplete: false };
      }
      if (path.endsWith('/interview/start')) {
        const body = route.request().postDataJSON();
        if (body.count !== 3 || body.domain !== 'react' || body.jobId !== job._id || body.type !== session.type) errors.push('Incorrect settings');
        started = true;
      }
      if (path.endsWith('/interview/answer')) {
        practiceSubmissions++;
        if (width === 390 && practiceSubmissions === 1) return route.abort('failed');
        const body = route.request().postDataJSON();
        if (body.questionIndex !== session.currentQuestionIndex || body.interviewId !== session._id) errors.push('Incorrect question');
        const evaluation = { score: body.questionIndex === 0 ? 0 : 88, feedback: 'Build on that answer.', strengths: ['Clear opening'], improvements: ['Give a concrete result.'] };
        answers.push({ ...body, evaluation, question: session.questions[body.questionIndex] });
        session.currentQuestionIndex++;
        if (session.currentQuestionIndex === 3) session.status = 'completed';
        if ((width === 1440 && body.questionIndex === 0) || (width === 390 && body.questionIndex === 2)) {
          return route.abort('failed');
        }
        responses[path] = { interview: session, evaluation, isComplete: session.status === 'completed' };
      }
      if (path === '/api/interview/report/' + session._id) {
        responses[path] = videoStarts ? {
          interview: { ...session, type: 'live', status: 'in_progress', currentQuestionIndex: savedLiveIndex,
            questions: ['Describe the tradeoff.', 'What else did you try?'] }, answers: [],
        } : { interview: session, answers };
      }
      return route.fulfill({ json: { success: true, data: responses[path] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    await page.getByRole('link', { name: /Frontend Engineer/ }).click();
    await expect(page.getByText('2 of 3 skills matched')).toBeVisible();
    await expect(page.getByText('75%', { exact: true })).toBeVisible();
    expect(adviceCalls).toBe(0);
    await page.getByText('How the match is calculated').click();
    await expect(page.getByRole('row', { name: 'Skills 40% 67%' })).toBeVisible();
    await page.getByRole('button', { name: 'Get AI advice' }).click();
    await expect(page.getByText('Show a test case.')).toBeVisible();
    expect(adviceCalls).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: 'node_modules/.tmp/jobfit-' + width + '.png', fullPage: true });
    await page.getByRole('link', { name: 'Practice interview', exact: true }).click();
    await expect(page.getByLabel('Interview focus')).toHaveValue('react');
    await page.getByLabel('Practice for a role').selectOption('');
    await expect(page.getByLabel('Interview focus')).toHaveValue('hr');
    await page.getByLabel('Practice for a role').selectOption(job._id);
    await page.getByRole('button', { name: /^Video/ }).click();
    await expect(page.getByRole('button', { name: 'Start Job Practice Interview' })).toBeDisabled();
    await page.getByRole('button', { name: width < 800 ? /^Voice/ : /^Text/ }).click();
    await page.getByRole('button', { name: '3 questions' }).click();
    await expect(page.getByText('Review Testing')).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/setup-' + width + '.png', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(listingCalls).toBe(1);
    await page.getByRole('button', { name: /Start (voice|text) interview/ }).click();
    for (let index = 0; index < 3; index++) {
      await expect(page.getByText('Question ' + (index + 1) + ' of 3', { exact: true })).toBeVisible();
      const send = page.getByRole('button', { name: 'Submit answer' });
      await expect(send).toBeDisabled();
      if (index === 0 && width < 800) {
        await page.getByRole('button', { name: 'Record answer' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-capturing', 'yes');
        await page.getByRole('button', { name: 'Stop recording' }).click();
        if (width === 320) {
          await expect(page.getByRole('alert').filter({ hasText: 'quota exhausted' })).toBeVisible();
          expect(voiceProviders).toEqual(['whisper']);
          await expect(page.getByRole('button', { name: 'Retry with Whisper' })).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Transcribe clip with Gemini' })).toBeVisible();
          await page.getByRole('button', { name: 'Use Gemini for this clip and round' }).click();
          await expect(page.getByRole('checkbox', { name: /Use Gemini instead of Whisper/ })).toBeChecked();
        } else {
          await page.getByRole('button', { name: 'Retry with Whisper' }).click();
        }
        await expect(page.getByLabel('Your answer')).toHaveValue('A transcript for review.');
        expect(voiceProviders).toEqual(width === 320 ? ['whisper', 'gemini'] : ['whisper', 'whisper']);
        await expect(page.locator('html')).toHaveAttribute('data-capturing', 'no');
        expect(answers).toHaveLength(0);
      }
      if (width === 320 && index > 0) {
        const gemini = page.getByRole('checkbox', { name: /Use Gemini instead of Whisper/ });
        if (index === 1) await gemini.check();
        else await expect(gemini).toBeChecked();
      }
      await page.getByLabel('Your answer').fill('My example ' + index);
      await send.click();
      if (width === 390 && index === 0) {
        await expect(page.getByText(/Your draft is still here/)).toBeVisible();
        await expect(page.getByLabel('Your answer')).toHaveValue('My example 0');
        await send.click();
      }
      if (index === 0) {
        await expect(page.getByText('Feedback for answer 1')).toBeVisible();
        await expect(page.getByText('Give a concrete result.')).toBeVisible();
        await page.getByRole('link', { name: 'All interviews' }).click();
        await page.reload();
        await page.getByRole('link', { name: /Resume$/ }).click();
      } else if (index === 1) {
        await page.getByRole('button', { name: 'Next question' }).click();
      }
    }
    await expect(page.getByRole('heading', { name: 'Interview review' })).toBeVisible();
    expect(answers).toHaveLength(3);
    expect(practiceSubmissions).toBe(width === 390 ? 4 : 3);
    await page.reload();
    await expect(page.locator('summary')).toHaveCount(3);
    await page.locator('summary').first().click();
    await expect(page.getByText('0%', { exact: true })).toBeVisible();
    await expect(page.getByText('My example 0')).toBeVisible();
    await expect(page.getByText('Give a concrete result.').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Practice again' })).toHaveAttribute('href', /jobId=507f/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.getByText('78%', { exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.screenshot({ path: 'node_modules/.tmp/review-' + width + '.png', fullPage: true });
    await page.getByRole('link', { name: 'Practice again' }).click();
    await page.getByRole('button', { name: /^Video/ }).click();
    const startVideo = page.getByRole('button', { name: 'Start Job Practice Interview' });
    await page.getByRole('checkbox', { name: /I agree to AI evaluation/ }).check();
    await page.evaluate(() => { document.documentElement.dataset.deny = 'yes'; });
    await startVideo.click();
    await expect(page.getByText(/Allow camera and microphone access/).first()).toBeVisible();
    expect(videoStarts).toBe(0);
    await page.evaluate(() => { document.documentElement.dataset.deny = 'no'; });
    if (width === 320) {
      await page.evaluate(() => { document.documentElement.dataset.recordFail = 'yes'; });
      await startVideo.click();
      await expect(page.locator('html')).toHaveAttribute('data-capturing', 'no');
      expect(videoStarts).toBe(0);
      await page.getByRole('checkbox', { name: /Use Gemini instead of Whisper/ }).check();
      await page.evaluate(() => {
        document.documentElement.dataset.recordFail = 'no';
        class InterruptedCaptions extends EventTarget {
          onresult?: (event: unknown) => void;
          start() {
            queueMicrotask(() => {
              this.onresult?.({ results: [[{ transcript: 'Partial answer' }]] });
              this.dispatchEvent(new Event('end'));
            });
          }
          stop() {}
        }
        Object.defineProperty(window, 'SpeechRecognition', { value: InterruptedCaptions });
      });
    }
    await startVideo.click();
    await expect(page.getByText('Describe the tradeoff.')).toBeVisible();
    await page.getByRole('button', { name: 'Submit answer' }).click();
    if (width === 390) {
      await expect(page.getByText(/Timer paused/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Transcribe clip with Gemini' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Use Gemini for this clip and round' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Retry with Whisper' })).toHaveCount(0);
      await page.getByLabel('Edit or type your answer').fill('I typed this answer.');
      await page.getByRole('button', { name: 'Submit answer' }).click();
    }
    await expect(page.getByText('What else did you try?')).toBeVisible();
    expect(videoStarts).toBe(1);
    if (width === 320) expect(voiceProviders).toEqual(['whisper', 'gemini', 'gemini']);
    expect(videoTurns).toBe(width === 390 ? 2 : 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (width === 1440) {
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Leave interview' }).click();
    } else {
      await page.getByRole('button', { name: 'Open navigation' }).click();
      await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-capturing', 'no');
    expect(errors).toEqual([]);
  });
}

test('retries the same screening start after a lost response', async ({ page }) => {
  await simulateMedia(page);
  const token = 'a'.repeat(48);
  const attempts: string[] = [];
  const user = { id: 's1', role: 'user', name: 'Anita Rao', email: 'student@example.org', onboardingCompleted: true };
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const responses: Record<string, unknown> = {
      '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
      '/api/dashboard': { scores: {}, applicationStats: {}, recommendedJobs: [] },
      '/api/profile': { academicStream: 'engineering' },
      '/api/interview': [], '/api/skills/roadmap': [],
      ['/api/interview/invites/public/' + token]: {
        domain: 'hr', domainLabel: 'HR', jobTitle: 'Engineer', companyName: 'Studio', maxQuestions: 3,
      },
    };
    if (path === '/api/interview/live/start') {
      const body = route.request().postDataJSON();
      attempts.push(body.attemptId);
      if (attempts.length === 1) return route.abort('failed');
      responses[path] = {
        interview: { _id: 'example', liveMeta: { maxQuestions: 3 } }, currentQuestion: 'What did you build?',
        config: { maxQuestions: 6, questionTimeSeconds: 120, silenceSeconds: 10 },
      };
    }
    return route.fulfill({ json: { success: true, data: responses[path] ?? { count: 0 } } });
  });
  await page.goto('/login');
  await page.locator('input[type=email]').fill(user.email);
  await page.locator('input[type=password]').fill('Mock-pass-123');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
  await page.goto('/interview/join/' + token);
  await page.getByRole('checkbox', { name: /I agree to AI evaluation/ }).check();
  const start = page.getByRole('button', { name: /Start Interview/ });
  await start.click();
  await expect(page.getByText(/Retry in this tab/)).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-capturing', 'no');
  await start.click();
  await expect(page.getByText('What did you build?')).toBeVisible();
  await expect(page.getByText(/Q1\/3/)).toBeVisible();
  expect(attempts[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Leave interview' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-capturing', 'no');
});
