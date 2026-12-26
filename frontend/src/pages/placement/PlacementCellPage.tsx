import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Building2, ChevronRight, GraduationCap, Search, Users } from 'lucide-react';
import { placementApi } from '@/services/endpoints';
import { useAuthStore } from '@/store';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { PageHeading } from '@/components/ui/page-heading';
import { getErrorMessage } from '@/services/api';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ToolArt } from '@/components/ToolArt';
import { cn, formatDate } from '@/lib/utils';

interface Student {
  userId: string; name: string; email: string; readiness: number;
  branch?: string; college?: string; weakAreas?: string[];
}
interface Overview {
  totalStudents: number; activeStudents: number; atRiskCount: number; placementRate: number;
  averageReadiness: number; averageAts: number; averageCoding: number; averageInterview: number;
  applications: { total: number; interviews: number; selected: number; rejected: number };
  readinessDistribution: { range: string; count: number }[];
  branchBreakdown: { branch: string; count: number; avgReadiness: number }[];
  topPerformers: Student[]; atRiskStudents: Student[];
  recentPlacements: { studentName: string; company: string; role: string; date: string }[];
}

function Outcomes({ data }: { data: Overview }) {
  const { total, interviews, selected, rejected } = data.applications;
  const stages = [
    { label: 'Other active stages', count: Math.max(total - interviews - selected - rejected, 0), color: 'bg-primary' },
    { label: 'Interviewing', count: interviews, color: 'bg-secondary' },
    { label: 'Selected or offered', count: selected, color: 'bg-success' },
    { label: 'Rejected', count: rejected, color: 'bg-error' },
  ];
  const peak = Math.max(1, ...data.readinessDistribution.map(row => row.count));
  return <div className="grid gap-5 md:grid-cols-2">
    <Card className="flex flex-col">
      <h2 className="text-lg font-bold">Readiness distribution</h2>
      <p className="mt-1 text-sm text-text-muted">Students in each score range</p>
      <ol className="mt-5 grid flex-1 grid-cols-4 gap-1 text-center sm:gap-3">
        {data.readinessDistribution.map(({ range, count }, i) => <li key={range} className="flex flex-col">
          <div className="flex min-h-36 flex-1 flex-col justify-end gap-1 border-b border-border">
            <strong className="text-sm tabular-nums">{count}</strong>
            <span aria-hidden className={cn('mx-auto block w-2/3 max-w-16 rounded-t-lg', ['bg-primary/40', 'bg-primary/60', 'bg-primary/80', 'bg-primary'][i])}
              style={{ height: 76 * count / peak + '%' }} />
          </div>
          <span className="mt-3 text-xs font-semibold text-text-secondary sm:text-sm">{range}%</span>
        </li>)}
      </ol>
    </Card>
    <Card>
      <h2 className="text-lg font-bold">Applications</h2>
      <p className="mt-1 text-sm text-text-muted">{total} submitted across the cohort</p>
      {total ? <>
        <div className="my-6 flex h-4 overflow-hidden rounded-full" aria-hidden>
          {stages.map(stage => <span key={stage.label} className={stage.color} style={{ width: stage.count / total * 100 + '%' }} />)}
        </div>
        <dl className="space-y-4 text-sm">{stages.map(stage =>
          <div key={stage.label} className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-text-secondary"><span className={cn('size-2.5 shrink-0 rounded-full', stage.color)} />{stage.label}</dt>
            <dd className="flex gap-3 font-bold tabular-nums">{stage.count}<span className="w-11 text-right font-medium text-text-muted">{Math.round(stage.count / total * 100)}%</span></dd>
          </div>)}</dl>
      </> : <p className="py-12 text-sm text-text-muted">Stages will appear after the first submission.</p>}
    </Card>
  </div>;
}

function StudentList({ data }: { data: Overview }) {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const top = params.get('list') === 'top';
  const rows = (top ? data.topPerformers : data.atRiskStudents).filter(row =>
    [row.name, row.email, row.branch].some(field => field?.toLowerCase().includes(search.trim().toLowerCase())));
  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">Student review</h2>
      <div className="relative w-full sm:w-48"><Search className="absolute top-3 left-3 text-text-muted" size={16} />
        <input type="search" className="h-10 w-full rounded-xl border border-border bg-background pr-2 pl-9 text-sm" aria-label="Search this list"
          placeholder="Search this list" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
    </div>
    <div className="my-4 flex flex-wrap gap-2">{['Needs support', 'Top performers'].map((label, index) =>
      <Button className="rounded-full px-3" key={label} aria-pressed={top === !!index} size="sm"
        variant={top === !!index ? 'default' : 'secondary'} onClick={() => {
          const next = new URLSearchParams(params);
          if (index) next.set('list', 'top'); else next.delete('list');
          setParams(next, { replace: true }); setSearch('');
        }}>{label}</Button>)}</div>
    <p className="mb-3 text-xs text-text-muted">{top ? 'Up to 10 students with the highest readiness.' : 'Up to 10 students below 50% readiness, lowest first.'}</p>
    {rows.length === 0 ? <p role="status" className="py-8 text-center text-sm text-text-muted">
      {search ? 'No matching students in this list.' : top ? 'No students yet.' : 'No students are below 50% readiness.'}
    </p> : rows.map(student => <Link key={student.userId} to={{ pathname: '/placement-cell/students/' + student.userId, search: params.toString() }}
      className="flex items-center gap-3 border-t border-border py-4 hover:bg-surface-hover">
      <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary sm:grid">
        {student.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('')}
      </span>
      <div className="min-w-0 flex-1">
        <strong className="text-[15px]">{student.name}</strong>
        <p className="mt-1 text-[13px] leading-5 text-text-muted">{student.weakAreas?.join(' · ') ?? [student.branch, student.college].filter(Boolean).join(' · ')}</p>
      </div>
      <Badge variant={student.readiness < 50 ? 'warning' : 'success'}>{student.readiness}%</Badge>
      <ChevronRight className="shrink-0 text-text-muted" size={16} />
    </Link>)}
  </Card>;
}

function Cohort({ data }: { data: Overview }) {
  const stats = [
    ['Students', data.totalStudents, data.activeStudents + ' with scores', 5],
    ['Avg. readiness', data.averageReadiness + '%', 'Across all students', 3],
    ['Placement rate', data.placementRate + '%', 'Selected or offered', 2],
    ['Need support', data.atRiskCount, 'Readiness below 50%', 1],
  ] as const;
  return <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {stats.map(([label, value, hint, art]) => <Card key={label} className="p-3 sm:p-5">
        <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-text-secondary">{label}</p><ToolArt index={art} className="w-8" />
        </div>
        <strong className="my-1 block text-3xl tracking-tight tabular-nums">{value}</strong>
        <span className="block text-xs text-text-muted">{hint}</span>
      </Card>)}
    </div>
    <Outcomes data={data} />
    <div className="grid items-start gap-5 xl:grid-cols-[1.3fr_1fr]">
      <StudentList data={data} />
      <div className="space-y-5">
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">Average scores</h2>
          {[['Resume ATS', data.averageAts], ['Assessment', data.averageCoding], ['Interview', data.averageInterview]].map(([label, score]) =>
            <div key={label}><div className="mb-2 flex justify-between text-sm"><span>{label}</span><strong>{score}%</strong></div>
              <Progress aria-label={String(label)} value={Number(score)} /></div>)}
        </Card>
        <Card>
          <h2 className="text-lg font-bold">Readiness by branch</h2>
          <ul className="mt-3 max-h-80 divide-y divide-border overflow-auto">
            {[...data.branchBreakdown].sort((a, b) => b.avgReadiness - a.avgReadiness).map(row =>
              <li key={row.branch} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>{row.branch}<span className="block text-xs text-text-muted">{row.count} {row.count === 1 ? 'student' : 'students'}</span></span>
                <strong>{row.avgReadiness}%</strong>
              </li>)}
          </ul>
        </Card>
      </div>
    </div>
    <Card>
      <h2 className="mb-4 text-lg font-bold">Recent placements</h2>
      {data.recentPlacements.length ? <ul className="divide-y divide-border">
        {data.recentPlacements.map((row, i) => <li key={i} className="grid items-center gap-1 py-3 text-sm sm:grid-cols-[1fr_1fr_1fr_auto] sm:gap-4">
          <strong>{row.studentName}</strong><span>{row.company}</span><span>{row.role}</span>
          <time dateTime={row.date} className="text-text-muted">{formatDate(row.date)}</time>
        </li>)}
      </ul> : <p className="text-sm text-text-muted">No selections or offers recorded yet.</p>}
    </Card>
  </>;
}

export default function PlacementCellPage() {
  const [params, setParams] = useSearchParams();
  const admin = useAuthStore(state => state.user?.role === 'admin');
  const college = admin ? params.get('college') ?? '' : '';
  const colleges = useQuery({
    queryKey: ['placement-colleges'], queryFn: async (): Promise<string[]> => (await placementApi.getColleges()).data.data,
  });
  const overview = useQuery({
    queryKey: ['placement-overview', college], staleTime: 0,
    queryFn: async (): Promise<Overview> => (await placementApi.getOverview(college || undefined)).data.data,
  });
  return <div className="space-y-5">
    <PageHeading title="Placement Cell" description="Review student readiness, applications and offers."
      actions={admin ? <div className="relative w-full sm:w-72">
        <Building2 size={17} className="pointer-events-none absolute top-4 left-3 text-text-muted" />
        <select aria-label="College" className="h-12 w-full truncate rounded-xl border border-border bg-surface pr-6 pl-10 text-sm"
          value={college} onChange={e => setParams(e.target.value ? { college: e.target.value } : {})}>
          <option value="">All colleges</option>
          {colleges.data?.map(name => <option key={name}>{name}</option>)}
        </select>
      </div> : <span className="flex min-w-0 items-center gap-2 text-sm font-bold text-primary">
        <GraduationCap size={19} className="shrink-0" />{colleges.data?.[0] ?? 'Assigned college'}</span>} />
    {colleges.isError && <Button variant="secondary" onClick={() => colleges.refetch()}>Retry college list <ArrowUpRight size={15} /></Button>}
    {overview.isLoading ? <PageSkeleton /> : !overview.data ? <ErrorState message={getErrorMessage(overview.error)} onRetry={() => overview.refetch()} />
      : overview.data.totalStudents ? <Cohort key={college} data={overview.data} /> :
        <Card><EmptyState icon={<Users />} title="No students yet" description="Students will appear here when they complete onboarding." /></Card>}
  </div>;
}
