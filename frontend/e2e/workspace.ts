import { expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export async function audit(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const issues = violations.flatMap(rule => rule.nodes.slice(0, 4).map(n =>
    rule.id + ' ' + n.target.join(' ') + ' ' + n.failureSummary?.slice(0, 150)));
  expect.soft(issues, new URL(page.url()).pathname).toEqual([]);
}

export async function layout(page: Page, name?: string) {
  await page.evaluate(() => document.fonts.ready);
  const width = page.viewportSize()!.width;
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), page.url()).toBe(width);
  if (name) await page.screenshot({ path: 'node_modules/.tmp/' + name + '-' + width + '.png', fullPage: true, animations: 'disabled' });
}

export async function workspace(page: Page, width: number, role = 'user',
  handler?: (path: string, route: Route) => Promise<boolean>) {
  const user = { id: '1', name: 'Anita Rao', email: 'student@example.org', role, onboardingCompleted: true };
  const profile = { academicStream: 'engineering', location: 'Pune', careerPreferences: { targetRole: 'Frontend engineer' },
    education: { collegeName: 'Example College', degree: 'B.Tech', branch: 'Computer Science' },
    skills: { languages: ['TypeScript'], frameworks: ['React'], tools: ['Git'], databases: [], certifications: [] } };
  const scores = { ats: 75, coding: 80, interview: 65, jobMatch: 82 };
  const job = { _id: '1', title: 'Frontend engineer', company: 'Studio', location: 'Bengaluru', workMode: 'hybrid',
    description: 'Build user interfaces.', skills: ['React', 'Testing'], jobType: 'full-time', matchScore: { totalScore: 82 } };
  const assessment = { _id: 'sample', title: 'Web fundamentals', description: 'Practice common web interview questions.',
    category: 'personalized', isPersonalized: true, duration: 15, totalPoints: 10, questionCount: 2 };
  const fixtures: Record<string, unknown> = {
    '/api/auth/login': { user, accessToken: 'mock', csrfToken: 'mock' },
    '/api/profile': profile, '/api/skills/roadmap': [], '/api/resume': [], '/api/resume/report': null,
    '/api/resume/draft': { revision: 0, versions: [] }, '/api/applications': [], '/api/interview': [],
    '/api/interview/domains': { recommended: 'hr', domains: [{ id: 'hr', label: 'HR', description: 'Communication' }] },
    '/api/jobs': { jobs: [job], total: 1 }, '/api/jobs/saved': [], '/api/jobs/1': { job },
    '/api/chat': [], '/api/notifications': [], '/api/tests': {
      tests: [assessment],
      meta: { ...profile.education, academicStream: 'engineering', streamLabel: 'Engineering', targetRole: 'Frontend engineer',
        focusAreas: ['Programming', 'Accessibility'], assessmentScore: 80, recentWeakAreas: ['Forms'], recommendedTestId: 'sample',
        categories: [{ id: 'personalized', label: 'Personalized', count: 1 }] },
    },
    '/api/tests/sample': { ...assessment, questions: [
      { id: 'a', question: 'Which language describes page structure?', topic: 'Basics',
        difficulty: 'Easy', points: 5, options: ['HTML', 'CSS'] },
      { id: 'b', question: 'Why do labels matter?', topic: 'Accessibility', difficulty: 'Medium', points: 5, options: [] },
    ] },
    '/api/interview/invites/public/demo': { companyName: 'Studio', jobTitle: 'Frontend engineer', domain: 'hr', domainLabel: 'HR', maxQuestions: 3 },
    '/api/dashboard': { placementReadiness: 77, scores, recommendedJobs: [job], applicationStats: {}, skillGaps: ['Testing'], recentActivities: [] },
    '/api/dashboard/analytics': { placementReadiness: 77, scores, reports: [], interviewHistory: [], codingHistory: [] },
  };
  await page.setViewportSize({ width, height: 912 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (await handler?.(url.pathname, route)) return;
    const data = url.pathname in fixtures ? fixtures[url.pathname] : { count: 0 };
    return route.fulfill({ json: { success: true, data } });
  });
  await page.goto('/login');
  await page.locator('input[type=email]').fill(user.email);
  await page.locator('input[type=password]').fill('sample-pass');
  await page.locator('button[type=submit]').click();
  await page.waitForURL('**/dashboard');
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
}
