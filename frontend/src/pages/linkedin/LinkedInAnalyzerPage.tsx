import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ClipboardList, PencilLine, Sparkles } from 'lucide-react';
import { linkedinApi } from '@/services/endpoints';
import { getErrorMessage } from '@/services/api';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CircularProgress } from '@/components/ui/motion';
import { Progress } from '@/components/ui/progress';
import { PageHeading } from '@/components/ui/page-heading';
import { useAuthStore } from '@/store';

const sections = [
  ['headline', 'Headline', 'Your target role and strongest skills'],
  ['about', 'About', 'A short introduction and career goals'],
  ['experience', 'Experience', 'Internships, responsibilities and results'],
  ['projects', 'Projects', 'What you built and how it helped'],
  ['skills', 'Skills', 'Tools, methods and technologies'],
] as const;
type Section = typeof sections[number][0];
type Analysis = { profileScore: number; overallSuggestions: string[] } & Record<Section, { score: number; suggestions: string[] }>;

function profileUrl(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && /(^|\.)linkedin\.com$/i.test(url.hostname)
      && !url.username && !url.password && /^\/in\/[^/]+\/?$/i.test(url.pathname);
  } catch { return false; }
}

function Review({ analysis, edit }: { analysis: Analysis; edit: () => void }) {
  const [checked, setChecked] = useState<string[]>([]);
  const ranked = [...sections].sort(([a], [b]) => analysis[a].score - analysis[b].score);
  const count = sections.reduce((sum, [key]) => sum + analysis[key].suggestions.length, 0);
  const [first, name] = ranked[0];
  return <div className="space-y-5">
    <Card className="grid items-center gap-5 sm:grid-cols-[auto_1fr] lg:grid-cols-[auto_1fr_auto]">
      <CircularProgress label="LinkedIn profile score" value={analysis.profileScore} size={104} />
      <div>
        <p className="text-xs font-bold tracking-widest text-primary uppercase">Profile score</p>
        <h2 className="mt-1 text-2xl font-bold">{analysis[first].score === 100 ? 'Review your sections' : 'Start with your ' + name.toLowerCase() + ' section'}</h2>
        <ul className="mt-2 space-y-1 text-sm leading-relaxed text-text-secondary">
          {analysis.overallSuggestions.map((item, i) => <li key={i}>{item}</li>)}
        </ul>
      </div>
      <Button variant="secondary" onClick={edit} className="rounded-full"><PencilLine size={16} /> Edit profile text</Button>
    </Card>
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_310px]">
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Section feedback</h2>
        {ranked.map(([key, title], index) => <details key={key} className="glass-card group" open={index === 0}>
          <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-card px-4 font-semibold sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="flex-1">{title}</span>
            <Progress value={analysis[key].score} aria-label={title + ' score'} className="w-[27%] sm:w-[42%]" />
            <span className="w-12 text-right text-sm tabular-nums">{analysis[key].score}%</span>
            <ChevronDown size={18} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mx-4 space-y-3 border-t border-border py-4 sm:mx-5">
            {analysis[key].suggestions.length === 0 && <p className="text-sm text-text-muted">No changes suggested.</p>}
            {analysis[key].suggestions.map((suggestion, i) => {
              const id = key + i;
              return <label key={id} className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-text-secondary">
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-action" checked={checked.includes(id)}
                  onChange={e => setChecked(e.target.checked ? [...checked, id] : checked.filter(item => item !== id))} />
                <span className={checked.includes(id) ? 'text-text-muted line-through' : ''}>{suggestion}</span>
              </label>;
            })}
          </div>
        </details>)}
      </section>
      <Card className="space-y-4 xl:mt-10">
        <h2 className="flex items-center gap-2 text-lg font-bold"><ClipboardList size={19} className="text-primary" /> Your checklist</h2>
        <p role="status" className="text-sm font-semibold">{count ? checked.length + ' of ' + count + ' changes made' : 'No suggested changes'}</p>
        {count > 0 && <Progress aria-label="Changes made" value={100 * checked.length / count} />}
        <p className="text-sm leading-relaxed text-text-muted">Update your profile on LinkedIn and check off changes here. Checkmarks last until you close this review.</p>
        <Link to="/reports" className="inline-flex items-center gap-2 text-sm font-bold text-primary">View saved feedback <ArrowUpRight size={16} /></Link>
      </Card>
    </div>
  </div>;
}

export default function LinkedInAnalyzerPage() {
  const client = useQueryClient();
  const saved = useAuthStore(s => s.profile?.linkedinUrl);
  const [url, setUrl] = useState<string>();
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  const linkedinUrl = (url ?? saved ?? '').trim();
  const profileContent = text.trim();
  const valid = profileUrl(linkedinUrl);
  function focusHeading() {
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  }
  const analysis = useMutation({
    mutationFn: async (): Promise<Analysis> => (await linkedinApi.analyze({ linkedinUrl, profileContent })).data.data,
    onSuccess: () => {
      for (const key of ['analytics', 'reports', 'dashboard']) void client.invalidateQueries({ queryKey: [key] });
      focusHeading();
    },
  });
  return <div className="space-y-6">
    <div ref={heading} tabIndex={-1} className="outline-none">
      <PageHeading title="LinkedIn Analyzer" description={analysis.data ? 'Your feedback is saved in Progress & reports.' : 'Find out what recruiters can learn from your profile and where to add detail.'} />
    </div>
    {analysis.data ? <Review analysis={analysis.data} edit={() => { analysis.reset(); focusHeading(); }} /> :
    <div className="grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]">
      <Card>
        <form className="space-y-5" onSubmit={e => {
          e.preventDefault();
          if (valid && profileContent.length >= 50 && text.length <= 3000 && !analysis.isPending) analysis.mutate();
        }}>
          <h2 className="text-xl font-bold">Your profile</h2>
          <Input label="LinkedIn profile URL" type="url" autoComplete="url" required
            value={url ?? saved ?? ''} onBlur={() => setTouched(true)} onChange={e => setUrl(e.target.value)}
            error={touched && !valid ? 'Enter a profile link such as https://www.linkedin.com/in/your-name' : undefined}
            placeholder="https://linkedin.com/in/…" disabled={analysis.isPending} />
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
              <label htmlFor="profile-content" className="text-sm font-semibold text-text-secondary">Profile text</label>
              <span className="text-xs text-text-muted tabular-nums">{text.length.toLocaleString()} / 3,000</span>
            </div>
            <textarea className="block min-h-64 w-full rounded-xl border border-border bg-surface p-4 text-[15px] leading-relaxed"
              id="profile-content" rows={9} required aria-describedby="paste-hint" aria-invalid={text.length > 3000}
              value={text} onChange={e => setText(e.target.value)} readOnly={analysis.isPending}
              placeholder="Paste your headline, About section and highlights from your work or projects…" />
            <p id="paste-hint" className={'mt-2 text-sm ' + (text.length > 3000 ? 'text-error' : 'text-text-muted')}>
              {text.length > 3000 ? 'Remove ' + (text.length - 3000) + ' characters to fit the analysis limit.' :
                profileContent.length < 50 ? 'Add at least ' + (50 - profileContent.length) + ' more characters.' : 'The analysis uses only the text you paste here.'}
            </p>
          </div>
          {analysis.isError && <p role="alert" className="text-sm text-error">{getErrorMessage(analysis.error)}</p>}
          {analysis.isPending && <p role="status" className="text-sm text-primary">Reviewing five profile sections…</p>}
          <div className="flex flex-wrap items-center gap-4">
            <Button className="rounded-full" type="submit" loading={analysis.isPending}
              disabled={!valid || profileContent.length < 50 || text.length > 3000}>
              <Sparkles size={17} /> Analyze profile <ArrowRight size={16} />
            </Button>
            <span className="flex items-center gap-1 text-xs text-text-muted"><Check size={15} /> Saves feedback to reports</span>
          </div>
        </form>
      </Card>
      <Card className="p-0 sm:p-0">
        <div aria-hidden className="relative h-24 overflow-hidden rounded-t-card bg-[#d9ecff]">
          <div className="absolute inset-0 bg-[url(/sky.webp)] bg-[length:auto_180%] bg-[right_35%] bg-no-repeat [mask-image:linear-gradient(to_left,black_min(60%,200px),transparent_min(100%,306px))]" />
        </div>
        <div className="relative -mt-8 px-5 pb-6 sm:px-6">
          <span aria-hidden className="grid size-16 place-items-center rounded-[20px] border-4 border-surface bg-[#0866be] text-4xl font-extrabold tracking-tighter text-white">in</span>
          <h2 className="mt-4 text-lg font-bold">What to include</h2>
          <p className="mt-1 text-sm leading-relaxed text-text-muted">Copy the most relevant details from each section. Leave out private contact information.</p>
          <ol className="mt-4 space-y-4">
            {sections.map(([key, name, hint], i) => <li key={key} className="flex items-start gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">{i + 1}</span>
              <div><strong className="text-sm">{name}</strong><p className="text-[13px] leading-5 text-text-muted">{hint}</p></div>
            </li>)}
          </ol>
        </div>
      </Card>
    </div>}
  </div>;
}
