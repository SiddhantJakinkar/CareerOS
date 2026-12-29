import { expect, test } from '@playwright/test';

for (const width of [320, 390, 1440]) {
  test('student can review scores and find past feedback at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const user = { id: 's1', name: 'Aarav Sharma', email: 'student@example.org', role: 'user', onboardingCompleted: true };
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const date = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
    const scores = { ats: 84, coding: 81, interview: 73, jobMatch: 78 };
    const responses: Record<string, unknown> = {
      '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
      '/api/profile': { academicStream: 'engineering' },
      '/api/dashboard': { placementReadiness: 79, scores, applicationStats: {} },
      '/api/dashboard/analytics': {
        placementReadiness: 79, scores,
        codingHistory: [81, 65, 72, 56, 58, 34].map((score, i) => ({
          _id: String(i), date: date(i * 4), title: 'Data structures practice ' + (6 - i), score, category: 'Algorithms',
          weakAreas: i ? [] : ['Recursion'], suggestions: i ? [] : ['Trace the base case of a recursive function.'],
        })),
        interviewHistory: [{ _id: 'hr', title: 'HR interview', score: 73, date: date(2), feedback: 'Use a specific example.' }],
        reports: [
          { _id: 'ats', title: 'Resume analysis', type: 'ats', score: 84, createdAt: date(10), data: { missingKeywords: ['TypeScript'] } },
          { _id: 'link', title: 'Generated assessment', type: 'coding', score: 81, createdAt: date(0), data: { result: { _id: '0' } } },
        ],
      },
    };
    await page.route('**/api/**', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/dashboard' && url.searchParams.get('view') !== 'summary') errors.push('wrong dashboard request');
      if (url.pathname === '/api/dashboard/analytics' && url.searchParams.get('view') !== 'progress') errors.push('wrong analytics request');
      return route.fulfill({ json: { success: true, data: responses[url.pathname] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    await page.getByRole('link', { name: 'View reports' }).click();
    await expect(page.getByText('+16 points vs previous')).toBeVisible();
    await expect(page.locator('summary')).toHaveCount(8);
    const chart = page.getByRole('slider', { name: 'Assessments score history' });
    await expect(page.locator('svg[viewBox="0 0 100 100"] polyline')).toBeVisible();
    const axis = page.getByText('100', { exact: true });
    await expect(axis).toBeVisible();
    expect(await axis.evaluate(el => el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1)).toBe(true);
    await chart.press('Home');
    await expect(chart).toHaveAttribute('aria-valuetext', /practice 1, 34%/);
    await chart.press('End');
    await expect(chart).toHaveAttribute('aria-valuetext', /practice 6, 81%/);
    await chart.blur();
    const readiness = page.getByRole('meter', { name: 'Placement readiness' });
    await expect(readiness).toHaveAttribute('aria-valuenow', '79');
    await expect(readiness).toHaveText('79%');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.mouse.move(5, 5);
    const tabs = page.getByRole('group', { name: 'Score type' }).getByRole('button');
    expect(await tabs.evaluateAll(buttons => buttons.every(el => el.scrollWidth <= el.clientWidth && el.clientHeight < 45))).toBe(true);
    await page.screenshot({ path: 'node_modules/.tmp/reports-' + width + '.png', fullPage: true });
    await page.getByRole('button', { name: 'Use dark theme' }).click();
    await page.getByLabel('Report period').selectOption('7');
    await expect(page.locator('summary')).toHaveCount(3);
    await expect(page.getByText('79%', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Resume ATS', exact: true }).click();
    await expect(page.getByText('No resume scores in this period.')).toBeVisible();
    await page.getByRole('button', { name: 'Interviews', exact: true }).click();
    await expect(page.getByText(/Two scores in this period/)).toBeVisible();
    await page.getByLabel('Report type').selectOption('interview');
    await page.locator('summary').click();
    await expect(page.getByText('Use a specific example.')).toBeVisible();
    await page.getByLabel('Search reports').fill('recursion');
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByLabel('Search reports').fill('base case');
    await page.locator('summary').click();
    await expect(page.getByText('Trace the base case of a recursive function.')).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/feedback-' + width + '.png', fullPage: true });
    expect(errors).toEqual([]);
  });
}
