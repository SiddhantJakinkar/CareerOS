import { test, expect } from '@playwright/test';

for (const width of [390, 1440]) {
  test('tracker preserves notes and records a stage change at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const user = { id: 'u1', name: 'Test Student', email: 'test@example.org', onboardingCompleted: true, role: 'user' };
    const job = { _id: 'j1', title: 'Frontend Engineer', company: 'Example', location: 'Pune' };
    const date = '2026-12-10T08:00:00Z';
    const record = {
      _id: 'a1', jobId: job, status: 'applied', notes: '', appliedAt: date, updatedAt: date,
      timeline: [{ status: 'applied', date }],
    };
    const edits: unknown[] = [];
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/applications/a1' && route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON();
        edits.push(body);
        if (body.status) record.timeline.push({ status: body.status, date });
        Object.assign(record, body);
      }
      const data: Record<string, unknown> = {
        '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
        '/api/profile': { academicStream: 'engineering', careerPreferences: {} },
        '/api/dashboard': {
          scores: { ats: 0, coding: 0, interview: 0, jobMatch: 0 }, placementReadiness: 0,
          resume: { status: 'not_uploaded', atsScore: 0, topSkills: [] }, applicationStats: { total: 1, applied: 1 },
        },
        '/api/applications': [
          record,
          { ...record, _id: 'a2', jobId: { ...job, _id: 'j2', title: 'Design Intern' }, appliedAt: undefined, status: 'saved' },
        ],
        '/api/applications/a1': record,
      };
      return route.fulfill({ json: { success: true, data: data[path] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('link', { name: 'Upload your resume' })).toBeVisible();
    await page.getByRole('link', { name: 'Open tracker' }).click();
    const notes = page.getByRole('textbox', { name: 'Application notes for Frontend Engineer' });
    const details = page.getByRole('button', { name: 'Notes and history for Frontend Engineer' });
    await details.click();
    await notes.fill('Share portfolio before Friday');
    await page.getByRole('button', { name: 'Save notes' }).click();
    await expect(page.getByRole('button', { name: 'Save notes' })).toBeDisabled();
    await expect.poll(() => edits).toEqual([{ notes: 'Share portfolio before Friday' }]);
    const status = page.getByLabel('Stage for Frontend Engineer');
    await status.selectOption('technical_round');
    await expect(status).toHaveValue('technical_round');
    await expect(page.getByRole('list', { name: 'Status history' }).getByText('Technical round')).toBeVisible();
    await expect(notes).toHaveValue('Share portfolio before Friday');
    expect(edits).toEqual([{ notes: 'Share portfolio before Friday' }, { status: 'technical_round' }]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: 'node_modules/.tmp/tracker-' + width + '.png', fullPage: true });
  });
}
