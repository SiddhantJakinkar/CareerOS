import { Brand } from '@/components/Brand';
import { Link, useLocation } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  type LucideIcon,
  FilePenLine,
  Bookmark,
  ChevronDown,
  FolderOpen,
  LayoutDashboard,
  Search,
  FileText,
  MessageSquare,
  Code,
  Target,
  Map,
  Share2,
  Briefcase,
  BarChart3,
  User,
  ChevronLeft,
  Menu,
  X,
  Sparkles,
  GraduationCap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useUIStore, useAuthStore } from '@/store';
import { getAssessmentNavLabel } from '@/lib/academicStreams';

type Destination = { to: string; icon: LucideIcon; label: string };
type NavGroup = { label: string; icon: LucideIcon; links: Destination[] };

const groups: NavGroup[] = [
  {
    label: 'Jobs', icon: Briefcase, links: [
      { to: '/jobs', icon: Search, label: 'Job Search' },
      { to: '/jobs?view=saved', icon: Bookmark, label: 'Saved jobs' },
      { to: '/applications', icon: FolderOpen, label: 'Applications' },
    ],
  },
  {
    label: 'Resume & profile', icon: FileText, links: [
      { to: '/resume-builder', icon: FilePenLine, label: 'Resume Builder' },
      { to: '/resume-analyzer', icon: FileText, label: 'Resume Analyzer' },
      { to: '/linkedin', icon: Share2, label: 'LinkedIn Analyzer' },
      { to: '/profile', icon: User, label: 'Profile' },
    ],
  },
  {
    label: 'Preparation', icon: Target, links: [
      { to: '/ai-interview', icon: MessageSquare, label: 'AI Interview' },
      { to: '/coding', icon: Code, label: getAssessmentNavLabel() },
      { to: '/skill-gap', icon: Target, label: 'Skill Gap' },
      { to: '/roadmap', icon: Map, label: 'Roadmap' },
    ],
  },
];

const linkClass = 'flex w-full items-center gap-3 rounded-xl px-3 py-3 text-[.92rem] font-medium transition-colors hover:bg-surface-hover hover:text-text-primary';

function WorkspaceLinks({ collapsed, counselor, onNavigate }: {
  collapsed: boolean; counselor: boolean; onNavigate?: () => void;
}) {
  const { pathname, search } = useLocation();
  const groupId = useId();
  const saved = pathname === '/jobs' && new URLSearchParams(search).get('view') === 'saved';
  const active = (to: string) => saved ? to === '/jobs?view=saved' : pathname === to || pathname.startsWith(to + '/');
  const [expanded, setExpanded] = useState(() =>
    groups.find(group => group.links.some(item => active(item.to)))?.label ?? (pathname === '/dashboard' ? 'Jobs' : '')
  );

  function destination({ to, icon: Icon, label }: Destination, nested = false) {
    const selected = active(to);
    return (
      <Link key={to} to={to} title={label} aria-label={label} aria-current={selected ? 'page' : undefined}
        onClick={onNavigate} className={cn(linkClass, collapsed && 'justify-center', nested && 'py-2.5 text-sm',
          selected ? 'bg-primary/10 font-bold text-primary' : 'text-text-secondary')}>
        <Icon className={cn('size-[19px] shrink-0', nested && 'size-4')} />
        {!collapsed && label}
      </Link>
    );
  }

  return (
    <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Workspace">
      {counselor && destination({ to: '/placement-cell', icon: GraduationCap, label: 'Placement Cell' })}
      {destination({ to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' })}
      {destination({ to: '/career-chat', icon: Sparkles, label: 'Career Copilot' })}
      <div className="my-3 border-t border-border" />
      {groups.map(({ label, icon: Icon, links }, index) => {
        if (collapsed) return links.map(link => destination(link));
        const open = expanded === label;
        const current = links.some(link => active(link.to));
        const id = groupId + '-' + index;
        return (
          <div key={label}>
            <button type="button" aria-expanded={open} aria-controls={id}
              className={cn(linkClass, 'cursor-pointer', current ? 'font-bold text-primary' : 'text-text-secondary')}
              onClick={() => setExpanded(open ? '' : label)}>
              <Icon className="size-[19px] shrink-0" />
              {label}
              <ChevronDown className={cn('ml-auto size-4 transition-transform', open && 'rotate-180')} />
            </button>
            <div id={id} hidden={!open} className="my-1 ml-[21px] space-y-1 border-l border-border pl-2">
              {links.map(link => destination(link, true))}
            </div>
          </div>
        );
      })}
      <div className="my-3 border-t border-border" />
      {destination({ to: '/reports', icon: BarChart3, label: 'Progress & reports' })}
    </nav>
  );
}

export function MobileNavigation() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Open navigation">
          <Menu className="size-5" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-[min(86vw,300px)] flex-col bg-background-secondary">
          <Dialog.Title className="sr-only">Navigation</Dialog.Title>
          <Sidebar mobile onNavigate={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Sidebar({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const { sidebarCollapsed, toggleSidebar } = useUIStore();
  const collapsed = !mobile && sidebarCollapsed;
  const user = useAuthStore((s) => s.user);
  const isCounselor = user?.role === 'admin' || user?.role === 'counselor';
  const { pathname } = useLocation();

  return (
    <motion.aside
      initial={false}
      animate={{ width: mobile ? '100%' : collapsed ? 80 : 256 }}
      className={cn('h-dvh flex-col border-r border-border bg-background-secondary',
        mobile ? 'flex' : 'fixed left-0 top-0 z-40 hidden lg:flex')}
    >
      <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-border px-5">
        {!collapsed && <div onClick={onNavigate}><Brand to="/dashboard" /></div>}
        {mobile ? (
          <Dialog.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Close navigation"><X className="size-5" /></Button>
          </Dialog.Close>
        ) : (
          <Button variant="ghost" size="icon" onClick={toggleSidebar} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            <ChevronLeft className={cn('size-4 transition-transform', collapsed && 'rotate-180')} />
          </Button>
        )}
      </div>

      <WorkspaceLinks key={pathname} collapsed={collapsed} counselor={isCounselor} onNavigate={onNavigate} />
    </motion.aside>
  );
}
