import { useAuthStore } from '@/store';
import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import {
  getAccessToken,
  getCsrfToken,
  setAccessToken,
  setCsrfToken,
} from './tokenMemory';

function resolveApiUrl(raw: string): string {
  const trimmed = raw.replace(/\/$/, '');
  if (!trimmed || trimmed === '/api') return '/api';
  if (trimmed.endsWith('/api')) return trimmed;
  if (trimmed.startsWith('http')) return `${trimmed}/api`;
  return trimmed;
}

const API_URL = resolveApiUrl(import.meta.env.VITE_API_URL || '/api');

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const csrf = getCsrfToken();
  if (csrf && config.headers && ['post', 'put', 'patch', 'delete'].includes(config.method ?? '')) {
    config.headers['X-CSRF-Token'] = csrf;
  }
  return config;
});

let pendingRefresh: { userId: string; promise: Promise<string | null> } | undefined;

export function refreshSession(): Promise<string | null> {
  const userId = useAuthStore.getState().user?.id;
  if (!userId) return Promise.resolve(null);
  if (pendingRefresh?.userId === userId) return pendingRefresh.promise;
  const promise = requestRefresh(userId).finally(() => {
    if (pendingRefresh?.promise === promise) pendingRefresh = undefined;
  });
  pendingRefresh = { userId, promise };
  return promise;
}

async function requestRefresh(userId: string): Promise<string | null> {
  try {
    const csrfRes = await axios.get(`${API_URL}/auth/csrf`, { withCredentials: true });
    const csrf = csrfRes.data?.data?.csrfToken as string | undefined;
    if (!csrf || useAuthStore.getState().user?.id !== userId) return null;

    const { data } = await axios.post(
      `${API_URL}/auth/refresh`,
      {},
      {
        withCredentials: true,
        headers: { 'X-CSRF-Token': csrf },
      }
    );
    const newAccess: string = data.data.accessToken;
    const newCsrf: string | undefined = data.data.csrfToken;
    if (!newAccess || data.data.user?.id !== userId || useAuthStore.getState().user?.id !== userId) return null;
    useAuthStore.getState().setUser(data.data.user);
    setAccessToken(newAccess);
    if (newCsrf) setCsrfToken(newCsrf);
    return newAccess;
  } catch {
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    const token = getAccessToken();
    const userId = useAuthStore.getState().user?.id;
    if (error.response?.status !== 401 || !original || original._retry || !token || !userId ||
        ['/auth/login', '/auth/register', '/auth/google', '/auth/2fa/verify', '/auth/refresh'].includes(original.url ?? '') || original.headers.Authorization !== 'Bearer ' + token) {
      throw error;
    }
    original._retry = true;
    const access = await refreshSession();
    if (useAuthStore.getState().user?.id !== userId) throw error;
    if (!access) {
      useAuthStore.getState().logout();
      throw error;
    }
    return api(original);
  }
);

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { message?: string })?.message || error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}
