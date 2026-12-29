import { useState, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useAuthStore } from '@/store';
import { clearAttempt, readAttempt, saveAttempt, submissionFor, type AssessmentAttempt } from '@/lib/assessmentAttempt';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Clock,
  CheckCircle2,
  Target,
  Sparkles,
  GraduationCap,
  ChevronRight,
  BarChart3,
  BookOpen,
  ArrowLeft,
  Trophy,
} from 'lucide-react';
import { codingApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { PageHeading } from '@/components/ui/page-heading';
import { ErrorState } from '@/components/ui/empty-state';
import { PageSkeleton } from '@/components/ui/skeleton';
import { CircularProgress } from '@/components/ui/motion';
import {
  getAssessmentPageTitle,
  getAssessmentScoreLabel,
  getAssessmentSubtitle,
} from '@/lib/academicStreams';

import type { AssessmentHub } from '@/types';

const HUB_STALE_MS = 10 * 60 * 1000;
const TEST_STALE_MS = 30 * 60 * 1000;

interface SubmitResult {
  percentage: number;
  score: number;
  maxScore: number;
  weakAreas: string[];
  recommendations: string[];
  topicAnalysis: Record<string, { correct: number; total: number; percentage: number }>;
}

const CATEGORY_COLORS: Record<string, string> = {
  personalized: 'bg-secondary/20 text-secondary border-secondary/30',
  dsa: 'bg-primary/15 text-primary border-primary/30',
  aptitude: 'bg-warning/15 text-warning border-warning/30',
};

function questionCount(test: { questionCount?: number; questions?: unknown[] }) {
  return test.questionCount ?? test.questions?.length ?? 0;
}

function categoryStyle(category: string) {
  return CATEGORY_COLORS[category] ?? 'bg-surface-hover text-text-secondary border-border';
}

export default function CodingAssessmentPage() {
  const { id } = useParams();
  return <Assessment key={id ?? 'hub'} id={id} />;
}

function Assessment({ id }: { id?: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const userId = useAuthStore(state => state.user?.id ?? '');
  const [attempt, setAttempt] = useState(() => id ? readAttempt(userId, id) : undefined);
  const [now, setNow] = useState(() => Date.now());
  const [canRestore, setCanRestore] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const delivering = useRef(false);
  const answers = attempt?.answers ?? {};
  const started = !!attempt;
  const deadline = attempt?.deadline;
  const timeLeft = deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
  const locked = !!attempt?.submittedAt || timeLeft === 0;

  function updateAttempt(next: AssessmentAttempt) {
    if (!id) return;
    setCanRestore(saveAttempt(userId, id, next));
    setAttempt(next);
  }

  function answerQuestion(questionId: string, answer: string, timestamp: number) {
    if (!attempt || delivering.current || attempt.submittedAt || timestamp >= attempt.deadline) return;
    updateAttempt({ ...attempt, answers: { ...answers, [questionId]: answer } });
  }

  const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);

  const pageTitle = getAssessmentPageTitle();
  const question = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const deliveryStatus = useRef<HTMLDivElement>(null);

  const { data: hub, isLoading, refetch: reloadHub } = useQuery({
    queryKey: ['assessment-hub'],
    queryFn: async () => (await codingApi.getHub()).data.data,
    enabled: !id,
    staleTime: HUB_STALE_MS,
    gcTime: HUB_STALE_MS * 2,
  });

  const { data: test, isLoading: testLoading, refetch: reloadTest } = useQuery({
    queryKey: ['coding-test', id],
    queryFn: async () => (await codingApi.getTest(id!)).data.data,
    enabled: !!id,
    staleTime: TEST_STALE_MS,
    gcTime: TEST_STALE_MS * 2,
  });

  const currentQ = Math.min(attempt?.currentQ ?? 0, Math.max(0, (test?.questions?.length ?? 1) - 1));
  const goToHub = () => navigate('/coding');
  useLayoutEffect(() => {
    if (!started || !test) return;
    const heading = submitResult ? result.current : question.current;
    if (!heading) return;
    heading.focus({ preventScroll: true });
    if (submitResult) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else {
      const bounds = heading.getBoundingClientRect();
      if (bounds.top < 190 || bounds.bottom > window.innerHeight - 150) {
        heading.scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    }
  }, [started, currentQ, submitResult, test]);

  const generateMutation = useMutation({
    mutationFn: () => codingApi.generatePersonalized(),
    onSuccess: (res) => {
      const created = res.data.data;
      // Generating a personalized test retires the previous one on the server.
      void queryClient.invalidateQueries({ queryKey: ['assessment-hub'] });
      queryClient.removeQueries({ queryKey: ['coding-test'], type: 'inactive' });
      toast.success('Personalized assessment ready!');
      navigate(`/coding/${created.id}`);
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const submitMutation = useMutation({
    mutationFn: codingApi.submit,
    networkMode: 'always',
    onSuccess: (res, payload) => {
      clearAttempt(userId, payload.testId, payload.attemptId);
      const data = res.data.data;
      for (const key of ['profile', 'dashboard', 'reports', 'analytics', 'assessment-results', 'job', 'jobs-recommended']) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
      setSubmitResult({
        percentage: data.percentage,
        score: data.score,
        maxScore: data.maxScore,
        weakAreas: data.weakAreas ?? [],
        recommendations: data.recommendations ?? [],
        topicAnalysis: data.topicAnalysis ?? {},
      });
      queryClient.setQueryData<AssessmentHub>(['assessment-hub'], (old) => {
        if (!old) return old;
        return {
          ...old,
          meta: {
            ...old.meta,
            assessmentScore: data.percentage,
            recentWeakAreas: data.weakAreas ?? [],
          },
        };
      });
    },
    onError: () => { delivering.current = false; },
  });

  const sentAt = attempt?.submittedAt;
  useLayoutEffect(() => {
    if (!sentAt || !test || submitResult) return;
    const panel = deliveryStatus.current;
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [sentAt, test, submitResult, submitMutation.isError]);

  function submit() {
    if (!id || !attempt || delivering.current || submitResult) return;
    delivering.current = true;
    setConfirming(false);
    const submittedAt = attempt.submittedAt ?? Math.min(Date.now(), attempt.deadline);
    if (!attempt.submittedAt) updateAttempt({ ...attempt, submittedAt });
    submitMutation.mutate(submissionFor(id, attempt, submittedAt));
  }

  // An interval must see the latest answers even if the student types in the last second.
  const tick = useEffectEvent(() => {
    const time = Date.now();
    setNow(time);
    if (attempt && !attempt.submittedAt && time >= attempt.deadline) submit();
  });
  useEffect(() => {
    if (!deadline || !test?.questions?.length || submitResult) return;
    if (Date.now() >= deadline) {
      const expired = window.setTimeout(tick, 0);
      return () => window.clearTimeout(expired);
    }
    const timer = window.setInterval(() => {
      tick();
      if (Date.now() >= deadline) window.clearInterval(timer);
    }, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [test, deadline, submitResult]);

  const meta = hub?.meta;
  const tests = useMemo(() => hub?.tests ?? [], [hub]);
  const recommended = tests.find((t) => t._id === meta?.recommendedTestId);
  const resume = useMemo(() => tests.filter(t => readAttempt(userId, t._id)), [tests, userId]);
  const answeredCount = test?.questions?.filter(q => answers[q.id]?.trim()).length ?? 0;
  const progressPct = test?.questions?.length
    ? Math.round((answeredCount / test.questions.length) * 100)
    : 0;

  const filteredTests = useMemo(() => {
    if (!categoryFilter) return tests;
    return tests.filter((t) => t.category === categoryFilter);
  }, [tests, categoryFilter]);

  if (!id) {
    if (isLoading) return <PageSkeleton />;
    if (!meta) return <ErrorState message="Couldn’t load your assessments." onRetry={() => reloadHub()} />;

    return (
      <div className="space-y-6">
        <PageHeading title={pageTitle} description={getAssessmentSubtitle(meta.academicStream, meta.targetRole)}
          actions={!resume.some(t => t.isPersonalized) && <Button loading={generateMutation.isPending} onClick={() => generateMutation.mutate()}>
            <Sparkles size={17} /> Generate AI assessment
          </Button>} />

        {resume.map(t => <Card key={t._id} className="flex flex-wrap items-center justify-between gap-3 border-primary/40 bg-primary/5">
          <div>
            <p className="mb-1 text-xs font-bold text-primary">In progress on this tab</p>
            <h2 className="text-lg font-bold">{t.title}</h2>
          </div>
          <Button asChild><Link to={'/coding/' + t._id}>Resume assessment <ChevronRight size={16} /></Link></Button>
        </Card>)}

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GraduationCap className="size-5 text-primary" />
                Your assessment profile
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium uppercase text-text-muted">Academic stream</p>
                <p className="mt-1 text-lg font-semibold">{meta?.streamLabel}</p>
                {meta?.degree && (
                  <p className="text-sm text-text-secondary">
                    {meta.degree}
                    {meta.branch ? ` · ${meta.branch}` : ''}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs font-medium uppercase text-text-muted">Target role</p>
                <p className="mt-1 text-lg font-semibold">{meta.targetRole || 'No role selected'}</p>
              </div>
              {meta.focusAreas.length > 0 && <div className="sm:col-span-2">
                <p className="mb-2 text-xs font-medium uppercase text-text-muted">Focus areas</p>
                <div className="flex flex-wrap gap-2">
                  {meta?.focusAreas.map((area) => (
                    <Badge key={area} variant="secondary">
                      {area}
                    </Badge>
                  ))}
                </div>
              </div>}
              {meta?.recentWeakAreas && meta.recentWeakAreas.length > 0 && (
                <div className="sm:col-span-2 rounded-xl border border-warning/30 bg-warning/5 p-4">
                  <p className="text-sm font-medium text-warning">Practice more on</p>
                  <p className="mt-1 text-sm text-text-secondary">
                    {meta.recentWeakAreas.join(', ')}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{getAssessmentScoreLabel(meta?.academicStream)}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center py-4">
              <CircularProgress label="Assessment score" value={meta?.assessmentScore ?? 0} size={120} />
              <p className="mt-4 text-center text-sm text-text-muted">
                Contributes to your placement readiness score
              </p>
            </CardContent>
          </Card>
        </div>

        {recommended && !resume.includes(recommended) && (
          <Card className="relative border-primary/40 bg-primary/5 transition-colors hover:border-primary">
            <CardContent className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <Badge className="mb-2">Recommended for you</Badge>
                <h2 className="text-xl font-bold">{recommended.title}</h2>
                <p className="mt-1 text-sm text-text-secondary">{recommended.description}</p>
                <div className="mt-3 flex gap-3 text-sm text-text-muted">
                  <span className="flex items-center gap-1">
                    <Clock className="h-4 w-4" />
                    {recommended.duration} min
                  </span>
                  <span>{questionCount(recommended)} questions</span>
                </div>
              </div>
              <Button asChild>
                <Link to={'/coding/' + recommended._id} className="after:absolute after:inset-0">
                  Review test <ChevronRight size={16} />
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}

        <div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-text-muted">Filter:</span>
            <Button
              size="sm"
              aria-pressed={categoryFilter === null}
              variant={categoryFilter === null ? 'default' : 'secondary'}
              onClick={() => setCategoryFilter(null)}
            >
              All
            </Button>
            {meta?.categories.map((cat) => (
              <Button
                key={cat.id}
                size="sm"
                aria-pressed={categoryFilter === cat.id}
                variant={categoryFilter === cat.id ? 'default' : 'secondary'}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label} ({cat.count})
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTests.map((t) => (
              <Link
                key={t._id} to={'/coding/' + t._id}
                className="glass-card p-4 transition-all hover:-translate-y-0.5 hover:border-primary/50 sm:p-6"
              >
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge className={categoryStyle(t.category)}>{t.category.toUpperCase()}</Badge>
                    {t.isPersonalized && <Badge variant="secondary">AI Generated</Badge>}
                  </div>
                  <CardTitle className="mt-2 text-lg">{t.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="line-clamp-2 text-sm text-text-muted">{t.description}</p>
                  <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-text-muted">
                    <span className="flex items-center gap-1">
                      <Clock className="h-4 w-4" />
                      {t.duration} min
                    </span>
                    <span className="flex items-center gap-1">
                      <BookOpen className="h-4 w-4" />
                      {questionCount(t)} Qs
                    </span>
                    <span className="flex items-center gap-1">
                      <Target className="h-4 w-4" />
                      {t.totalPoints} pts
                    </span>
                  </div>
                </CardContent>
              </Link>
            ))}
          </div>

          {filteredTests.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center text-text-muted">
                No assessments in this category. Try generating a personalized one.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    );
  }

  if (testLoading) return <PageSkeleton />;
  if (!test?.questions?.length) return <div>
    <Button variant="ghost" onClick={goToHub}><ArrowLeft size={16} /> All assessments</Button>
    <ErrorState message="This assessment isn’t available right now." onRetry={() => reloadTest()} />
  </div>;

  const questions = test.questions;

  if (submitResult) {
    return (
      <div className="reveal-panel mx-auto max-w-2xl space-y-6">
        <Card className="border-success/30 bg-success/5">
          <CardContent className="py-10 text-center">
            <Trophy className="mx-auto h-12 w-12 text-success" />
            <h1 ref={result} tabIndex={-1} className="mt-4 text-2xl font-bold outline-none">Assessment Complete</h1>
            <CircularProgress label="Assessment score" value={submitResult.percentage} size={110} className="mx-auto mt-6" />
            <p className="mt-2 text-lg font-semibold text-primary">
              {submitResult.score} / {submitResult.maxScore} points
            </p>
          </CardContent>
        </Card>

        {Object.keys(submitResult.topicAnalysis).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="h-4 w-4" />
                Topic breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(submitResult.topicAnalysis).map(([topic, stats]) => (
                <div key={topic}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span>{topic}</span>
                    <span>{stats.percentage}%</span>
                  </div>
                  <Progress aria-label={topic} value={stats.percentage} className="h-2" />
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {(submitResult.weakAreas.length > 0 || submitResult.recommendations.length > 0) && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Areas to improve</CardTitle>
            </CardHeader>
            <CardContent>
              {submitResult.weakAreas.length > 0 && <p className="font-semibold">{submitResult.weakAreas.join(', ')}</p>}
              {submitResult.recommendations.length > 0 && <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-text-secondary">
                {submitResult.recommendations.map((r, i) => <li key={i}>{r}</li>)}
              </ul>}
            </CardContent>
          </Card>
        )}

        <div className="flex flex-col gap-3 sm:flex-row">
          <Button variant="secondary" className="sm:flex-1" onClick={goToHub}>
            Back to assessments
          </Button>
          <Button className="sm:flex-1" onClick={() => generateMutation.mutate()} loading={generateMutation.isPending}>
            <Sparkles className="mr-2 h-4 w-4" />
            New personalized test
          </Button>
        </div>
      </div>
    );
  }

  if (!attempt) {
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Button variant="ghost" size="sm" onClick={goToHub}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          All assessments
        </Button>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap gap-2">
              {test.category !== 'personalized' && <Badge className={categoryStyle(test.category)}>{test.category.toUpperCase()}</Badge>}
              {(test.isPersonalized || test.category === 'personalized') && <Badge variant="secondary" className="gap-1">
                <Sparkles size={13} /> Personalized assessment
              </Badge>}
            </div>
            <h1 className="mt-3 text-2xl font-bold">{test.title}</h1>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="text-text-secondary">{test.description}</p>
            <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-hover px-2 py-4 text-center text-xs sm:text-sm">
              <div>
                <p className="font-bold text-primary">{test.duration}</p>
                <p className="text-text-muted">minutes</p>
              </div>
              <div>
                <p className="font-bold text-primary">{questions.length || questionCount(test)}</p>
                <p className="text-text-muted">questions</p>
              </div>
              <div>
                <p className="font-bold text-primary">{test.totalPoints}</p>
                <p className="text-text-muted">points</p>
              </div>
            </div>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-text-secondary marker:text-primary">
              <li>Use the numbered buttons to revisit a question.</li>
              <li>Your timer keeps running if you leave. Reopen this test in the same tab to resume.</li>
              <li>When time runs out, your answers lock and submit automatically on this page.</li>
            </ul>
            <Button
              className="w-full"
              size="lg"
              onClick={() => {
                const startedAt = Date.now();
                setNow(startedAt);
                updateAttempt({ attemptId: crypto.randomUUID(), startedAt, deadline: startedAt + test.duration * 60000, currentQ: 0, answers: {} });
              }}
            >
              Start Assessment
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const mins = Math.floor(timeLeft / 60);
  const secs = timeLeft % 60;
  const q = questions[currentQ];
  const unanswered = questions.length - answeredCount;
  const pending = submitMutation.isPending;

  return (
    <div className="space-y-4">
      <div className="sticky top-[72px] z-10 rounded-2xl border border-border bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-base! font-bold sm:text-lg!" title={test.title}>{test.title}</h1>
            <span className="text-sm text-text-muted">Question {currentQ + 1} of {questions.length}</span>
          </div>
          <Badge variant={timeLeft < 60 ? 'error' : 'default'} className="shrink-0 text-base tabular-nums">
            <Clock className="mr-1 size-4" />
            <span className="sr-only">Time left </span>{mins}:{secs.toString().padStart(2, '0')}
          </Badge>
        </div>
        <div className="mt-2 flex items-center gap-3">
          <Progress aria-label="Assessment progress" value={progressPct} className="flex-1" />
          <span className="text-xs text-text-muted">{answeredCount} of {questions.length} answered</span>
        </div>
      </div>

      {!canRestore && <p role="alert" className="rounded-xl bg-warning/10 p-4 text-sm text-warning">
        This browser could not save your progress. Stay on this page until your result appears.
      </p>}
      {attempt.submittedAt && <Card ref={deliveryStatus} tabIndex={-1} className="flex scroll-mt-28 flex-wrap items-center justify-between gap-3 border-primary/40">
        <div className="min-w-0 flex-1 basis-52">
          <h2 role="status" className="font-bold">
            {pending ? 'Submitting your answers…' : 'Submission not yet confirmed'}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">{pending ? 'Your answers are locked.' :
            'Your answers are locked. Retry to retrieve your result or finish submitting the same attempt.'}</p>
          {submitMutation.isError && <p role="alert" className="mt-2 text-sm text-error">{getErrorMessage(submitMutation.error)}</p>}
        </div>
        {!pending && <Button onClick={submit}>Retry submission</Button>}
      </Card>}
      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="h-fit lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Jump to question</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {questions.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={'Question ' + (idx + 1) + (answers[item.id]?.trim() ? ' answered' : ' unanswered')}
                  aria-current={idx === currentQ ? 'step' : undefined}
                  onClick={() => updateAttempt({ ...attempt, currentQ: idx })}
                  className={`flex size-10 scroll-mt-28 items-center justify-center rounded-lg text-sm font-medium transition-colors ${
                    currentQ === idx
                      ? 'bg-action text-white'
                      : answers[item.id]?.trim()
                        ? 'bg-success/10 text-success'
                        : 'bg-surface-hover text-text-muted hover:bg-surface'
                  }`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-3">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{q.difficulty}</Badge>
                <Badge variant="secondary">{q.topic}</Badge>
                <Badge variant="secondary">{q.points} pts</Badge>
              </div>
              <CardTitle ref={question} id="question-title" tabIndex={-1} className="mt-2 scroll-mt-44 text-lg leading-relaxed outline-none">
                <span className="sr-only">Question {currentQ + 1} of {questions.length}. </span>{q.question}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {q.options?.length ? (
                <div role="radiogroup" aria-labelledby="question-title" className="space-y-2">
                  {q.options.map((opt) => (
                    <label
                      key={opt}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors ${
                        answers[q.id] === opt
                          ? 'border-primary bg-primary/10'
                          : 'border-border hover:bg-surface-hover'
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={opt}
                        checked={answers[q.id] === opt}
                        disabled={locked} onChange={() => answerQuestion(q.id, opt, Date.now())}
                        className="size-4 shrink-0 scroll-mt-32 accent-action"
                      />
                      <span className="text-sm">{opt}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <textarea
                  className="min-h-[140px] w-full scroll-mt-32 rounded-xl border border-border bg-surface p-4 text-sm"
                  aria-label="Your answer" aria-describedby="question-title" placeholder="Type your answer…"
                  value={answers[q.id] ?? ''}
                  readOnly={locked} maxLength={2000} onChange={e => answerQuestion(q.id, e.target.value, Date.now())}
                />
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              disabled={currentQ === 0}
              onClick={() => updateAttempt({ ...attempt, currentQ: currentQ - 1 })}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={currentQ >= questions.length - 1}
              onClick={() => updateAttempt({ ...attempt, currentQ: currentQ + 1 })}
            >
              Next
            </Button>
            {!attempt.submittedAt && <Button
              className="w-full px-4 sm:ml-auto sm:w-auto"
              size="lg"
              onClick={() => !locked && unanswered ? setConfirming(true) : submit()}
            >
              <CheckCircle2 size={17} /> Submit assessment
            </Button>}
          </div>
        </div>
      </div>
      <Dialog.Root open={confirming} onOpenChange={setConfirming}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(92vw,420px)] -translate-1/2 rounded-card bg-surface p-5">
            <Dialog.Title className="text-xl font-bold">Submit with {unanswered} unanswered?</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-relaxed text-text-secondary">
              Unanswered questions receive zero points. You can review them while the timer is running.
            </Dialog.Description>
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <Button onClick={() => {
                setConfirming(false);
                updateAttempt({ ...attempt, currentQ: questions.findIndex(item => !answers[item.id]?.trim()) });
                requestAnimationFrame(() => question.current?.focus());
              }}>Review unanswered</Button>
              <Button variant="secondary" onClick={submit}>Submit anyway</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
