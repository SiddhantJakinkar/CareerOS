import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test('daily plan, roadmap and skill review at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 930 });
    const user = { id: 'student', name: 'Anita Rao', email: 'student@example.org', role: 'user', onboardingCompleted: true };
    const role = 'Data Analyst';
    const plan = {
      _id: 'road', targetRole: role, progress: 0, skillGaps: ['SQL', 'Data visualization'],
      weeks: [
        { week: 1, title: 'Query a database', topics: ['SQL joins', 'Grouping'], projects: ['Build a sales report'], resources: ['https://example.org/sql'], completed: false },
        { week: 2, title: 'Communicate insights', topics: ['Charts'], projects: [], resources: [], completed: false },
      ],
    };
    const reports: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/**', route => {
      const url = new URL(route.request().url());
      const responses: Record<string, unknown> = {
        '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
        '/api/profile': { careerPreferences: { targetRole: role }, skills: { languages: ['Python'] } },
        '/api/dashboard': { scores: { coding: 80, interview: 65, ats: 81, jobMatch: 0 }, placementReadiness: 66,
          resume: { status: 'analyzed', atsScore: 81 }, skillGaps: ['SQL'], applicationStats: { interviews: 0 } },
        '/api/skills/roadmap': [{ ...plan, _id: 'other', targetRole: 'Designer' }, plan],
        '/api/skills/gap': { currentSkills: ['Python'], requiredSkills: ['SQL', 'Python'], missingSkills: ['SQL'], matchPercentage: 50, recommendations: ['Write a query with two joins'] },
      };
      if (url.pathname === '/api/skills/gap') reports.push(url.searchParams.get('targetRole') ?? '');
      if (url.pathname === '/api/skills/roadmap/road') {
        const body = route.request().postDataJSON();
        plan.weeks[body.weekIndex].completed = body.completed;
        plan.progress = 50 * plan.weeks.filter(week => week.completed).length;
        responses[url.pathname] = plan;
      }
      if (route.request().method() === 'POST' && url.pathname === '/api/skills/roadmap') errors.push('Regenerated an existing plan');
      return route.fulfill({ json: { success: true, data: responses[url.pathname] ?? { count: 0 } } });
    });
    await page.goto('/login');
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('Mock-pass-123');
    await page.locator('button[type=submit]').click();
    const task = page.getByRole('checkbox', { name: 'Practice a mock interview' });
    await task.check();
    await page.reload();
    await expect(task).toBeChecked();
    await page.getByRole('link', { name: /Open task · Study SQL joins/ }).click();
    await expect(page.getByLabel('Saved roadmap')).toHaveValue('road');
    await expect(page.getByText('Build a sales report')).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/roadmap-' + width + '.png', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'Mark week complete' }).click();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    await page.getByRole('link', { name: 'Analyze skills' }).click();
    await expect(page.getByLabel('Target role')).toHaveValue(role);
    await page.getByRole('button', { name: 'Analyze skills' }).click();
    await expect(page.getByText('Write a query with two joins')).toBeVisible();
    await expect(page.getByText('50%', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'node_modules/.tmp/gap-' + width + '.png', fullPage: true });
    await page.getByRole('link', { name: 'Learning roadmap', exact: true }).click();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    await page.getByRole('button', { name: 'New plan' }).click();
    await page.getByLabel('Target role').fill('data analyst');
    await page.getByRole('button', { name: 'Open existing plan' }).click();
    await page.goto('/dashboard');
    await expect(page.getByRole('checkbox', { name: 'Study Charts' })).toBeVisible();
    expect(reports).toEqual([role]);
    expect(errors).toEqual([]);
  });
}
