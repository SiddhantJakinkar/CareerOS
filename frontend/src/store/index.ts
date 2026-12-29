import { clearAssessmentDrafts } from '@/lib/assessmentAttempt';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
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
        set({ user, profile: null, isAuthenticated: true });
      },
      setProfile: (profile) => set({ profile }),
      setUser: (user) => set({ user }),
      logout: () => {
        clearTokens();
        clearAssessmentDrafts();
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        set({ user: null, profile: null, isAuthenticated: false });
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

type Theme = 'dark' | 'light';

interface UIState {
  theme: Theme;
  toggleTheme: () => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

const initialTheme = localStorage.getItem('careeros-theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = initialTheme;

export const useUIStore = create<UIState>((set) => ({
  theme: initialTheme,
  toggleTheme: () => set((state) => {
    const theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('careeros-theme', theme);
    return { theme };
  }),
  sidebarCollapsed: false,
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
}));
