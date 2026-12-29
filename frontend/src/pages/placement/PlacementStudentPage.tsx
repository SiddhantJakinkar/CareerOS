import { useParams, Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Briefcase, GraduationCap, Mail } from 'lucide-react';
import { placementApi } from '@/services/endpoints';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/empty-state';
import { CircularProgress } from '@/components/ui/motion';
import { Progress } from '@/components/ui/progress';
import { formatDate } from '@/lib/utils';
import { getAssessmentScoreLabel, getStreamLabel } from '@/lib/academicStreams';
import type { Application, Profile, Interview, User, Resume } from '@/types';

interface StudentDetail {
  user: User; profile: Profile; applications: Application[]; interviews: Interview[]; resume?: Resume;
  codingResults: { _id: string; score: number; percentage: number; completedAt: string; testId?: { title?: string; category?: string } }[];
}

function Activity({ title, entries, empty }: { title: string; entries: { id: string; name: string; note: string; value: string }[]; empty: string }) {
  return <Card>
    <h2 className="text-lg font-bold">{title}</h2>
    {entries.length ? <ul className="mt-3 divide-y divide-border">
      {entries.map(row => <li key={row.id} className="flex items-center justify-between gap-3 py-3 text-sm">
        <span><strong>{row.name}</strong><span className="mt-1 block text-xs text-text-muted">{row.note}</span></span>
        <span className="shrink-0 font-bold text-primary tabular-nums">{row.value}</span>
      </li>)}
    </ul> : <p className="mt-4 text-sm text-text-muted">{empty}</p>}
  </Card>;
}

function Detail({ user, profile, applications, interviews, codingResults, resume }: StudentDetail) {
  const { education, careerPreferences } = profile;
  const scores = [
    { name: 'Resume ATS', value: resume?.analysis?.atsScore ?? profile.atsScore },
    { name: getAssessmentScoreLabel(profile.academicStream), value: profile.codingScore },
    { name: 'Interview', value: profile.interviewScore },
    { name: 'Job match', value: profile.jobMatchScore },
  ];
  return <>
    <Card className="flex flex-wrap items-center justify-between gap-5">
      <div className="min-w-0">
        <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><GraduationCap size={18} className="shrink-0" />{education?.collegeName || getStreamLabel(profile.academicStream)}</p>
        <h1 className="text-3xl font-bold">{user.name}</h1>
        <p className="text-sm text-text-secondary">{[careerPreferences?.targetRole, education?.degree, education?.branch, getStreamLabel(profile.academicStream)].filter(Boolean).join(' · ')}</p>
        <a className="mt-3 inline-flex max-w-full items-center gap-2 text-sm font-medium text-primary hover:underline" href={'mailto:' + user.email}>
          <Mail size={16} className="shrink-0" />{user.email}
        </a>
      </div>
      <div className="flex items-center gap-4">
        <CircularProgress label="Placement readiness" value={profile.placementReadinessScore} size={88} className="shrink-0" />
        <div><h2 className="font-bold">Placement readiness</h2>
          <p className="mt-1 text-sm text-text-muted">{profile.placementReadinessScore < 50 ? 'Needs support' : 'At or above 50%'}</p>
        </div>
      </div>
    </Card>
    <Card>
      <h2 className="mb-5 text-lg font-bold">Current scores</h2>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {scores.map(({ name, value }) => <div key={name}>
          <div className="mb-2 flex items-center justify-between gap-2 text-sm"><span>{name}</span><strong>{value}%</strong></div>
          <Progress value={value} aria-label={name} />
        </div>)}
      </div>
    </Card>
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <Card>
        <h2 className="flex items-center gap-2 text-lg font-bold"><Briefcase size={18} className="text-primary" /> Applications ({applications.length})</h2>
        {applications.length ? <ul className="mt-3 divide-y divide-border">
          {applications.map(row => <li key={row._id} className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div><strong className="text-[15px]">{row.jobId?.title ?? 'Listing unavailable'}</strong>
              <p className="mt-1 text-xs text-text-muted">{[row.jobId?.company, formatDate(row.updatedAt)].filter(Boolean).join(' · ')}</p>
            </div>
            <Badge className="capitalize" variant={['selected', 'offer_received'].includes(row.status) ? 'success' : 'default'}>{row.status.replaceAll('_', ' ')}</Badge>
          </li>)}
        </ul> : <p className="mt-4 text-sm text-text-muted">No applications submitted yet.</p>}
      </Card>
      <div className="space-y-5">
        <Activity title="Recent interviews" empty="No interviews yet." entries={interviews.map(i => ({
          id: i._id, name: i.liveMeta?.jobTitle || i.domain.replaceAll('_', ' ').toUpperCase(),
          note: (i.type === 'mock' ? 'Text' : i.type === 'voice' ? 'Voice' : 'Video') + ' · ' + formatDate(i.completedAt ?? i.createdAt),
          value: i.status === 'completed' ? i.overallScore + '%' : i.status === 'in_progress' ? 'In progress' : 'Unfinished',
        }))} />
        <Activity title="Assessment results" empty="No assessments completed." entries={codingResults.map(r => ({
          id: r._id, name: r.testId?.title || 'Assessment', note: [r.testId?.category, formatDate(r.completedAt)].filter(Boolean).join(' · '),
          value: r.percentage == null ? String(r.score) + ' pts' : r.percentage + '%',
        }))} />
      </div>
    </div>
  </>;
}

export default function PlacementStudentPage() {
  const { userId } = useParams();
  const { search } = useLocation();
  const detail = useQuery({
    queryKey: ['placement-student', userId], enabled: !!userId, staleTime: 0,
    queryFn: async (): Promise<StudentDetail> => (await placementApi.getStudent(userId!)).data.data,
  });
  return <div className="space-y-5">
    <Link className="inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline" to={{ pathname: '/placement-cell', search }}>
      <ArrowLeft size={16} /> Back to Placement Cell
    </Link>
    {detail.isLoading ? <PageSkeleton /> : !detail.data ? <ErrorState message="Couldn’t open this student record." onRetry={() => detail.refetch()} />
      : <Detail {...detail.data} />}
  </div>;
}
