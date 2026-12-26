import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test('student dashboard and navigation at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const user = { id: 'u1', name: 'Aarav Sharma', email: 'student@example.org', role: 'user', onboardingCompleted: true };
    const job = {
      _id: 'j1', title: 'Web Developer', company: 'Example Digital', location: 'Pune', jobType: 'full-time', workMode: 'hybrid',
      skills: ['TypeScript', 'CSS'], matchScore: { totalScore: 85 }, publisher: 'Company site', applyUrl: 'https://example.org/job',
    };
    let saved = false;
    const data: Record<string, unknown> = {
      '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
      '/api/jobs/recommended': [job],
      '/api/profile': { academicStream: 'engineering', careerPreferences: {} },
      '/api/dashboard': {
        scores: { ats: 82, coding: 72, interview: 63, jobMatch: 89 }, placementReadiness: 76,
        recommendedJobs: [{ _id: 'abc', title: 'Frontend Engineer', company: 'Example', location: 'Pune', matchScore: { totalScore: 89 } }],
        skillGaps: ['SQL', 'Testing'], applicationStats: { total: 5, applied: 3, interviews: 1 },
        recentActivities: [], resume: { atsScore: 82, status: 'analyzed', topSkills: ['React', 'TypeScript'] },
      },
    };
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.hostname !== '127.0.0.1') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.pathname === '/api/jobs') {
        const next = url.searchParams.get('page') === '2';
        data[url.pathname] = { jobs: next ? [{ ...job, _id: 'j13', title: 'Software Developer' }] : [job], total: 13 };
      }
      if (url.pathname === '/api/jobs/j1/save') saved = route.request().method() === 'POST';
      if (url.pathname === '/api/jobs/saved') data[url.pathname] = saved ? [{ jobId: job }] : [];
      if (url.pathname === '/api/resume/report' && !data[url.pathname]) return route.fulfill({ status: 404, json: {} });
      if (url.pathname === '/api/resume/upload') data['/api/resume/report'] = { _id: 'r1', fileName: 'mock-resume.pdf' };
      if (url.pathname === '/api/resume/analyze') {
        data['/api/resume/report'] = {
          _id: 'r1', fileName: 'mock-resume.pdf',
          analysis: { atsScore: 82, summary: 'Strong project detail', extractedSkills: ['SQL'], missingKeywords: ['Testing'], suggestions: [] },
          previousAnalysis: { fileName: 'previous.pdf', atsScore: 70, missingKeywords: ['SQL', 'testing'] },
        };
      }
      return route.fulfill({ json: { success: true, data: data[url.pathname] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    await expect(page.getByText('Frontend Engineer')).toBeVisible();
    await expect(page.locator('main')).toHaveCSS('visibility', 'visible');
    expect(await page.locator('main').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'Use dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.getByText('Frontend Engineer')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: 'node_modules/.tmp/night-' + width + '.png', fullPage: true });
    await page.getByRole('button', { name: 'Use light theme' }).click();
    await expect(page.getByText('76%', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/dashboard-' + width + '.png', fullPage: true });
    if (width < 1024) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('button', { name: 'Resume & profile' }).click();
    await page.getByRole('link', { name: 'Resume Analyzer' }).click();
    await expect(page.getByRole('heading', { name: 'Upload Your Resume' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.screenshot({ path: 'node_modules/.tmp/resume-' + width + '.png' });
    const upload = page.locator('input[type=file]');
    await upload.setInputFiles({ name: 'test.txt', mimeType: 'text/plain', buffer: Buffer.from('invalid') });
    await expect(page.getByText('Choose a PDF or DOCX file.')).toBeVisible();
    await upload.setInputFiles({ name: 'mock-resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('mock') });
    await page.getByRole('button', { name: 'Analyze resume with AI' }).click();
    await expect(page.getByText('+12 points')).toBeVisible();
    await expect(page.getByText('No longer flagged as missing · SQL')).toBeVisible();
    await expect(page.getByText('82%', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/analysis-' + width + '.png', fullPage: true });

    await page.getByRole('searchbox').fill('Developer');
    await page.getByRole('searchbox').press('Enter');
    await expect(page.getByRole('textbox', { name: 'Job title or company' })).toHaveValue('Developer');
    await page.getByLabel('Location').selectOption('Pune');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page).toHaveURL(/location=Pune/);
    await expect(page.getByRole('link', { name: 'Web Developer' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: 'node_modules/.tmp/jobs-' + width + '.png', fullPage: true });
    await page.getByLabel('Save Web Developer', { exact: true }).click();
    await page.getByRole('button', { name: 'Saved (1)' }).click();
    await page.getByLabel('Unsave Web Developer').click();
    await expect(page.getByText('No saved jobs')).toBeVisible();
    await page.getByRole('button', { name: 'All jobs' }).click();
    await page.getByLabel('Next page').click();
    await expect(page.getByRole('link', { name: 'Software Developer' })).toBeVisible();
    await expect(page.getByLabel('Location')).toHaveValue('Pune');
    if (width < 1024) await page.getByRole('button', { name: 'Open navigation' }).click();
    await page.getByRole('link', { name: 'Saved jobs' }).click();
    await expect(page.getByText('No saved jobs')).toBeVisible();
    if (width < 1024) await page.getByRole('button', { name: 'Open navigation' }).click();
    await expect(page.getByRole('link', { name: 'Saved jobs' })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: 'Preparation' }).click();
    await expect(page.getByRole('link', { name: 'Assessments' })).toBeVisible();
    if (width >= 1024) {
      await page.getByRole('button', { name: 'Collapse sidebar' }).click();
      await expect(page.getByRole('link', { name: 'Resume Analyzer' })).toBeVisible();
      await page.getByRole('button', { name: 'Expand sidebar' }).click();
    } else {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}
