import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Clock3, Sparkles } from 'lucide-react';
import { dashboardApi } from '@/services/endpoints';
import { useAuthStore } from '@/store';
import { ToolArt } from '@/components/ToolArt';
import { Card, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeleton';
import { RefreshNotice } from '@/components/ui/RefreshNotice';
import { ErrorState } from '@/components/ui/empty-state';
import { CircularProgress } from '@/components/ui/motion';
import { formatDate } from '@/lib/utils';
import { getAssessmentScoreLabel, getReadinessFactors, getStreamLabel } from '@/lib/academicStreams';
import { DailyPlan } from './DailyPlan';
import './dashboard.css';

function PanelLink({ to, children }: { to: string; children: string }) {
  return <Link to={to} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
    {children}<ArrowRight size={15} />
  </Link>;
}

export default function DashboardPage() {
  const user = useAuthStore(s => s.user);
  const stream = useAuthStore(s => s.profile?.academicStream);
  const { data, isLoading, error, refetch, isPaused, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['dashboard'],
    staleTime: 0,
    queryFn: async () => (await dashboardApi.get()).data.data,
  });

  if (isLoading) return <PageSkeleton />;
  if (!data && isPaused) return <p role="status" className="py-16 text-center">Waiting for a connection. This page will load when you’re back online.</p>;
  if (!data) return <ErrorState onRetry={() => refetch()} />;

  const resumeStatus = data.resume?.status ?? 'not_uploaded';
  const hasResumeScore = resumeStatus === 'analyzed';
  const hasAssessment = !!data.codingProgress?.length || data.scores.coding > 0;
  const hasInterview = data.interviewProgress?.some(item => item.status === 'completed') || data.scores.interview > 0;
  const hasMatches = !!data.recommendedJobs?.length;
  const stats = [
    { label: 'ATS Score', value: hasResumeScore ? data.resume.atsScore : null, art: 0, color: '#4080ff', href: '/resume-analyzer',
      empty: resumeStatus === 'pending' ? 'Awaiting analysis' : 'Upload resume' },
    { label: getAssessmentScoreLabel(stream), value: hasAssessment ? data.scores.coding : null, art: 3, color: '#1db989', href: '/coding' },
    { label: 'Interview Score', value: hasInterview ? data.scores.interview : null, art: 1, color: '#a078f0', href: '/ai-interview' },
    { label: 'Best job match', value: hasMatches ? data.scores.jobMatch : null, art: 2, color: '#f79e40', href: '/jobs?view=recommended', empty: 'No matches yet' },
  ];
  const next = resumeStatus === 'not_uploaded'
    ? { title: 'Upload your resume', text: 'Start with a resume check to see what to improve.', href: '/resume-analyzer' }
    : resumeStatus === 'pending'
      ? { title: 'Analyze resume', text: 'See how your resume reads and find missing keywords.', href: '/resume-analyzer' }
      : !hasInterview || (hasAssessment && data.scores.interview <= data.scores.coding)
        ? { title: 'Practice interview', text: 'Get ready for the next round with a mock interview.', href: '/ai-interview' }
        : { title: 'Start assessment', text: 'Try a practice assessment to sharpen your skills.', href: '/coding' };

  return (
    <div className="student-home space-y-5">
      {(error || isPaused) && <RefreshNotice updatedAt={dataUpdatedAt} onRetry={() => refetch()} paused={isPaused} fetching={isFetching} />}
      <section className="student-welcome">
        <div className="relative max-w-[68%]">
          <p className="mb-2.5 text-xs font-bold tracking-widest text-primary uppercase">
            Dashboard {stream && stream !== 'other' && ' / ' + getStreamLabel(stream)}
          </p>
          <h1 className="text-4xl font-bold">Welcome back, {user?.name?.trim().split(' ')[0]}</h1>
          <p className="text-text-secondary">{next.text}</p>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2.5">
          <Button asChild className="rounded-full"><Link to={next.href}>{next.title} <ArrowRight size={17} /></Link></Button>
          <Button variant="secondary" asChild className="rounded-full">
            <Link to="/career-chat"><Sparkles size={17} className="text-primary" /> Ask Career Copilot</Link>
          </Button>
        </div>
      </section>

      <section className="score-grid" aria-label="Placement progress">
        <Card className="readiness">
          <CircularProgress label="Placement readiness" value={data.placementReadiness ?? 0} size={95} strokeWidth={8} className="shrink-0" />
          <div>
            <CardTitle>Placement readiness</CardTitle>
            <p className="mt-1 text-[13px] leading-relaxed text-text-muted">Based on {getReadinessFactors(stream)}.</p>
          </div>
        </Card>
        {stats.map(({ label, href, value, art, color, empty }) => (
          <Link key={href} to={href} className="glass-card score-tile">
            <span className="flex items-start justify-between"><ToolArt index={art} /><ArrowUpRight size={16} className="text-text-muted" /></span>
            <span className="mt-3 text-sm font-medium text-text-muted">{label}</span>
            {value == null ? (
              <span className="mt-auto pt-2 text-sm font-semibold text-primary">{empty ?? 'Not attempted'}</span>
            ) : <strong className="text-[1.65rem] tracking-tight">{value}%</strong>}
            <span className="mt-2 h-1.5 rounded-full bg-surface-hover">
              <span className="block h-full max-w-full rounded-full" style={{ width: (value ?? 0) + '%', background: color }} />
            </span>
          </Link>
        ))}
      </section>

      <div className="dashboard-panels">
        <div className="min-w-0 space-y-5">
          {user && <DailyPlan data={data} userId={user.id} />}
          <Card>
            <div className="panel-top"><CardTitle>Recommended jobs</CardTitle><PanelLink to="/jobs">View all jobs</PanelLink></div>
            {!data.recommendedJobs?.length && (
              <div className="space-y-3">
                <p className="text-sm text-text-muted">Add your skills and target role to get personalized matches.</p>
                <PanelLink to="/profile">Update profile</PanelLink>
              </div>
            )}
            {data.recommendedJobs?.slice(0, 4).map(job =>
              <Link key={job._id} className="job-teaser" to={'/jobs/' + job._id}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg font-bold text-primary">{job.company?.[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{job.title}</span>
                  <span className="text-sm text-text-muted">{job.company} · {job.location}</span>
                </span>
                {job.matchScore && <Badge variant="success">{job.matchScore.totalScore}% match</Badge>}
              </Link>
            )}
          </Card>
          <Card>
            <div className="panel-top"><CardTitle>Recent activity</CardTitle><PanelLink to="/reports">View reports</PanelLink></div>
            {!data.recentActivities?.length && <p className="text-sm text-text-muted">Your latest applications and practice sessions will appear here.</p>}
            {data.recentActivities?.slice(0, 5).map((activity, i) =>
              <div key={i} className="flex items-center gap-3 border-b border-border py-3 text-sm last:border-0">
                <Clock3 size={16} className="shrink-0 text-text-muted" />
                <span>{activity.action} {activity.entity}</span>
                <span className="ml-auto shrink-0 text-xs text-text-muted">{formatDate(activity.createdAt)}</span>
              </div>
            )}
          </Card>
        </div>
        <div className="min-w-0 space-y-5">
          <Card>
            <div className="panel-top"><CardTitle>Applications</CardTitle><PanelLink to="/applications">Open tracker</PanelLink></div>
            <dl className="grid grid-cols-3 gap-2">
              {['Total', 'Applied', 'Interviews'].map((label, i) => (
                <div key={label} className="flex flex-col-reverse gap-1 rounded-xl bg-background px-1 py-3 text-center">
                  <dt className="text-xs font-medium text-text-muted sm:text-sm">{label}</dt>
                  <dd className="text-2xl font-bold">{[data.applicationStats.total, data.applicationStats.applied, data.applicationStats.interviews][i] ?? 0}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card>
            <div className="panel-top"><CardTitle>Skills to develop</CardTitle><PanelLink to="/skill-gap">Analyze skills</PanelLink></div>
            <div className="flex flex-wrap gap-2">
              {data.skillGaps?.length ? data.skillGaps.map(skill => <Badge key={skill} variant="warning">{skill}</Badge>)
                : <p className="text-sm text-text-muted">Compare your skills with the requirements for your target role.</p>}
            </div>
            {hasResumeScore && (
              <div className="mt-5 border-t border-border pt-4">
                <div className="panel-top"><CardTitle>Resume</CardTitle><PanelLink to="/resume-analyzer">View analysis</PanelLink></div>
                <div className="flex flex-wrap gap-2">
                  <Badge>{data.resume.atsScore}% ATS</Badge>
                  {data.resume.topSkills?.map(skill => <Badge variant="secondary" key={skill}>{skill}</Badge>)}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
