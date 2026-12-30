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

type SessionRequest = InternalAxiosRequestConfig & { _retry?: boolean; _sessionUser?: string };
api.interceptors.request.use((config: SessionRequest) => {
  const userId = useAuthStore.getState().user?.id;
  if (config._retry && config._sessionUser !== userId) throw new axios.CanceledError('Session changed');
  config._sessionUser = userId;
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

const refreshOptions = { withCredentials: true, timeout: 12_000 };

async function requestRefresh(userId: string): Promise<string | null> {
  try {
    const csrfRes = await axios.get(`${API_URL}/auth/csrf`, refreshOptions);
    const csrf = csrfRes.data?.data?.csrfToken as string | undefined;
    if (useAuthStore.getState().user?.id !== userId) return null;
    if (!csrf) throw new Error('Session check unavailable. Try again.');

    const { data } = await axios.post(
      `${API_URL}/auth/refresh`,
      {},
      {
        ...refreshOptions,
        headers: { 'X-CSRF-Token': csrf },
      }
    );
    const { accessToken: newAccess, csrfToken: newCsrf, user } = data?.data ?? {};
    if (useAuthStore.getState().user?.id !== userId) return null;
    if (!newAccess || !user?.id) throw new Error('Session check unavailable. Try again.');
    if (user.id !== userId) return null;
    useAuthStore.getState().setUser(user);
    setAccessToken(newAccess);
    if (newCsrf) setCsrfToken(newCsrf);
    return newAccess;
  } catch (error) {
    // A timeout, 5xx or CSRF failure is not a rejected refresh token. Keep drafts for retry.
    if (axios.isAxiosError(error) && error.response?.status === 401) return null;
    throw error;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as SessionRequest | undefined;

    const token = getAccessToken();
    const userId = useAuthStore.getState().user?.id;
    if (error.response?.status !== 401 || !original || original._retry || !token || !userId ||
        ['/auth/login', '/auth/register', '/auth/google', '/auth/2fa/verify', '/auth/refresh',
          '/auth/forgot-password', '/auth/reset-password'].includes(original.url ?? '') || original._sessionUser !== userId) {
      throw error;
    }
    original._retry = true;
    // A slower 401 may arrive after another request already refreshed this session.
    const access = original.headers.Authorization === 'Bearer ' + token ? await refreshSession() : token;
    if (useAuthStore.getState().user?.id !== userId) throw error;
    if (!access) {
      useAuthStore.getState().logout();
      throw error;
    }
    return api(original);
  }
);

export function isWhisperQuotaError(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 429 && error.response.data?.code === 'WHISPER_QUOTA';
}

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    return (error.response?.data as { message?: string })?.message || error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong.';
}
