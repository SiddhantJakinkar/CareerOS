import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Check, ChevronDown, ExternalLink, Plus, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { skillsApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/empty-state';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ToolArt } from '@/components/ToolArt';
import { useAuthStore } from '@/store';
import { useRoadmaps } from '@/hooks/useRoadmaps';
import { getDefaultTargetRole } from '@/lib/academicStreams';
import { currentRoadmap } from '@/lib/dailyPlan';
import { safeExternalUrl } from '@/lib/utils';
import type { Roadmap } from '@/types';

function WeekDetails({ week }: { week: Roadmap['weeks'][number] }) {
  return <div className="mt-4 space-y-4 border-t border-border pt-4 text-sm">
    {!!week.topics?.length && (
      <div className="flex flex-wrap gap-2">{week.topics.map((topic, i) => <Badge key={i}>{topic}</Badge>)}</div>
    )}
    {!!week.projects?.length && <div>
      <h4 className="mb-1 font-bold">Put it into practice</h4>
      <ul className="list-disc space-y-1 pl-5 text-text-secondary">{week.projects.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>}
    {!!week.resources?.length && <div>
      <h4 className="mb-1 font-bold">Resources</h4>
      <ul className="space-y-1.5 text-text-secondary">{week.resources.map((resource, i) => {
        const url = safeExternalUrl(resource);
        return <li key={i}>{url ? <a href={url} className="text-primary hover:underline" target="_blank" rel="noreferrer">
          {resource} <ExternalLink size={13} className="inline" />
        </a> : resource}</li>;
      })}</ul>
    </div>}
  </div>;
}

function RoadmapWeeks({ plan }: { plan: Roadmap }) {
  const client = useQueryClient();
  const next = plan.weeks.findIndex(week => !week.completed);
  const [expanded, setExpanded] = useState(next);
  const completed = plan.weeks.filter(week => week.completed).length;
  const update = useMutation({
    mutationFn: (weekIndex: number) => skillsApi.updateRoadmap(plan._id, weekIndex, !plan.weeks[weekIndex].completed),
    onSuccess: ({ data: { data: result } }, index) => {
      client.setQueryData<Roadmap[]>(['roadmaps'], previous =>
        previous?.map(item => item._id === result._id ? result : item));
      setExpanded(result.weeks[index]?.completed ? result.weeks.findIndex(item => !item.completed) : index);
      toast.success(result.progress === 100 ? 'Roadmap complete!' : 'Progress saved');
    },
    onError: error => toast.error(getErrorMessage(error)),
  });
  return (
    <div className="space-y-5">
      <div className="relative isolate overflow-hidden rounded-3xl border border-primary/15 bg-primary/5 p-5 sm:p-7">
        <div aria-hidden className="pointer-events-none absolute -top-2 -right-2 -z-10 opacity-15 sm:top-2 sm:right-8 sm:opacity-100 [&>.tool-art]:w-32">
          <ToolArt index={3} />
        </div>
        <p className="text-sm font-semibold text-primary">{next === -1 ? 'Plan complete' : 'Up next · Week ' + plan.weeks[next].week}</p>
        <h2 className="mt-2 text-2xl leading-tight font-bold [overflow-wrap:anywhere] sm:mr-40 sm:text-3xl">{plan.targetRole}</h2>
        <p className="mt-1.5 text-text-secondary sm:mr-40">{next < 0 ? 'You finished all the weeks. Try a role-specific mock interview.' : plan.weeks[next].title}</p>
        <div className="mt-7 mb-2 flex justify-between gap-3 text-sm font-semibold">
          <span>{completed} of {plan.weeks.length} weeks complete</span>
          <span className="text-primary">{plan.progress}%</span>
        </div>
        <Progress value={plan.progress} aria-label="Roadmap completion" />
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <section className="min-w-0 space-y-3">
          <h2 className="mb-4 text-xl font-bold">Weekly plan</h2>
          {plan.weeks.map((week, i) => (
            <Card key={i} className={'sm:p-5 ' + (i === next ? 'border-primary/40' : '')}>
              <div className="flex items-center gap-4">
                <button aria-label={'Complete week ' + week.week} role="checkbox" aria-checked={week.completed}
                  className={'grid size-10 shrink-0 place-items-center rounded-full border text-sm font-bold ' +
                    (week.completed ? 'border-success/30 bg-success/10 text-success' : i === next ? 'border-action bg-action text-white' : 'border-border bg-background')}
                  disabled={update.isPending} onClick={() => update.mutate(i)}>
                  {week.completed ? <Check size={19} /> : String(week.week).padStart(2, '0')}
                </button>
                <h3 className="min-w-0 flex-1">
                  <button className="flex w-full items-center justify-between gap-3 text-left font-bold"
                    aria-expanded={expanded === i} aria-controls={'week-' + i} onClick={() => setExpanded(expanded === i ? -1 : i)}>
                    <span><span className="block text-xs font-medium text-text-muted">
                      Week {week.week}{week.completed ? ' · Complete' : i === next ? ' · Up next' : ''}
                    </span>{week.title}</span>
                    <ChevronDown size={17} className={'shrink-0 ' + (expanded === i ? 'rotate-180' : '')} />
                  </button>
                </h3>
              </div>
              <div hidden={expanded !== i} id={'week-' + i}>
                <WeekDetails week={week} />
                <Button className="mt-5" variant={week.completed ? 'secondary' : 'default'} size="sm"
                  disabled={update.isPending} onClick={() => update.mutate(i)}>
                  {week.completed ? 'Reopen week' : 'Mark week complete'}
                </Button>
              </div>
            </Card>
          ))}
        </section>
        <aside className="space-y-4">
          <Card>
            <CardTitle>Focus skills</CardTitle>
            <div className="mt-3 flex flex-wrap gap-2">
              {plan.skillGaps?.length ? plan.skillGaps.map((skill, i) => <Badge key={i} variant="secondary">{skill}</Badge>)
                : <span className="text-sm text-text-muted">Compare your current skills with this role.</span>}
            </div>
            <Link className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
              to={'/skill-gap?role=' + encodeURIComponent(plan.targetRole)}>Analyze skills <ArrowUpRight size={16} /></Link>
          </Card>
          <Card>
            <CardTitle>Practice what you learned</CardTitle>
            <div className="mt-4 grid gap-2">
              <Button asChild variant="secondary"><Link to="/coding">Take an assessment</Link></Button>
              <Button asChild variant="secondary"><Link to="/ai-interview">Practice an interview</Link></Button>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

export default function RoadmapPage() {
  const profile = useAuthStore(s => s.profile);
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const { data: plans = [], isLoading, isError, refetch } = useRoadmaps();
  const role = profile?.careerPreferences?.targetRole || getDefaultTargetRole(profile?.academicStream);
  const requested = params.get('role');
  const [edited, setEdited] = useState<string>();
  const [creating, setCreating] = useState(false);
  const target = edited ?? requested ?? role;
  const match = plans.find(plan => plan.targetRole.trim().toLowerCase() === target.trim().toLowerCase());
  const active = plans.find(plan => plan._id === params.get('plan')) ?? currentRoadmap(plans, requested || role);
  const showForm = creating || !active || (!!requested && requested.trim().toLowerCase() !== active.targetRole.trim().toLowerCase());

  function select(id: string) {
    setParams({ plan: id });
    setCreating(false);
    setEdited(undefined);
  }

  const generate = useMutation({
    mutationFn: (value: string) => skillsApi.generateRoadmap(value),
    onSuccess: ({ data: { data: plan } }) => {
      client.setQueryData<Roadmap[]>(['roadmaps'], previous => [plan, ...(previous ?? []).filter(item => item._id !== plan._id)]);
      select(plan._id);
      toast.success('Your weekly plan is ready');
    },
    onError: error => toast.error(getErrorMessage(error)),
  });

  if (isLoading) return <PageSkeleton />;
  if (isError) return <ErrorState message="Couldn’t load your learning plans." onRetry={() => refetch()} />;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Learning Roadmap</h1>
          <p className="text-text-muted">Work through a weekly plan for your target role.</p>
        </div>
        {!!active && <div className="flex max-w-full flex-wrap gap-2">
          <select aria-label="Saved roadmap" className="h-11 max-w-full truncate rounded-xl border border-border bg-surface px-3 text-sm sm:max-w-56"
            value={active._id} onChange={event => select(event.target.value)} disabled={generate.isPending}>
            {plans.map(plan => <option key={plan._id} value={plan._id}>{plan.targetRole}</option>)}
          </select>
          <Button variant="secondary" disabled={generate.isPending} className="h-11" onClick={() => {
            if (showForm) select(active._id);
            else { setCreating(true); setEdited(''); }
          }}>
            {showForm ? <><X size={16} /> Cancel</> : <><Plus size={16} /> New plan</>}
          </Button>
        </div>}
      </div>
      {showForm && <Card>
        <CardTitle>Build a plan for your role</CardTitle>
        <p className="mt-2 mb-5 text-sm text-text-muted">AI uses your profile and skills to suggest weekly topics, projects and resources.</p>
        <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault();
          if (match) select(match._id);
          else if (target.trim() && !generate.isPending) generate.mutate(target.trim());
        }}>
          <div className="min-w-0 flex-[1_1_260px]">
            <Input label="Target role" placeholder="e.g. Data Analyst" maxLength={120} value={target} disabled={generate.isPending} onChange={e => setEdited(e.target.value)} />
          </div>
          <Button loading={generate.isPending} disabled={!target.trim()} type="submit"><Sparkles size={16} />{match ? 'Open existing plan' : 'Generate roadmap'}</Button>
        </form>
        {generate.isPending && <p role="status" className="mt-4 text-sm text-primary">Checking skill gaps and preparing your weekly plan…</p>}
      </Card>}
      {active && <RoadmapWeeks key={active._id} plan={active} />}
    </div>
  );
}
