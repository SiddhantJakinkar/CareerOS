import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, ChevronDown, Search } from 'lucide-react';
import { dashboardApi } from '@/services/endpoints';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ToolArt } from '@/components/ToolArt';
import { CircularProgress } from '@/components/ui/motion';
import { PageSkeleton } from '@/components/ui/skeleton';
import { RefreshNotice } from '@/components/ui/RefreshNotice';
import { ErrorState } from '@/components/ui/empty-state';
import { formatDate } from '@/lib/utils';
import { progressHistory, recentHistory, type Entry, type ProgressReport } from '@/lib/reports';
import { ScoreHistory } from './ScoreHistory';
import { series, seriesKeys, type Series } from './series';

const categories: Record<string, { title: string; href: string; action: string }> = {
  ...series,
  linkedin: { title: 'LinkedIn', href: '/linkedin', action: 'Analyze profile' },
  skill_gap: { title: 'Skill gap', href: '/skill-gap', action: 'Review skills' },
  placement_readiness: { title: 'Placement readiness', href: '/dashboard', action: 'View dashboard' },
  job_match: { title: 'Job match', href: '/jobs', action: 'Find jobs' },
};
const selectStyle = 'h-11 rounded-xl border border-border bg-surface px-3 text-sm font-semibold';

function CurrentReadiness({ report }: { report: ProgressReport }) {
  const rows = [
    { title: 'Resume ATS', score: report.scores.ats, art: 0, href: '/resume-analyzer' },
    { title: 'Assessments', score: report.scores.coding, art: 3, href: '/coding' },
    { title: 'Interviews', score: report.scores.interview, art: 1, href: '/ai-interview' },
    { title: 'Best job match', score: report.scores.jobMatch, art: 2, href: '/jobs?view=recommended' },
  ];
  return <Card className="flex flex-col">
    <h2 className="text-xl font-bold">Current readiness</h2>
    <div className="my-auto flex items-center gap-4 py-5">
      <CircularProgress label="Placement readiness" className="shrink-0" size={92} value={report.placementReadiness} />
      <p className="text-sm leading-relaxed text-text-muted">Based on your current profile scores. Areas without a score count as zero.</p>
    </div>
    {rows.map(row => <Link key={row.href} to={row.href}
      className="flex items-center gap-3 border-t border-border py-3 text-sm font-medium hover:text-primary last:pb-0">
      <ToolArt index={row.art} className="w-7" />
      {row.title}
      <strong className="ml-auto">{row.score}%</strong>
      <ArrowUpRight size={15} className="text-text-muted" />
    </Link>)}
  </Card>;
}

function HistoryItem({ entry }: { entry: Entry }) {
  const group = categories[entry.type];
  const date = new Date(entry.date);
  const hasDetails = entry.feedback || entry.focus.length || entry.suggestions.length;
  const content = <>
    <span className="min-w-0 flex-1">
      <span className="block font-semibold">{entry.title}</span>
      <span className="mt-1 block text-xs leading-relaxed text-text-muted sm:text-sm">
        {[group?.title ?? entry.type.replaceAll('_', ' '), entry.category].filter(Boolean).join(' · ')}
        <span className="hidden sm:inline"> · </span>
        <time className="block sm:inline" dateTime={entry.date}>
          {formatDate(date)} · <span className="whitespace-nowrap">{date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
        </time>
      </span>
    </span>
    {entry.score != null && <strong className="text-lg tabular-nums text-primary">{entry.score}%</strong>}
  </>;
  if (!group && !hasDetails) return <div className="flex items-center gap-3 border-t border-border py-4">{content}</div>;
  return <details className="group border-t border-border">
    <summary className="flex cursor-pointer list-none items-center gap-3 py-4 hover:text-primary [&::-webkit-details-marker]:hidden">
      {content}
      <ChevronDown className="shrink-0 text-text-muted transition-transform group-open:rotate-180" size={18} />
    </summary>
    <div className="mb-4 space-y-3 rounded-xl bg-background p-4 text-sm leading-relaxed text-text-secondary">
      {entry.feedback && <p className="whitespace-pre-line">{entry.feedback}</p>}
      {entry.focus.length > 0 && <p><span className="font-bold">Focus areas</span> · {entry.focus.join(', ')}</p>}
      {entry.suggestions.length > 0 && <ul className="list-disc space-y-1 pl-4">
        {entry.suggestions.map((suggestion, index) => <li key={index}>{suggestion}</li>)}
      </ul>}
      {!hasDetails && <p>No written feedback was saved for this attempt.</p>}
      {group && <Link className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline" to={entry.sessionId ? '/ai-interview?session=' + entry.sessionId : group.href}>
        {entry.sessionId ? 'Review all answers' : group.action} <ArrowRight size={15} />
      </Link>}
    </div>
  </details>;
}

function ReportLibrary({ entries }: { entries: Entry[] }) {
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(8);
  const text = search.trim().toLowerCase();
  const filtered = entries.filter(e => (!type || e.type === type) &&
    [e.title, e.category, e.feedback, ...e.focus, ...e.suggestions].some(field => field?.toLowerCase().includes(text)));
  return <Card>
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <h2 className="mr-auto flex items-center gap-2 text-xl font-bold">
        Report library <span className="rounded-full bg-primary/10 px-2 py-0.5 text-sm text-primary">{filtered.length}</span>
      </h2>
      <div className="relative w-full sm:w-auto">
        <Search className="absolute top-3.5 left-3.5 text-text-muted" size={16} />
        <input type="search" value={search} aria-label="Search reports" placeholder="Find a topic or report"
          onChange={e => { setSearch(e.target.value); setLimit(8); }}
          className="h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-10 text-base placeholder:text-text-muted sm:w-64 sm:text-sm" />
      </div>
      <select aria-label="Report type" className={selectStyle + ' w-full sm:w-auto'}
        value={type} onChange={e => { setType(e.target.value); setLimit(8); }}>
        <option value="">All reports</option>
        {[...new Set(entries.map(e => e.type))].map(key =>
          <option key={key} value={key}>{categories[key]?.title ?? key.replaceAll('_', ' ')}</option>)}
      </select>
    </div>
    {filtered.slice(0, limit).map(entry => <HistoryItem key={entry.id} entry={entry} />)}
    {!filtered.length && <div className="space-y-3 py-6 text-center text-sm text-text-muted" role="status">
      <p>{entries.length ? 'No reports match these filters.' : 'No reports in this period.'}</p>
      {!!entries.length && <Button size="sm" variant="secondary" onClick={() => { setType(''); setSearch(''); }}>Clear filters</Button>}
    </div>}
    {filtered.length > limit && <Button variant="secondary" className="w-full" onClick={() => setLimit(limit + 8)}>Show more reports</Button>}
  </Card>;
}

export default function ReportsPage() {
  const [days, setDays] = useState(0);
  const [selected, setSelected] = useState<Series>();
  const { data, isLoading, error, refetch, isPaused, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ['analytics', 'progress'],
    staleTime: 0,
    queryFn: async () => (await dashboardApi.getAnalytics()).data.data,
  });
  const entries = useMemo(() => data ? recentHistory(progressHistory(data), days) : [], [data, days]);
  if (isLoading) return <PageSkeleton />;
  if (!data && isPaused) return <p role="status" className="py-16 text-center">Waiting for a connection. This page will load when you’re back online.</p>;
  if (!data) return <ErrorState onRetry={() => refetch()} />;
  const latest = entries.find(entry => entry.score != null && seriesKeys.some(key => entry.type === key));
  const type = selected ?? seriesKeys.find(key => key === latest?.type) ?? 'coding';
  return <div className="space-y-5">
    {(error || isPaused) && <RefreshNotice updatedAt={dataUpdatedAt} onRetry={() => refetch()} paused={isPaused} fetching={isFetching} />}
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold">Progress &amp; reports</h1>
        <p className="text-text-muted">Compare attempts and revisit feedback from your practice sessions.</p>
      </div>
      <select aria-label="Report period" value={days} className={selectStyle} onChange={e => setDays(Number(e.target.value))}>
        <option value={0}>All time</option>
        {[7, 30, 90].map(n => <option key={n} value={n}>Last {n} days</option>)}
      </select>
    </div>
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(310px,1fr)]">
      <ScoreHistory entries={entries} type={type} onChange={setSelected} />
      <CurrentReadiness report={data} />
    </div>
    <ReportLibrary entries={entries} key={days} />
  </div>;
}
