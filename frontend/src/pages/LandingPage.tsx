import { useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, GraduationCap, Menu as MenuIcon, Play, Plus, Sparkles } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { useAuthStore } from '@/store';
import { ToolArt } from '@/components/ToolArt';
import { ToolPreview } from './ToolPreview';
import { tools } from './placementTools';
import './landing.css';

const pages = [
  ['How it works', '#how-it-works'],
  ['For colleges', '#colleges'],
  ['FAQs', '#faq'],
];

function Navigation({ preview }: { preview: (index: number) => void }) {
  return (
    <header className="flight-wrap flight-nav">
      <Brand />
      <nav aria-label="Main" className="flight-links">
        <Menu.Root>
          <Menu.Trigger>Features <ChevronDown size={15} /></Menu.Trigger>
          <Menu.Content className="flight-menu" sideOffset={16} align="start">
            {tools.map((tool, i) => <Menu.Item key={tool.name} onSelect={() => preview(i)}>
              <ToolArt index={i} /> {tool.name}
            </Menu.Item>)}
          </Menu.Content>
        </Menu.Root>
        {pages.map(([name, href]) => <a key={href} href={href}>{name}</a>)}
      </nav>
      <div className="flight-actions">
        <Link to="/login">Sign in</Link>
        <Link to="/register" className="flight-button dark-ink">Get started <ArrowUpRight size={17} /></Link>
        <Menu.Root>
          <Menu.Trigger aria-label="Open menu" className="mobile-toggle"><MenuIcon size={23} /></Menu.Trigger>
          <Menu.Content className="flight-menu" align="end" sideOffset={12}>
            {[['Features', '#features'], ...pages].map(([name, href]) =>
              <Menu.Item key={href} asChild><a href={href}>{name}</a></Menu.Item>)}
            <Menu.Item asChild><Link to="/register">Get started <ArrowUpRight size={16} /></Link></Menu.Item>
          </Menu.Content>
        </Menu.Root>
      </div>
    </header>
  );
}

function Toolkit({ preview }: { preview: (index: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [limits, setLimits] = useState({ start: true, end: false });

  function slide(direction: number) {
    const row = track.current;
    if (!row) return;
    const distance = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    row.scrollBy({ left: distance * direction });
  }

  return (
    <section id="features" className="flight-wrap toolkit" aria-labelledby="tool-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="tool-heading">Your placement toolkit</h2>
        <div className="flex gap-2.5">
          <button className="circle-control" aria-label="Previous tools" disabled={limits.start} onClick={() => slide(-1)}><ArrowLeft size={19} /></button>
          <button className="circle-control" aria-label="Next tools" disabled={limits.end} onClick={() => slide(1)}><ArrowRight size={19} /></button>
        </div>
      </div>
      <div className="tool-row" ref={track} onScroll={({ currentTarget: row }) => {
        setLimits({ start: row.scrollLeft <= 1, end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 1 });
      }}>
        {tools.map(({ name, copy, color }, i) =>
          <button key={name} className="tool-card" style={{ backgroundColor: color }} onClick={() => preview(i)} aria-haspopup="dialog">
            <span className="tool-link"><ArrowUpRight size={19} /></span>
            <ToolArt index={i} />
            <strong>{name}</strong>
            <span>{copy}</span>
          </button>)}
      </div>
    </section>
  );
}

const steps = [
  { name: 'Sharpen your resume', copy: 'Add your skills and upload your resume. Use the feedback to make each project count.', index: 0 },
  { name: 'Find the right roles', copy: 'Explore internships and jobs based on your profile, then save the ones you want to pursue.', index: 2 },
  { name: 'Practice for your interview', copy: 'Choose a role, answer mock interview questions and see where you can improve.', index: 1 },
];

function HowItWorks() {
  const [active, setActive] = useState(0);
  const { Example, name, color } = tools[steps[active].index];
  return (
    <section id="how-it-works" className="flight-wrap flight-guide">
      <div>
        <h2>How it works</h2>
        {steps.map(({ name, copy }, i) => <div key={name} className="guide-step">
          <button onClick={() => setActive(i)} aria-expanded={active === i} aria-controls={'step-' + i}>
            <span>0{i + 1}</span>{name}<ArrowRight size={19} />
          </button>
          <p hidden={i !== active} id={'step-' + i}>{copy}</p>
        </div>)}
      </div>
      <div className="guide-example" style={{ backgroundColor: color }}>
        <div className="tool-example bg-white">
          <div className="flex items-center gap-2 text-sm font-medium text-text-muted">
            <ToolArt index={steps[active].index} /> {name} · Example
          </div>
          <Example />
        </div>
      </div>
    </section>
  );
}

const questions = [
  ['Who is CareerOS for?', 'CareerOS helps students and recent graduates in India prepare for campus placements, internships and their first full-time roles. You can get started independently of your college.'],
  ['What do I need to start?', 'Create an account with your name, email and password. Add your academic stream, skills and career interests to personalize your dashboard. You can upload a resume later.'],
  ['What does an ATS score mean?', 'An applicant tracking system (ATS) helps recruiters process resumes. Your score highlights areas to review, such as missing skills or unclear experience. It cannot predict a hiring decision.'],
  ['Can I practice for a specific job?', 'Yes. Open a job listing to practice for that role, or start a mock interview from the interview page.'],
  ['Where can I track my progress?', 'Your dashboard brings together resume feedback, assessment scores and interview performance. Open Applications to keep track of individual roles.'],
];

export default function LandingPage() {
  const { isAuthenticated, user } = useAuthStore();
  const [demo, setDemo] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const preview = (index: number) => {
    const active = document.activeElement;
    opener.current = active?.getAttribute('role') === 'menuitem'
      ? document.querySelector('.flight-links button')
      : active instanceof HTMLElement ? active : null;
    setDemo(index);
  };

  if (isAuthenticated) {
    return <Navigate to={user?.onboardingCompleted ? '/dashboard' : '/onboarding'} replace />;
  }

  return (
    <div className="public-page landing">
      <div className="flight-hero">
        <Navigation preview={preview} />
        <div className="flight-wrap flight-copy">
          <span className="flight-badge"><Sparkles size={16} /> AI-powered placement copilot</span>
          <h1>Your career,<br />ready for <em>takeoff.</em></h1>
          <p>Build a stronger resume, practice interviews, and discover jobs that match your skills. All in one place.</p>
          <div className="hero-actions">
            <Link to="/register" className="flight-button">Get started free <ArrowRight size={19} /></Link>
            <button className="flight-button watch" onClick={() => preview(0)} aria-haspopup="dialog">
              <Play size={16} fill="currentColor" /> View demo
            </button>
          </div>
        </div>
      </div>
      <main>
        <Toolkit preview={preview} />
        <HowItWorks />
        <section className="flight-wrap college-block" id="colleges">
          <div>
            <div className="mb-5 flex items-center gap-2 text-sm font-medium text-blue-200"><GraduationCap size={22} /> For colleges</div>
            <h2>Support your students<br />through placement season.</h2>
            <p>Use the placement cell dashboard to follow student readiness, spot skill gaps and plan the next coaching session.</p>
            <Link to="/login" className="flight-button">Counselor sign in <ArrowUpRight size={18} /></Link>
          </div>
          <div className="college-chart">
            <p className="mb-5 flex items-center justify-between gap-3 font-bold">Student readiness <span className="text-xs font-medium text-blue-200">Sample</span></p>
            {['Resume', 'Assessment', 'Interview'].map((label, i) => {
              const value = [84, 72, 65][i] + '%';
              return <div key={label}>
                <div className="mb-2 flex justify-between text-sm"><span>{label}</span>{value}</div>
                <div className="h-2 rounded-full bg-white/15"><div className="h-full rounded-full bg-blue-300" style={{ width: value }} /></div>
              </div>;
            })}
          </div>
        </section>
        <section className="flight-wrap flight-faq" id="faq">
          <h2>Frequently asked<br /> questions</h2>
          <div>
            {questions.map(([q, a]) => <details key={q}>
              <summary>{q}<Plus size={18} /></summary>
              <p>{a}</p>
            </details>)}
          </div>
        </section>
      </main>
      <footer>
        <div className="flight-wrap">
          <Brand />
          <a href="#features">Features</a>
          <Link to="/login">Sign in</Link>
          <Link to="/register" className="flight-button">Get started <ArrowRight size={16} /></Link>
        </div>
      </footer>
      <ToolPreview index={demo} onChange={setDemo} onClose={() => opener.current?.focus({ preventScroll: true })} />
    </div>
  );
}
