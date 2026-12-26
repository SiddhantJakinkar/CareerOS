import { useState } from 'react';
import { Bookmark, Check } from 'lucide-react';

const stages = ['Applied', 'Interview', 'Offer'];

export function ResumeExample() {
  const [improved, setImproved] = useState(false);
  return <>
    <strong>Project experience</strong>
    <p aria-live="polite">{improved
      ? '“Built a React dashboard for 120 club members, cutting event check-in time by 40%.”'
      : '“Worked on a website for my college club.”'}</p>
    <p className="text-sm">Name the tools you used and show the impact with numbers you can verify.</p>
    <button onClick={() => setImproved(!improved)}>{improved ? 'See original' : 'See improved version'}</button>
  </>;
}

export function InterviewExample() {
  const [hint, setHint] = useState(false);
  return <>
    <strong>Frontend interview</strong>
    <p>“How would you find out why a page is slow on a mobile connection?”</p>
    {hint && <p className="text-sm">Try throttling the network in DevTools. Look for slow requests, then explain how you would measure the effect of a fix.</p>}
    <button aria-expanded={hint} onClick={() => setHint(!hint)}>{hint ? 'Hide hint' : 'Show a hint'}</button>
  </>;
}

export function JobExample() {
  const [saved, setSaved] = useState(false);
  return <>
    <strong>Frontend developer intern</strong>
    <p>Bengaluru · Hybrid · 6 months</p>
    <div className="flex flex-wrap gap-2 text-sm">
      {['React', 'TypeScript', 'CSS'].map(skill => <span key={skill} className="rounded-lg bg-white/90 px-3 py-1">{skill}</span>)}
    </div>
    <button aria-pressed={saved} onClick={() => setSaved(!saved)}>
      {saved ? <Check size={16} /> : <Bookmark size={16} />} {saved ? 'Job saved' : 'Save job'}
    </button>
  </>;
}

export function RoadmapExample() {
  const [done, setDone] = useState([true, false, false]);
  return <>
    <strong>Learn React · {done.filter(Boolean).length} of 3</strong>
    {['Build a reusable component', 'Add state to a form', 'Fetch data from an API'].map((title, i) =>
      <label key={title} className="flex cursor-pointer items-center gap-3">
        <input type="checkbox" className="size-5 accent-action" checked={done[i]}
          onChange={() => setDone(done.map((value, j) => i === j ? !value : value))} />
        <span className={done[i] ? 'line-through' : ''}>{title}</span>
      </label>)}
  </>;
}

export function QuizExample() {
  const [choice, setChoice] = useState('');
  return <>
    <strong>Aptitude practice</strong>
    <p>After a 20% discount, a book costs ₹400. What was its original price?</p>
    <div className="flex flex-wrap gap-2">
      {['480', '500', '520'].map(value => <button key={value} aria-pressed={choice === value}
        onClick={() => setChoice(value)}>₹{value}</button>)}
    </div>
    <p aria-live="polite" className="text-sm">{choice && (choice === '500' ? 'Correct! 80% of ₹500 is ₹400.' : 'Try again. Divide ₹400 by 0.8.')}</p>
  </>;
}

export function TrackerExample() {
  const [stage, setStage] = useState(0);
  return <>
    <strong>Frontend developer intern</strong>
    <p>Update your application stage</p>
    <div className="flex flex-wrap gap-2">
      {stages.map((name, i) => <button key={name} aria-pressed={stage === i} onClick={() => setStage(i)}>{name}</button>)}
    </div>
    <p aria-live="polite" className="text-sm">{['Schedule a follow-up.', 'Prepare for your interview.', 'Review your offer letter.'][stage]}</p>
  </>;
}
