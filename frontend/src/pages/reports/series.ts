export const series = {
  coding: { title: 'Assessments', action: 'Take an assessment', href: '/coding', color: 'var(--color-primary)' },
  interview: { title: 'Interviews', action: 'Practice an interview', href: '/ai-interview', color: 'var(--color-secondary)' },
  ats: { title: 'Resume ATS', action: 'Analyze resume', href: '/resume-analyzer', color: 'var(--color-success)' },
};
export type Series = keyof typeof series;
export const seriesKeys = Object.keys(series) as Series[];
