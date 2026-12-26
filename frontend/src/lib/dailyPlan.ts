import type { DashboardData, Roadmap } from '@/types';

export interface PlanTask {
  key: string;
  title: string;
  href: string;
  minutes: number;
}

export function currentRoadmap(plans: Roadmap[], role?: string) {
  const name = role?.trim().toLowerCase();
  return plans.find(plan => plan.targetRole.trim().toLowerCase() === name) ?? plans[0];
}

export function dailyTasks(data: DashboardData, role?: string, plan?: Roadmap): PlanTask[] {
  const status = data.resume?.status ?? 'not_uploaded';
  const upcoming = plan?.weeks.find(week => !week.completed);
  const gap = data.skillGaps?.[0];
  const match = data.recommendedJobs?.[0];
  const focus: PlanTask = status === 'not_uploaded'
    ? { key: 'draft', title: 'Draft your first resume', href: '/resume-builder', minutes: 15 }
    : status === 'pending'
      ? { key: 'analyze', title: 'Review your resume with the ATS analyzer', href: '/resume-analyzer', minutes: 5 }
      : upcoming && plan
        ? { key: 'week-' + plan._id + '-' + upcoming.week, title: 'Study ' + (upcoming.topics[0] || upcoming.title),
            href: '/roadmap?plan=' + encodeURIComponent(plan._id), minutes: 20 }
        : gap
          ? { key: 'study', title: 'Plan a practice project for ' + gap, href: '/roadmap', minutes: 15 }
          : { key: 'gap', title: 'Check skills for ' + (role || 'your target role'), href: '/skill-gap', minutes: 10 };

  const interview = !data.interviewProgress?.some(result => result.status === 'completed') && !data.scores.interview;
  const assessment = !data.codingProgress?.length && !data.scores.coding;
  const practice: PlanTask = interview || (!assessment && data.scores.interview <= data.scores.coding)
    ? { key: 'interview', title: 'Practice a mock interview', href: '/ai-interview', minutes: 15 }
    : { key: 'assessment', title: 'Complete a practice assessment', href: '/coding', minutes: 20 };
  const search: PlanTask = data.applicationStats.interviews > 0
    ? { key: 'tracker', title: 'Review notes for your interviews', href: '/applications', minutes: 5 }
    : match
      ? { key: 'job-' + match._id, title: 'Review your match at ' + match.company, href: '/jobs/' + match._id, minutes: 5 }
      : { key: 'search', title: 'Shortlist a role to apply for', href: '/jobs', minutes: 10 };
  return [focus, practice, search];
}
