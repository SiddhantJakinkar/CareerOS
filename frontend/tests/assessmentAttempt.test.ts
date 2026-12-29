import { afterEach, expect, it } from 'vitest';
import { clearAttempt, readAttempt, saveAttempt, submissionFor, type AssessmentAttempt } from '@/lib/assessmentAttempt';
import { useAuthStore } from '@/store';

const draft: AssessmentAttempt = {
  attemptId: 'first', startedAt: 1000, deadline: 91000, currentQ: 2,
  answers: { question: 'A' },
};

afterEach(() => sessionStorage.clear());

it('isolates answers by account and assessment, and removes them on sign-out', () => {
  sessionStorage.setItem('unrelated', 'keep');
  expect(saveAttempt('student', 'test', draft)).toBe(true);
  expect(readAttempt('student', 'test')).toEqual(draft);
  expect(readAttempt('other', 'test')).toBeUndefined();
  expect(readAttempt('student', 'other')).toBeUndefined();
  useAuthStore.getState().logout();
  expect(readAttempt('student', 'test')).toBeUndefined();
  expect(sessionStorage.getItem('unrelated')).toBe('keep');
});

it('keeps a newer attempt if an older request completes late', () => {
  saveAttempt('student', 'test', { ...draft, attemptId: 'second' });
  clearAttempt('student', 'test', 'first');
  expect(readAttempt('student', 'test')?.attemptId).toBe('second');
  clearAttempt('student', 'test', 'second');
  expect(readAttempt('student', 'test')).toBeUndefined();
});

it('caps elapsed time at expiry and keeps the original time on retry', () => {
  expect(submissionFor('test', draft, 600000).timeTaken).toBe(90);
  const first = submissionFor('test', draft, 42000);
  expect(first.timeTaken).toBe(41);
  expect(submissionFor('test', { ...draft, submittedAt: 42000 }, 600000)).toEqual(first);
});
