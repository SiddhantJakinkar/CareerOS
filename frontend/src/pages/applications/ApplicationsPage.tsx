import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, ChevronDown, NotebookPen } from 'lucide-react';
import { applicationApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { ToolArt } from '@/components/ToolArt';
import { formatDate } from '@/lib/utils';
import type { Application } from '@/types';

const stages: Record<string, string> = {
  saved: 'Saved',
  applied: 'Applied',
  interview_scheduled: 'Interview scheduled',
  technical_round: 'Technical round',
  hr_round: 'HR round',
  selected: 'Selected',
  offer_received: 'Offer received',
  rejected: 'Rejected',
};

type Changes = { status: string } | { notes: string };

function ApplicationRow({ entry }: { entry: Application }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const note = draft ?? entry.notes ?? '';
  const job = entry.jobId;
  const title = job?.title || 'Unavailable listing';
  const detailsId = 'details-' + entry._id;
  const update = useMutation({
    mutationFn: (changes: Changes) => applicationApi.update(entry._id, changes),
    onSuccess: async (_, changes) => {
      const keys = ['applications', 'dashboard'];
      if ('status' in changes) keys.push('saved-jobs', 'notifications-unread', 'notifications');
      await Promise.all(keys.map(key => client.invalidateQueries({ queryKey: [key] })));
      if ('notes' in changes) setDraft(undefined);
      toast.success('notes' in changes ? 'Notes saved' : 'Stage updated');
    },
    onError: error => toast.error(getErrorMessage(error)),
  });

  return (
    <Card className="sm:p-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-[1_1_250px] items-center gap-3">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-lg font-bold text-primary">
            {job?.company?.[0] ?? '–'}
          </span>
          <div className="min-w-0">
            <h2 className="font-bold">
              {job?._id ? <Link to={'/jobs/' + job._id} className="hover:text-primary hover:underline">{title}</Link> : title}
            </h2>
            <p className="text-sm text-text-muted">{[job?.company, job?.location].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <p className="text-xs text-text-muted">
          {entry.status !== 'saved' && entry.appliedAt ? 'Applied ' + formatDate(entry.appliedAt) : 'Updated ' + formatDate(entry.updatedAt)}
        </p>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {job?._id && ['applied', 'interview_scheduled', 'technical_round', 'hr_round'].includes(entry.status) && (
            <Link className="px-2 py-2 text-sm font-semibold text-primary hover:underline" to={'/ai-interview?jobId=' + job._id}>Practice interview</Link>
          )}
          <select aria-label={'Stage for ' + title} value={entry.status} disabled={update.isPending}
            onChange={event => update.mutate({ status: event.target.value })}
            className="h-10 min-w-0 flex-auto rounded-xl border border-border bg-background px-2 text-sm font-semibold disabled:opacity-60 sm:w-48">
            {Object.entries(stages).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select>
          <Button variant="ghost" size="sm" className="h-10 px-2.5 text-primary" aria-expanded={open}
            aria-controls={detailsId} aria-label={'Notes and history for ' + title} onClick={() => setOpen(!open)}>
            <NotebookPen size={16} /> Notes &amp; history <ChevronDown className={open ? 'rotate-180' : ''} size={15} />
          </Button>
        </div>
      </div>

      <div id={detailsId} hidden={!open}>
        <div className="mt-5 grid gap-6 border-t border-border pt-5 md:grid-cols-[1.3fr_1fr]">
          <div>
            <label className="block text-sm font-semibold" htmlFor={'notes-' + entry._id}>Application notes</label>
            <textarea id={'notes-' + entry._id} aria-label={'Application notes for ' + title} maxLength={2000} rows={4} value={note}
              placeholder="Record a follow-up, contact or interview detail…"
              onChange={event => setDraft(event.target.value)} disabled={update.isPending}
              className="mt-2 block w-full resize-y rounded-xl border border-border bg-background p-3 text-base sm:text-sm" />
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs text-text-muted">{note.length} / 2000</span>
              <Button size="sm" disabled={update.isPending || note === (entry.notes ?? '')}
                onClick={() => update.mutate({ notes: note })}>Save notes</Button>
            </div>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold">Status history</h3>
            <ol aria-label="Status history" className="space-y-3 border-l border-border">
              {entry.timeline?.map(({ status, date, note }, index) => (
                <li key={index} className="relative pl-4 text-sm">
                  <span className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-primary" />
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span>{stages[status] ?? status}</span>
                    <time dateTime={date} className="text-xs text-text-muted">{formatDate(date)}</time>
                  </div>
                  {note && <p className="mt-1 whitespace-pre-wrap text-text-muted">{note}</p>}
                </li>
              ))}
            </ol>
            {!entry.timeline?.length && <p className="text-sm text-text-muted">No changes recorded yet.</p>}
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function ApplicationsPage() {
  const [filter, setFilter] = useState('all');
  const { data: entries = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['applications'],
    queryFn: async () => (await applicationApi.getAll()).data.data,
  });
  if (isLoading) return <PageSkeleton />;
  if (isError) return <ErrorState message="We couldn’t load your applications." onRetry={() => refetch()} />;

  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.status, (counts.get(entry.status) ?? 0) + 1);
  const selected = counts.has(filter) ? filter : 'all';
  const visible = entries.filter(entry => selected === 'all' || entry.status === selected);
  const saved = counts.get('saved') ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="hidden rounded-2xl bg-cyan-400/15 p-3 sm:block [&>.tool-art]:w-12"><ToolArt index={5} /></div>
          <div>
            <h1 className="text-3xl font-bold">Application Tracker</h1>
            <p className="text-text-muted">{entries.length - saved} submitted · {saved} saved for later</p>
          </div>
        </div>
        <Button asChild className="rounded-full"><Link to="/jobs">Browse jobs <ArrowRight size={16} /></Link></Button>
      </div>
      {!entries.length ? (
        <EmptyState title="No applications yet" description="Save a job or confirm an application to track it here." />
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by stage">
            {Object.entries({ all: 'All', ...stages }).map(([key, label]) =>
              (key === 'all' || counts.has(key)) && (
                <button key={key} aria-pressed={selected === key} onClick={() => setFilter(key)}
                  className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold text-text-secondary hover:border-primary aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-white">
                  {label} ({key === 'all' ? entries.length : counts.get(key)})
                </button>
              )
            )}
          </div>
          <div className="space-y-3">
            {visible.map(entry => <ApplicationRow key={entry._id} entry={entry} />)}
          </div>
        </>
      )}
    </div>
  );
}
