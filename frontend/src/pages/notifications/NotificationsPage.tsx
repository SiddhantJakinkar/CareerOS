import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Bell, BellRing, BookOpen, BriefcaseBusiness, Check, CheckCheck, MessagesSquare, RotateCw, Target } from 'lucide-react';
import { notificationApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PageHeading } from '@/components/ui/page-heading';
import { PageSkeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/empty-state';
import { cn, formatDate } from '@/lib/utils';

const categories = {
  job_match: { label: 'Job match', icon: Target, color: 'bg-success/10 text-success' },
  application: { label: 'Application', icon: BriefcaseBusiness, color: 'bg-warning/10 text-warning' },
  interview: { label: 'Interview', icon: MessagesSquare, color: 'bg-secondary/10 text-secondary' },
  roadmap: { label: 'Roadmap', icon: BookOpen, color: 'bg-success/10 text-success' },
  system: { label: 'CareerOS', icon: BellRing, color: 'bg-primary/10 text-primary' },
};

interface Notice {
  _id: string; title: string; message: string; type: keyof typeof categories;
  isRead: boolean; createdAt: string; link?: string;
}

function destination(link?: string) {
  if (!link?.startsWith('/') || link.startsWith('//') || link.includes('\\')) return;
  try {
    const url = new URL(link, window.location.origin);
    if (url.origin === window.location.origin) return url.pathname + url.search + url.hash;
  } catch { return; }
}

export default function NotificationsPage() {
  const client = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const inbox = useQuery({
    queryKey: ['notifications', unreadOnly], staleTime: 0,
    queryFn: async (): Promise<Notice[]> => (await notificationApi.getAll(unreadOnly)).data.data,
  });
  const total = useQuery({
    queryKey: ['notifications-unread'], staleTime: 0, retry: false,
    queryFn: async (): Promise<{ count: number }> => (await notificationApi.getUnreadCount()).data.data,
  });
  const read = useMutation({
    mutationFn: (id: string | null) => id ? notificationApi.markRead(id) : notificationApi.markAllRead(),
    onSuccess: async (_, id) => {
      client.setQueriesData<Notice[]>({ queryKey: ['notifications'] }, rows =>
        rows?.map(row => !id || row._id === id ? { ...row, isRead: true } : row));
      await Promise.all([
        client.invalidateQueries({ queryKey: ['notifications-unread'] }),
        client.invalidateQueries({ queryKey: ['notifications'] }),
      ]);
    },
  });
  if (inbox.isLoading) return <PageSkeleton />;
  if (!inbox.data) return <ErrorState message="Couldn’t load your notifications." onRetry={() => inbox.refetch()} />;

  const unread = inbox.data.filter(row => !row.isRead);
  const count = Math.max(total.data?.count ?? 0, unread.length);
  const visible = unreadOnly ? unread : inbox.data;
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const groups = new Map<string, Notice[]>();
  for (const row of visible) {
    const day = new Date(row.createdAt).toDateString();
    const label = day === today.toDateString() ? 'Today' : day === yesterday.toDateString() ? 'Yesterday' : 'Earlier';
    groups.set(label, [...(groups.get(label) ?? []), row]);
  }
  return <div className="mx-auto max-w-[980px] space-y-6">
    <PageHeading title="Notifications" description="Updates from your applications, interviews and preparation."
      actions={<Button variant="secondary" className="rounded-full" disabled={!count || read.isPending} onClick={() => read.mutate(null)}>
        <CheckCheck size={18} /> Mark all as read
      </Button>} />
    <div className="flex items-center justify-between gap-2 border-b border-border">
      <div className="flex gap-5">
        {[false, true].map(only => <button type="button" key={String(only)} aria-pressed={unreadOnly === only}
          onClick={() => setUnreadOnly(only)}
          className={cn('flex h-12 items-center gap-2 border-b-[3px] text-sm font-bold',
            unreadOnly === only ? 'border-primary text-primary' : 'border-transparent text-text-muted hover:text-text-primary')}>
          {only ? 'Unread' : 'All updates'}{only && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">{count}</span>}
        </button>)}
      </div>
      <Button variant="ghost" size="icon" aria-label="Refresh notifications" disabled={inbox.isFetching}
        onClick={() => { void inbox.refetch(); void client.invalidateQueries({ queryKey: ['notifications-unread'] }); }}>
        <RotateCw className={cn('size-4', inbox.isFetching && 'animate-spin')} />
      </Button>
    </div>
    <p className="sr-only" role="status">{count} unread notifications</p>
    {(read.isError || inbox.isError) && <p role="alert" className="rounded-xl bg-error/10 p-4 text-sm text-error">
      {getErrorMessage(read.error ?? inbox.error)} Please try again.
    </p>}
    {!visible.length && <Card><EmptyState title={unreadOnly ? 'You’re all caught up' : 'No updates yet'}
      icon={unreadOnly ? <CheckCheck /> : <Bell />}
      description={unreadOnly ? 'You’ve read all recent notifications.' : 'Your interview results and application updates will appear here.'}
      action={unreadOnly ? { label: 'Show all updates', onClick: () => setUnreadOnly(false) } : undefined} /></Card>}
    {[...groups].map(([date, rows]) => <section key={date} className="space-y-3">
      <h2 className="text-lg font-bold">{date}</h2>
      <Card className="divide-y divide-border p-0 sm:p-0">
        {rows.map(row => {
          const { label, icon: Icon, color } = categories[row.type] ?? categories.system;
          const to = destination(row.link);
          const title = <>{row.title}{to && <ArrowUpRight className="ml-1 inline size-4 text-primary" />}</>;
          const mark = () => { if (!row.isRead && !read.isPending) read.mutate(row._id); };
          return <article key={row._id} className={cn('grid grid-cols-[auto_1fr] items-start gap-3 p-4 first:rounded-t-card last:rounded-b-card min-[420px]:flex sm:gap-4 sm:p-5',
            !row.isRead && 'bg-primary/[.04]')}>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-[14px] sm:size-12', color)}><Icon size={21} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted">
                {!row.isRead && <span className="flex items-center gap-1.5 font-bold text-primary"><span className="size-2 rounded-full bg-primary" />New</span>}
                <span>{label}</span><span aria-hidden>·</span>
                <time dateTime={row.createdAt}>{date === 'Earlier' ? formatDate(row.createdAt) : new Date(row.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>
              </div>
              <h3 className="mt-1 font-bold">{to ? <Link to={to} onClick={mark} className="hover:text-primary hover:underline">{title}</Link> : title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-text-secondary">{row.message}</p>
            </div>
            {!row.isRead && <Button size="icon" variant="secondary" className="col-start-2 size-10 shrink-0 self-center rounded-full text-primary max-[419px]:w-fit max-[419px]:px-3"
              title="Mark as read" aria-label={'Mark as read — ' + row.title} disabled={read.isPending} onClick={mark}><Check size={17} /><span className="min-[420px]:hidden">Mark as read</span></Button>}
          </article>;
        })}
      </Card>
    </section>)}
    {inbox.data.length === 50 && <p className="text-sm text-text-muted">Showing your latest 50 {unreadOnly && 'unread '}updates. Mark all as read also includes older updates.</p>}
  </div>;
}
