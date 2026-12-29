import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Lightbulb, Send } from 'lucide-react';
import { useInterviewRefresh } from '@/hooks/useInterviewRefresh';
import { interviewApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CircularProgress } from '@/components/ui/motion';
import { Progress } from '@/components/ui/progress';
import { PageSkeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/empty-state';
import { VoiceInterviewMode } from './VoiceInterviewMode';
import type { InterviewReview, PracticeAnswer } from '@/types';

function Feedback({ evaluation }: Pick<PracticeAnswer, 'evaluation'>) {
  return <div className="space-y-4 text-sm leading-relaxed text-text-secondary">
    <p>{evaluation.feedback}</p>
    {evaluation.strengths?.length > 0 && <div>
      <p className="flex items-center gap-2 font-bold text-success"><CheckCircle2 size={16} /> What worked</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">{evaluation.strengths.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>}
    {evaluation.improvements?.length > 0 && <div>
      <p className="flex items-center gap-2 font-bold text-primary"><Lightbulb size={16} /> Try next time</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">{evaluation.improvements.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>}
  </div>;
}

function Answers({ answers }: Pick<InterviewReview, 'answers'>) {
  if (!answers.length) return null;
  return <Card>
    <h2 className="mb-3 text-xl font-bold">Review your answers</h2>
    {answers.map(({ question, answer, transcript, evaluation, questionIndex }) =>
      <details className="group border-t border-border" key={questionIndex}>
        <summary className="flex cursor-pointer list-none items-center gap-3 py-4 text-sm font-semibold hover:text-primary [&::-webkit-details-marker]:hidden">
          <span className="text-text-muted">{questionIndex + 1}.</span>
          <span className="min-w-0 flex-1">{question}</span>
          <strong className="text-primary">{evaluation.score}%</strong>
          <ChevronDown size={17} className="shrink-0 group-open:rotate-180" />
        </summary>
        <div className="mb-4 space-y-4">
          <p className="rounded-xl bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap text-text-secondary">{transcript || answer}</p>
          <Feedback evaluation={evaluation} />
        </div>
      </details>)}
  </Card>;
}

function Breakdown({ interview }: Pick<InterviewReview, 'interview'>) {
  const recordedVideo = interview.type === 'video' && !interview.questions.length;
  const metrics = Object.entries(interview.metrics).filter(([key]) =>
    !recordedVideo || ['communication', 'clarity', 'confidence', 'structure'].includes(key));
  return <Card>
    <h2 className="mb-4 font-bold">Performance by area</h2>
    <div className="space-y-4">
      {metrics.map(([key, score]) => <div key={key}>
        <div className="mb-1.5 flex justify-between gap-3 text-sm">
          <span className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</span><strong>{score}%</strong>
        </div>
        <Progress aria-label={key.replace(/([A-Z])/g, ' $1')} value={score} className="h-1.5" />
      </div>)}
    </div>
  </Card>;
}

function Question({ interview, answers }: InterviewReview) {
  const client = useQueryClient();
  const refresh = useInterviewRefresh();
  const [answer, setAnswer] = useState('');
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [useGemini, setUseGemini] = useState(false);
  const [review, setReview] = useState(false);
  const index = interview.currentQuestionIndex;
  const current = interview.questions[index];
  const previous = answers.at(-1);
  const voice = interview.type === 'voice';
  const submit = useMutation({
    mutationFn: async (text: string): Promise<InterviewReview> => {
      try {
        const { data } = (await interviewApi.answer(interview._id, text, index)).data;
        const entry = { question: current, questionIndex: index, answer: text, evaluation: data.evaluation };
        return { interview: data.interview, answers: [...answers, entry] };
      } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status && status < 500 && status !== 409 && status !== 408) throw error;
        // The server may already have saved this exact answer. Keep a conflicting draft for the student.
        const saved: InterviewReview | undefined = await interviewApi.getReport(interview._id)
          .then(res => res.data.data).catch(() => undefined);
        if (saved && saved.interview.currentQuestionIndex > index &&
            saved.answers.some(item => item.questionIndex === index && item.answer.trim() === text)) return saved;
        throw error;
      }
    },
    onSuccess(data) {
      client.setQueryData<InterviewReview>(['practice', interview._id], data);
      setAnswer('');
      setReview(true);
      if (data.interview.status === 'completed') refresh();
      else void client.invalidateQueries({ queryKey: ['interviews'] });
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
  });
  const stale = isAxiosError(submit.error) && submit.error.response?.status === 409;
  if (review && previous) return <div className="grid items-start gap-5 xl:grid-cols-[1.8fr_1fr]">
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Feedback for answer {index}</h2>
        <strong className="text-2xl text-primary">{previous.evaluation.score}%</strong>
      </div>
      <p className="font-medium">{previous.question}</p>
      <blockquote className="rounded-xl bg-background p-4 text-sm leading-relaxed whitespace-pre-wrap">{previous.answer}</blockquote>
      <Feedback evaluation={previous.evaluation} />
      <Button className="rounded-full" onClick={() => setReview(false)}>Next question <ArrowRight size={16} /></Button>
    </Card>
    <Breakdown interview={interview} />
  </div>;
  return <div className="space-y-5">
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-bold text-primary">Question {index + 1} of {interview.questions.length}</span>
        <span className="text-text-muted">{index} submitted</span>
      </div>
      <Progress aria-label="Interview progress" value={index / interview.questions.length * 100} className="h-1.5" />
      <h2 className="max-w-3xl text-xl leading-snug font-bold sm:text-2xl">{current}</h2>
      <fieldset className="min-w-0" disabled={submit.isPending}>
        {voice && !stale && <VoiceInterviewMode key={index} question={current} useGemini={useGemini} setUseGemini={setUseGemini}
          busy={recordingBusy} setBusy={setRecordingBusy}
          onTranscript={text => setAnswer(prev => (prev ? prev + ' ' : '') + text)} />}
        <label className="text-sm font-semibold" htmlFor="answer">Your answer</label>
        <textarea id="answer" readOnly={stale} value={answer} onChange={e => setAnswer(e.target.value)} maxLength={15000} rows={7}
          placeholder="Explain your thinking and include a specific example."
          className="mt-2 block w-full resize-y rounded-2xl border border-border bg-background p-4 text-base leading-relaxed text-text-primary" />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-text-muted">{answer.trim() ? answer.trim().split(/\s+/).length : 0} words · Saved on submission</span>
          <Button className="rounded-full" disabled={!answer.trim() || recordingBusy || stale} loading={submit.isPending}
            onClick={() => submit.mutate(answer.trim())}><Send size={16} /> Submit answer</Button>
        </div>
      </fieldset>
      {submit.isError && !stale && <p role="alert" className="text-sm text-warning">
        {getErrorMessage(submit.error)} Your draft is still here. You can try submitting it again.
      </p>}
      {stale && <div role="alert" className="rounded-xl bg-warning/10 p-4 text-sm text-warning">
        Another submission was saved. Copy any text you want to keep before reloading.
        <button className="ml-2 font-semibold underline" onClick={() => window.location.reload()}>Reload session</button>
      </div>}
    </Card>
    <Answers answers={answers} />
  </div>;
}

export function PracticeSession({ id }: { id: string }) {
  const session = useQuery({
    queryKey: ['practice', id],
    queryFn: async () => (await interviewApi.getReport(id)).data.data as InterviewReview,
    refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false,
  });
  const back = <Link to="/ai-interview" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
    <ArrowLeft size={16} /> All interviews
  </Link>;
  if (session.isLoading) return <PageSkeleton />;
  if (!session.data) return <div>{back}<ErrorState message="Couldn’t open this interview." onRetry={() => session.refetch()} /></div>;
  const { interview, answers } = session.data;
  const complete = interview.status === 'completed';
  const role = interview.liveMeta;
  const mode = interview.type === 'mock' ? 'text' : interview.type === 'voice' ? 'voice' : 'video';
  const restart = '/ai-interview?mode=' + mode + (role?.jobId ? '&jobId=' + role.jobId : '');
  const title = role?.jobTitle || interview.domain.replaceAll('_', ' ').toUpperCase();
  return <div className="mx-auto max-w-5xl space-y-5">
    {back}
    <div>
      <h1 className="text-3xl font-bold">{complete ? 'Interview review' : title}</h1>
      <p className="text-text-muted">{[complete && title, role?.companyName, mode[0].toUpperCase() + mode.slice(1) + ' interview'].filter(Boolean).join(' · ')}</p>
    </div>
    {complete ? <>
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card className="space-y-5">
          <div className="flex flex-wrap items-center gap-5">
            <CircularProgress label="Interview score" size={98} value={interview.overallScore} />
            <div><h2 className="text-xl font-bold">Overall score</h2>
              <p className="text-sm text-text-muted">{answers.length ? answers.length + ' questions reviewed' : 'Recorded video review'}</p></div>
          </div>
          <p className="text-sm leading-relaxed text-text-secondary">{interview.feedback}</p>
          {!!interview.suggestions?.length && <p className="rounded-xl bg-primary/5 p-4 text-sm leading-relaxed">
            <strong className="mb-1 block text-primary">Practice next</strong>{interview.suggestions[0]}</p>}
          <div className="flex flex-wrap gap-2">
            <Button asChild className="rounded-full"><Link to={restart}>Practice again <ArrowRight size={15} /></Link></Button>
            <Button asChild variant="secondary" className="rounded-full"><Link to="/reports">View reports</Link></Button>
          </div>
        </Card>
        <Breakdown interview={interview} />
      </div>
      <Answers answers={answers} />
    </> : interview.status === 'in_progress' && ['mock', 'voice'].includes(interview.type)
      ? <Question key={id} {...session.data} />
      : <Card>This round can’t be resumed. <Link className="font-semibold text-primary" to={restart}>Set up another interview</Link></Card>}
  </div>;
}
