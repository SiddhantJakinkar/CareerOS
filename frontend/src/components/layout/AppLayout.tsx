import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopNavbar } from './TopNavbar';
import { useUIStore } from '@/store';
import { useProfileBootstrap } from '@/hooks/useProfileBootstrap';
import { cn } from '@/lib/utils';

export function AppLayout() {
  const { sidebarCollapsed } = useUIStore();
  useProfileBootstrap();

  return (
    <div className="min-h-screen bg-background">
      <a href="#workspace" className="fixed top-3 left-3 z-[80] -translate-y-[160%] rounded-xl bg-action px-4 py-3 font-bold text-white focus:translate-y-0"
        onClick={event => {
          event.preventDefault();
          document.getElementById('workspace')?.focus();
          window.scrollTo({ top: 0, behavior: 'instant' });
        }}>Skip to content</a>
      <Sidebar />
      <TopNavbar />
      <main id="workspace" tabIndex={-1}
        className={cn(
          'min-h-screen pt-[72px] transition-all duration-300',
          sidebarCollapsed ? 'lg:pl-[80px]' : 'lg:pl-[256px]'
        )}
      >
        <div className="mx-auto max-w-[1410px] app-content p-4 sm:p-6 xl:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
