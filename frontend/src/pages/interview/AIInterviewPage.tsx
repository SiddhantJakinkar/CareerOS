import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Check, ChevronRight, History, MessageSquare, Mic, Play, Video } from 'lucide-react';
import { toast } from 'sonner';
import { interviewApi, jobApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Button } from '@/components/ui/button';
import { ToolArt } from '@/components/ToolArt';
import { Card } from '@/components/ui/card';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/empty-state';
import { cn, formatDate } from '@/lib/utils';
import { DomainSelector, type InterviewDomainsData } from '@/components/interview/DomainSelector';
import { PracticeSession } from '@/components/interview/TextInterviewMode';
import { VideoInterviewMode } from '@/components/interview/VideoInterviewMode';
import type { Interview, Job, JobDetails } from '@/types';

const modes = [
  { id: 'text', label: 'Text', icon: MessageSquare, hint: 'Type at your pace' },
  { id: 'voice', label: 'Voice', icon: Mic, hint: 'Record and review' },
  { id: 'video', label: 'Video', icon: Video, hint: 'Live with camera' },
] as const;

function RecentPractice({ domains }: Pick<InterviewDomainsData, 'domains'>) {
  const [limit, setLimit] = useState(5);
  const history = useQuery({ queryKey: ['interviews'], queryFn: async () => (await interviewApi.getAll()).data.data });
  const rounds = (history.data ?? []).filter(item => item.status === 'completed' ||
    (item.status === 'in_progress' && ['mock', 'voice'].includes(item.type)));
  const recent = rounds.find(i => i.status === 'completed');
  const focus = recent?.focusAreas?.[0] || recent?.suggestions?.[0];
  return <div className="min-w-0 space-y-5">
    {focus && <Card className="border-secondary/20 bg-secondary/5">
      <p className="text-xs font-bold tracking-widest text-secondary uppercase">From your last round</p>
      <h2 className="mt-2 text-lg font-bold">Next focus</h2>
      <p className="mt-1 text-sm leading-relaxed text-text-secondary first-letter:uppercase">{focus}</p>
      <Link to={'?session=' + recent._id} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary">
        Review feedback <ArrowRight size={15} />
      </Link>
    </Card>}
    <Card>
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><History className="text-primary" size={19} /> Your interviews</h2>
      {history.isPending ? <p className="text-sm text-text-muted">Loading interviews…</p>
        : history.isError ? <Button variant="secondary" onClick={() => history.refetch()}>Retry history</Button>
        : !rounds.length ? <p className="text-sm leading-relaxed text-text-muted">Your first round will appear here. You can resume text and voice practice after each submitted answer.</p>
        : rounds.slice(0, limit).map(item => {
          const completed = item.status === 'completed';
          const title = item.liveMeta?.jobTitle || domains.find(d => d.id === item.domain)?.label || item.domain;
          const mode = item.type === 'mock' ? 'Text' : item.type === 'voice' ? 'Voice' : 'Video';
          return <Link key={item._id} to={'?session=' + item._id}
            className="flex items-center gap-2 border-t border-border py-4 text-sm hover:text-primary">
            <span className="min-w-0 flex-1">
              <strong className="block">{title}</strong>
              <span className="mt-1 block text-xs text-text-muted">{[item.liveMeta?.companyName, mode, formatDate(item.completedAt || item.createdAt)].filter(Boolean).join(' · ')}</span>
            </span>
            <span className="shrink-0 font-bold text-primary">{completed ? item.overallScore + '%' : 'Resume'}</span>
            <ChevronRight className="shrink-0 text-text-muted" size={15} />
          </Link>;
        })}
      {rounds.length > limit && <Button variant="secondary" className="w-full" size="sm" onClick={() => setLimit(limit + 5)}>Show more</Button>}
      <Link to="/reports" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
        Compare scores <ArrowUpRight size={16} />
      </Link>
    </Card>
  </div>;
}

function RoleBrief({ details }: { details: JobDetails }) {
  const { job, matchAnalysis } = details;
  const skillName = (name?: string) => job.skills?.find(s => s.trim().toLowerCase() === name);
  const strength = skillName(matchAnalysis?.algorithmic.matchedSkills?.[0]);
  const gap = skillName(matchAnalysis?.algorithmic.missingSkills?.[0]);
  return <Card className="space-y-4">
    <div className="flex items-center gap-3">
      <ToolArt index={1} />
      <div><p className="text-xs font-bold tracking-wide text-secondary uppercase">Warm-up</p>
        <h2 className="font-bold">Prepare for {job.company}</h2>
      </div>
    </div>
    <ol className="space-y-4 text-sm leading-relaxed text-text-secondary">
      <li><strong className="block text-text-primary">Choose an example</strong>
        {strength ? 'Which project best shows how you used ' + strength + '? What changed because of your work?'
          : 'Pick a project relevant to the ' + job.title + ' role. Describe your part in the outcome.'}</li>
      <li><strong className="block text-text-primary">{gap ? 'Review ' + gap : 'Explain a tradeoff'}</strong>
        {gap ? 'The role lists ' + gap + '. Prepare a short explanation of how you would use it or start learning it.'
          : 'Name an alternative you considered and why you chose a different approach.'}</li>
      <li><strong className="block text-text-primary">Ask the team</strong>
        What would success in this role look like after three months?</li>
    </ol>
    {gap && <Link to={'/roadmap?role=' + encodeURIComponent(job.title)}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">Open learning plan <ArrowRight size={15} /></Link>}
  </Card>;
}

function Setup({ profile, jobId, mode, listing, live, setLive }: {
  profile: InterviewDomainsData; jobId?: string; mode: typeof modes[number];
  listing: UseQueryResult<JobDetails>; live: boolean; setLive: (active: boolean) => void;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  // BrowserRouter updates the URL before React finishes rendering the navigation.
  // Preserve a job or mode selected a moment earlier, even in the same event loop.
  function changeSetting(key: 'mode' | 'jobId', value: string) {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    navigate({ search: params.toString() }, { replace: true });
  }
  const [count, setCount] = useState(5);
  const [selection, setDomain] = useState<string>();
  const saved = useQuery({
    queryKey: ['saved-jobs'], queryFn: async () => (await jobApi.saved()).data.data as { jobId: Job | null }[],
  });
  const job = listing.data?.job;
  const choices = (saved.data ?? []).map(item => item.jobId).filter((j): j is Job => !!j?._id);
  if (job && !choices.some(j => j._id === job._id)) choices.unshift(job);
  const suggestion = listing.data?.practiceDomain;
  const domains = suggestion && !profile.domains.some(d => d.id === suggestion.id)
    ? [{ ...suggestion, description: 'Based on the job description.' }, ...profile.domains] : profile.domains;
  const recommended = suggestion?.id || profile.recommended;
  const domain = selection ?? recommended;
  const start = useMutation({
    mutationFn: async () => (await interviewApi.start(domain, mode.id === 'voice' ? 'voice' : 'mock', count, jobId)).data.data.interview,
    onSuccess(interview: Interview) {
      client.setQueryData(['practice', interview._id], { interview, answers: [] });
      void client.invalidateQueries({ queryKey: ['interviews'] });
      navigate('?session=' + interview._id);
    },
    onError: error => toast.error(getErrorMessage(error)),
  });
  if (jobId && listing.isLoading) return <PageSkeleton />;
  if (jobId && !job) return <Card>
    <ErrorState message="This listing couldn’t be loaded." onRetry={() => listing.refetch()} />
    <Button asChild variant="secondary"><Link to="/ai-interview">Practice without a job</Link></Button>
  </Card>;
  return <div className="min-w-0 space-y-5">
    <Card hidden={live}>
      <fieldset disabled={start.isPending} className="min-w-0 space-y-6">
        <legend className="mb-5 text-xl font-bold tracking-tight">Set up your interview</legend>
        <div className="grid grid-cols-3 gap-2 sm:gap-3" role="group" aria-label="Interview mode">
          {modes.map(({ icon: Icon, ...item }) => <button type="button" key={item.id} aria-pressed={mode.id === item.id}
            onClick={() => changeSetting('mode', item.id)}
            className={cn('relative flex min-w-0 flex-col items-center gap-2 rounded-2xl border px-1 py-4 text-sm text-text-secondary sm:items-start sm:px-4',
              mode.id === item.id ? 'border-primary bg-primary/5 text-primary ring-1 ring-primary' : 'border-border hover:bg-surface-hover')}>
            <Icon size={22} />
            <strong>{item.label}</strong>
            <span className="hidden text-left text-xs text-text-muted sm:block">{item.hint}</span>
            {mode.id === item.id && <Check size={15} className="absolute top-2.5 right-2.5 hidden sm:block" />}
          </button>)}
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-sm font-semibold">
            <label htmlFor="practice-job">Practice for a role</label>
            <Link to={job ? '/jobs/' + job._id : '/jobs'} className="inline-flex items-center gap-1 text-primary hover:underline">
              {job ? 'View listing' : 'Browse jobs'} <ArrowUpRight size={15} />
            </Link>
          </div>
          <select id="practice-job" className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm"
            value={jobId || ''} onChange={e => {
              setDomain(undefined);
              changeSetting('jobId', e.target.value);
            }}>
            <option value="">General practice</option>
            {choices.map(j => <option key={j._id} value={j._id}>{j.title} · {j.company}</option>)}
          </select>
          {saved.isError && <button className="mt-2 text-sm text-primary" onClick={() => saved.refetch()}>Retry saved jobs</button>}
          {job ? <p className="mt-2 text-sm text-text-muted">Questions use {job.company}’s listing{job.skills?.length ? ' and skills such as ' + job.skills.slice(0, 3).join(', ') : ''}.</p>
            : <p className="mt-2 text-sm text-text-muted">Choose a bookmarked role to practice with its job description.</p>}
        </div>
        {mode.id !== 'video' && <>
          <DomainSelector {...profile} domains={domains} recommended={recommended}
            reason={suggestion ? 'Suggested for ' + job?.title + ' at ' + job?.company + '.' : profile.reason}
            value={domain} onChange={setDomain} />
          <div>
            <p className="mb-2 text-sm font-semibold">Number of questions</p>
            <div role="group" aria-label="Length" className="grid grid-cols-3 gap-2 rounded-xl bg-background p-1">
              {[3, 5, 8].map(n => <button type="button" key={n} aria-pressed={count === n} aria-label={n + ' questions'}
                className="min-h-10 rounded-lg text-sm font-semibold text-text-muted aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-sm"
                onClick={() => setCount(n)}>{n}<span className="hidden sm:inline"> questions</span></button>)}
            </div>
          </div>
          {mode.id === 'voice' && <p className="text-sm text-text-muted">Record with your microphone and check the transcript before submitting. You can type at any time.</p>}
          <Button className="w-full rounded-full" loading={start.isPending} onClick={() => start.mutate()}>
            <Play size={16} /> Start {mode.label.toLowerCase()} interview
          </Button>
        </>}
      </fieldset>
    </Card>
    {mode.id === 'video' && <VideoInterviewMode onSessionChange={setLive} key={jobId} {...profile} jobId={jobId} />}
  </div>;
}

export default function AIInterviewPage() {
  const [params] = useSearchParams();
  const mode = modes.find(item => item.id === params.get('mode')) ?? modes[0];
  const [live, setLive] = useState(false);
  const session = params.get('session');
  const jobId = params.get('jobId') || undefined;
  const listing = useQuery({
    queryKey: ['job', jobId], enabled: !!jobId && !session,
    queryFn: async () => (await jobApi.getById(jobId!)).data.data,
  });
  const profile = useQuery({
    queryKey: ['interview-domains'],
    queryFn: async () => (await interviewApi.getDomains()).data.data, enabled: !session,
  });
  if (session) return <PracticeSession key={session} id={session} />;
  if (profile.isLoading) return <PageSkeleton />;
  if (!profile.data) return <ErrorState message="Couldn’t load your interview settings." onRetry={() => profile.refetch()} />;
  return <div className="space-y-6">
    <div>
      <h1 className="text-3xl font-bold">AI Interview</h1>
      <p className="text-text-muted">Practice for a role and get feedback on each answer.</p>
    </div>
    <div className={cn('grid items-start gap-5', !live && 'xl:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)]')}>
      <Setup profile={profile.data} mode={mode} jobId={jobId} listing={listing} live={live} setLive={setLive} />
      {!live && <div className="min-w-0 space-y-5">
        {listing.data && <RoleBrief details={listing.data} />}
        <RecentPractice domains={profile.data.domains} />
      </div>}
    </div>
  </div>;
}
