import { lazy, Suspense, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore, useUIStore } from '@/store';
import { Toaster } from 'sonner';
import { ProtectedRoute, AuthRoute, OnboardingRoute } from '@/components/layout/ProtectedRoute';
import { AuthBootstrap } from '@/components/layout/AuthBootstrap';
import { CounselorRoute } from '@/components/layout/CounselorRoute';
import { PageSkeleton } from '@/components/ui/skeleton';

const AppLayout = lazy(() => import('@/components/layout/AppLayout').then(({ AppLayout }) => ({ default: AppLayout })));
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('@/pages/auth/VerifyEmailPage'));
const OnboardingPage = lazy(() => import('@/pages/onboarding/OnboardingPage'));
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage'));
const JobSearchPage = lazy(() => import('@/pages/jobs/JobSearchPage'));
const JobDetailsPage = lazy(() => import('@/pages/jobs/JobDetailsPage'));
const ResumeBuilderPage = lazy(() => import('@/pages/resume/ResumeBuilderPage'));
const ResumeAnalyzerPage = lazy(() => import('@/pages/resume/ResumeAnalyzerPage'));
const AIInterviewPage = lazy(() => import('@/pages/interview/AIInterviewPage'));
const JoinInterviewPage = lazy(() => import('@/pages/interview/JoinInterviewPage'));
const CodingAssessmentPage = lazy(() => import('@/pages/coding/CodingAssessmentPage'));
const SkillGapPage = lazy(() => import('@/pages/skills/SkillGapPage'));
const RoadmapPage = lazy(() => import('@/pages/skills/RoadmapPage'));
const LinkedInAnalyzerPage = lazy(() => import('@/pages/linkedin/LinkedInAnalyzerPage'));
const ApplicationsPage = lazy(() => import('@/pages/applications/ApplicationsPage'));
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage'));
const ProfilePage = lazy(() => import('@/pages/profile/ProfilePage'));
const NotificationsPage = lazy(() => import('@/pages/notifications/NotificationsPage'));
const CareerChatPage = lazy(() => import('@/pages/chat/CareerChatPage'));
const PlacementCellPage = lazy(() => import('@/pages/placement/PlacementCellPage'));
const PlacementStudentPage = lazy(() => import('@/pages/placement/PlacementStudentPage'));

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5 * 60 * 1000,
        gcTime: 10 * 60 * 1000,
        retry: (failureCount, error) => {
          const status = (error as { response?: { status?: number } })?.response?.status;
          return failureCount < 1 && (!status || status === 408 || status >= 500);
        },
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
    },
  });
}

function LazyPage({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PageSkeleton />}>{children}</Suspense>;
}

export default function AccountApp() {
  const userId = useAuthStore((s) => s.user?.id);
  // Email links must work even when the browser has a stale or unavailable session.
  return <Routes>
    <Route path="/forgot-password" element={<LazyPage><ForgotPasswordPage /></LazyPage>} />
    <Route path="/reset-password" element={<LazyPage><ResetPasswordPage /></LazyPage>} />
    <Route path="*" element={<Session key={userId ?? 'guest'} />} />
  </Routes>;
}

// A fresh provider isolates cached results and pending mutations between accounts.
function Session() {
  const theme = useUIStore((s) => s.theme);
  const [queryClient] = useState(() => {
    const client = createQueryClient();
    client.setQueryDefaults(['resume-edits'], { gcTime: Infinity });
    return client;
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthBootstrap>
        <Routes>
          <Route path="/verify-email" element={<LazyPage><VerifyEmailPage /></LazyPage>} />
          <Route element={<AuthRoute />}>
            <Route path="/login" element={<LazyPage><LoginPage /></LazyPage>} />
            <Route path="/register" element={<LazyPage><RegisterPage /></LazyPage>} />
          </Route>

          <Route element={<OnboardingRoute />}>
            <Route path="/onboarding" element={<LazyPage><OnboardingPage /></LazyPage>} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route element={<LazyPage><AppLayout /></LazyPage>}>
              <Route path="/dashboard" element={<LazyPage><DashboardPage /></LazyPage>} />
              <Route path="/career-chat" element={<LazyPage><CareerChatPage /></LazyPage>} />
              <Route path="/jobs" element={<LazyPage><JobSearchPage /></LazyPage>} />
              <Route path="/jobs/:id" element={<LazyPage><JobDetailsPage /></LazyPage>} />
              <Route path="/resume-builder" element={<LazyPage><ResumeBuilderPage /></LazyPage>} />
              <Route path="/resume-analyzer" element={<LazyPage><ResumeAnalyzerPage /></LazyPage>} />
              <Route path="/ai-interview" element={<LazyPage><AIInterviewPage /></LazyPage>} />
              <Route path="/interview/join/:token" element={<LazyPage><JoinInterviewPage /></LazyPage>} />
              <Route path="/voice-interview" element={<Navigate to="/ai-interview?mode=voice" replace />} />
              <Route path="/video-interview" element={<Navigate to="/ai-interview?mode=video" replace />} />
              <Route path="/coding" element={<LazyPage><CodingAssessmentPage /></LazyPage>} />
              <Route path="/coding/:id" element={<LazyPage><CodingAssessmentPage /></LazyPage>} />
              <Route path="/skill-gap" element={<LazyPage><SkillGapPage /></LazyPage>} />
              <Route path="/roadmap" element={<LazyPage><RoadmapPage /></LazyPage>} />
              <Route path="/linkedin" element={<LazyPage><LinkedInAnalyzerPage /></LazyPage>} />
              <Route path="/applications" element={<LazyPage><ApplicationsPage /></LazyPage>} />
              <Route path="/reports" element={<LazyPage><ReportsPage /></LazyPage>} />
              <Route path="/profile" element={<LazyPage><ProfilePage /></LazyPage>} />
              <Route path="/notifications" element={<LazyPage><NotificationsPage /></LazyPage>} />
            </Route>

            <Route element={<CounselorRoute />}>
              <Route element={<LazyPage><AppLayout /></LazyPage>}>
                <Route path="/placement-cell" element={<LazyPage><PlacementCellPage /></LazyPage>} />
                <Route path="/placement-cell/students/:userId" element={<LazyPage><PlacementStudentPage /></LazyPage>} />
              </Route>
            </Route>
          </Route>

          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthBootstrap>
      <Toaster theme={theme} position="bottom-right" richColors closeButton visibleToasts={2}
        mobileOffset={{ bottom: 'max(16px, env(safe-area-inset-bottom))', left: 14, right: 14 }} />
    </QueryClientProvider>
  );
}
