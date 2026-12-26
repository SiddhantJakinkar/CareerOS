import { expect, it } from 'vitest';
import { progressHistory, recentHistory, scoreTrend } from '@/lib/reports';

const entries = progressHistory({
  codingHistory: [
    { _id: 'two', date: '2026-12-20T16:00:00', title: 'Second', score: 75 },
    { _id: 'one', date: '2026-12-20T09:00:00', title: 'First', score: 0 },
  ],
  interviewHistory: [{ _id: 'i', date: '2026-12-19T23:59:00', title: 'HR', score: 90 }],
  reports: [
    { _id: 'a', type: 'coding', title: 'Duplicate', score: 75, createdAt: '2026-12-20T16:00:01', data: { result: { _id: 'two' } } },
    { _id: 'b', type: 'ats', title: 'Resume', createdAt: '2026-12-26T12:00:00', data: { suggestions: ['More detail', 23] } },
    { _id: 'c', type: 'interview', title: 'HR Interview Report', score: 90, createdAt: '2026-12-19T23:59:01', data: { interviewId: 'i' } },
  ],
});

it('merges linked reports, keeps unscored feedback and separates chronological trends', () => {
  expect(entries.map(e => e.title)).toEqual(['Resume', 'Second', 'First', 'HR Interview Report']);
  expect(entries[0].suggestions).toEqual(['More detail']);
  expect(scoreTrend(entries, 'ats')).toEqual([]);
  expect(scoreTrend(entries, 'coding').map(e => e.score)).toEqual([0, 75]);
});

it('counts today as day one and uses midnight in the student’s local time', () => {
  const now = new Date('2026-12-26T17:01:00');
  expect(recentHistory(entries, 7, now).map(e => e.title)).toEqual(['Resume', 'Second', 'First']);
  expect(recentHistory(entries, 0, now)).toEqual(entries);
});

it('links a video review to one attempt and preserves earlier unlinked recordings', () => {
  const date = '2026-12-26T12:00:00';
  const rows = progressHistory({
    codingHistory: [],
    interviewHistory: [{ _id: 'video', title: 'Video', score: 72, date }],
    reports: [
      { _id: 'r1', type: 'video_interview', title: 'Demo', createdAt: date, data: { interviewId: 'video' } },
      { _id: 'r2', type: 'video_interview', title: 'Old', createdAt: '2026-12-25T12:00:00' },
    ],
  });
  expect(rows.map(row => row.title)).toEqual(['Demo', 'Old']);
  expect(rows[0]).toMatchObject({ sessionId: 'video', type: 'interview', score: 72 });
});

it('shows both general and section-specific LinkedIn suggestions in saved reports', () => {
  const [record] = progressHistory({
    codingHistory: [], interviewHistory: [],
    reports: [{ _id: 'li', title: 'LinkedIn', type: 'linkedin', createdAt: '2026-12-26T12:00:00',
      data: { overallSuggestions: ['Add outcomes'], projects: { suggestions: ['Include links'] } } }],
  });
  expect(record.suggestions).toEqual(['Add outcomes', 'Projects — Include links']);
});
