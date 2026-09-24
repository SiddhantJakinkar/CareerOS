import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User, Profile } from '@/types';
import { clearTokens, setAccessToken, setCsrfToken } from '@/services/tokenMemory';

interface AuthState {
  user: User | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string, csrfToken?: string) => void;
  setProfile: (profile: Profile) => void;
  setUser: (user: User) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      profile: null,
      isAuthenticated: false,
      setAuth: (user, accessToken, csrfToken) => {
        setAccessToken(accessToken);
        if (csrfToken) setCsrfToken(csrfToken);
        set({ user, isAuthenticated: true });
      },
      setProfile: (profile) => set({ profile }),
      setUser: (user) => set({ user }),
      logout: () => {
        clearTokens();
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        set({ user: null, profile: null, isAuthenticated: false });
      },
    }),
    {
      name: 'auth-storage',
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

type Theme = 'dark' | 'light' | 'system';

interface UIState {
  sidebarCollapsed: boolean;
  theme: Theme;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setTheme: (theme: Theme) => void;
  resolvedTheme: () => 'dark' | 'light';
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
}

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      sidebarCollapsed: false,
      theme: 'dark' as Theme,
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      resolvedTheme: () => {
        const theme = get().theme;
        if (theme === 'system') {
          return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return theme;
      },
    }),
    {
      name: 'ui-storage',
      partialize: (state) => ({ sidebarCollapsed: state.sidebarCollapsed, theme: state.theme }),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.theme);
      },
    }
  )
);
