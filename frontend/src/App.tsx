import { Component, lazy, Suspense, useLayoutEffect, type ReactNode } from 'react';
import { preload } from 'react-dom';
import { BrowserRouter, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/store';

const LandingPage = lazy(() => import('@/pages/LandingPage'));
const AccountApp = lazy(() => import('@/AccountApp'));

const routeTitles: Record<string, string> = {
  dashboard: 'Dashboard', login: 'Sign in', register: 'Create account', 'verify-email': 'Verify email',
  'forgot-password': 'Forgot password', 'reset-password': 'Reset password',
  onboarding: 'Set up your profile', 'career-chat': 'Career Copilot', jobs: 'Job search',
  'resume-builder': 'Resume Builder', 'resume-analyzer': 'Resume Analyzer', 'ai-interview': 'AI Interview',
  interview: 'Screening interview', coding: 'Assessments', 'skill-gap': 'Skill Gap', roadmap: 'Roadmap',
  linkedin: 'LinkedIn Analyzer', applications: 'Applications', reports: 'Progress & reports',
  profile: 'Profile', notifications: 'Notifications', 'placement-cell': 'Placement Cell',
};

function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const title = pathname.startsWith('/placement-cell/students/') ? 'Student overview'
      : pathname.startsWith('/jobs/') ? 'Job details' : routeTitles[pathname.split('/')[1]];
    document.title = title ? title + ' · CareerOS' : 'CareerOS — Placement Copilot';
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return null;
}

// A broken route bundle (for example after a release) should never leave a blank tab.
// Reload only on request so we don't silently discard a student's work.
class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <img src="/favicon.svg" width="44" height="44" alt="CareerOS" />
      <h1 className="text-2xl font-bold">This page couldn’t load</h1>
      <p className="text-text-secondary" role="alert">Check your connection and reload the page. Unsaved changes may be lost.</p>
      <div className="flex flex-wrap items-center gap-5">
        <button type="button" className="min-h-12 rounded-xl bg-action px-5 font-bold text-white"
          onClick={() => window.location.reload()}>Reload page</button>
        <a className="font-semibold text-primary" href="/">Go home</a>
      </div>
    </main>;
  }
}

function Site() {
  const { pathname } = useLocation();
  const authenticated = useAuthStore(s => s.isAuthenticated);
  const landing = pathname === '/' && !authenticated;
  if (landing) preload('/sky.webp', { as: 'image', fetchPriority: 'high' });
  return <>
    <ScrollToTop />
    <PageBoundary>
      <Suspense fallback={<div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading CareerOS">
        <img src="/favicon.svg" width="48" height="48" className="animate-pulse" alt="" />
      </div>}>
        {landing ? <LandingPage /> : <AccountApp />}
      </Suspense>
    </PageBoundary>
  </>;
}

export default function App() {
  return <BrowserRouter><Site /></BrowserRouter>;
}
