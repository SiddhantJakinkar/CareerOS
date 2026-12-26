import { expect, it } from 'vitest';
import { currentRoadmap, dailyTasks } from '@/lib/dailyPlan';
import { seedResume } from '@/lib/resumeDraft';
import type { DashboardData, Profile, Roadmap, User } from '@/types';

const state = {
  resume: { status: 'not_uploaded' }, scores: { interview: 0, coding: 0 },
  applicationStats: { interviews: 0 }, skillGaps: [], recommendedJobs: [],
} as unknown as DashboardData;

it('uses personal profile fields without inventing qualifications', () => {
  const user = { name: 'Anita', email: 'student@example.org' } as User;
  const empty = seedResume(user);
  expect(empty.education).toEqual([]);
  expect(empty.experience).toEqual([]);
  expect(empty.skills).toBe('');
  const profile = {
    skills: { languages: ['TypeScript'], tools: ['Git', 'TypeScript'] },
    education: { degree: 'B.Tech', graduationYear: 2026, cgpa: 0 },
  } as Profile;
  const draft = seedResume(user, profile);
  expect(draft.skills).toBe('TypeScript, Git');
  expect(draft.education[0].highlights).toBe('');
  expect(draft.education[0].dates).toBe('2026');
});

it('selects appropriate next tasks for missing, pending and analyzed resumes', () => {
  expect(dailyTasks(state).map(task => task.href)).toEqual(['/resume-builder', '/ai-interview', '/jobs']);
  expect(dailyTasks({ ...state, resume: { ...state.resume, status: 'pending' } })[0].href).toBe('/resume-analyzer');
  const analyzed = {
    ...state, resume: { ...state.resume, status: 'analyzed' as const },
    scores: { ...state.scores, interview: 80 },
    applicationStats: { ...state.applicationStats, interviews: 1 },
  };
  expect(dailyTasks(analyzed).map(task => task.href)).toEqual(['/skill-gap', '/coding', '/applications']);
  expect(dailyTasks({ ...analyzed, skillGaps: ['Java'] })[0].title).toContain('Java');
});

it('prioritizes the chosen role and first uncompleted week', () => {
  const plans = [
    { _id: '1', targetRole: 'Accountant', weeks: [] },
    { _id: '2', targetRole: 'Analyst', weeks: [
      { week: 1, topics: ['SQL'], completed: true }, { week: 2, topics: ['Visualization'], completed: false },
    ] },
  ] as Roadmap[];
  const choice = currentRoadmap(plans, ' ANALYST ');
  const next = dailyTasks({ ...state, resume: { ...state.resume, status: 'analyzed' } }, 'Analyst', choice)[0];
  expect(next.title).toBe('Study Visualization');
  expect(next.href).toBe('/roadmap?plan=2');
});
