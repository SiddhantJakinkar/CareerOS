import { toast } from 'sonner';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MobileNavigation } from './Sidebar';
import { Bell, LogOut, Search, Sun, Moon } from 'lucide-react';
import { useAuthStore, useUIStore } from '@/store';
import { notificationApi, authApi } from '@/services/endpoints';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function TopNavbar() {
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuthStore();
  const { sidebarCollapsed, theme, toggleTheme } = useUIStore();

  const { data: unreadData } = useQuery({
    queryKey: ['notifications-unread'],
    queryFn: async () => {
      const res = await notificationApi.getUnreadCount();
      return res.data.data;
    },
    enabled: isAuthenticated,
    staleTime: 2 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: false,
  });

  const unread = unreadData?.count ?? 0;
  const badge = unread > 99 ? '99+' : unread;

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      toast.error('Signed out locally. The server could not confirm sign-out.');
    } finally {
      logout();
      navigate('/login');
    }
  };

  return (
    <header
      className={cn(
        'fixed top-0 right-0 left-0 z-30 flex h-[72px] items-center justify-between gap-1 sm:gap-4 border-b border-border bg-background-secondary/95 px-2 sm:px-6 backdrop-blur-xl transition-all duration-300',
        sidebarCollapsed ? 'lg:left-[80px]' : 'lg:left-[256px]'
      )}
    >
      <MobileNavigation />
      <div className="relative min-w-0 max-w-md flex-1">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
        <input
          type="search"
          aria-label="Search jobs" placeholder="Find jobs"
          className="h-10 w-full rounded-full border border-border bg-background pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              navigate(`/jobs?search=${encodeURIComponent(e.currentTarget.value)}`);
            }
          }}
        />
      </div>

      <div className="flex shrink-0 items-center sm:gap-2">
        <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme}>
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>
        <Button variant="ghost" size="icon" aria-label={unread ? 'Notifications, ' + badge + ' unread' : 'Notifications'} className="relative" onClick={() => navigate('/notifications')}>
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-0 top-0 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-action text-[10px] font-bold text-white">
              {badge}
            </span>
          )}
        </Button>

        <div className="flex items-center sm:ml-2 sm:gap-3 sm:border-l sm:border-border sm:pl-5">
          <Link to="/profile" className="hidden items-center gap-3 rounded-xl sm:flex">
            <span className="sr-only">Your profile</span>
            <span className="grid size-10 place-items-center rounded-full bg-primary/12 text-sm font-bold text-primary">
              {user?.name?.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
            </span>
            <span className="hidden max-w-44 md:block">
              <span className="block truncate text-sm font-bold text-text-primary">{user?.name}</span>
              <span className="block truncate text-xs text-text-muted">{user?.email}</span>
            </span>
          </Link>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={handleLogout}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </header>
  );
}
