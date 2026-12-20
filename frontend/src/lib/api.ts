import axios, { type InternalAxiosRequestConfig } from 'axios';

const localFrontend =
  typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);
const configuredApiUrl =
  import.meta.env.VITE_API_BASE_URL ??
  (localFrontend
    ? 'http://localhost:8000/api/v1'
    : 'https://api.nexorajobsai.com/api/v1');

// Keep local HttpOnly refresh cookies same-site when Vite is opened on localhost.
export const API_URL = localFrontend
  ? configuredApiUrl.replace(/^http:\/\/127\.0\.0\.1(?=:\d+|\/|$)/, 'http://localhost')
  : configuredApiUrl;
export const TOKEN_STORAGE_KEY = 'hireai_token';

export const getStoredToken = (): string | null => {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

const writeStoredToken = (token: string | null): void => {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
};

export const api = axios.create({
  baseURL: API_URL,
  headers: { Accept: 'application/json' },
});

type RetryableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

let refreshPromise: Promise<string> | null = null;

const refreshAccessToken = (): Promise<string> => {
  if (!refreshPromise) {
    refreshPromise = api
      .post<{ data?: { token?: string } }>('/auth/refresh', {}, { withCredentials: true })
      .then((response) => {
        const token = response.data.data?.token;
        if (!token) {
          throw new Error('Refresh response did not contain an access token');
        }
        setAuthToken(token);
        return token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 401 || !error.config) {
      return Promise.reject(error);
    }
    const config = error.config as RetryableRequestConfig;
    const url = config.url ?? '';
    if (/\/auth\/(login|register|refresh)\/?$/.test(url)) {
      return Promise.reject(error);
    }
    if (config._retry) {
      setAuthToken(null);
      if (window.location.pathname.startsWith('/app')) {
        window.location.replace('/login');
      }
      return Promise.reject(error);
    }

    config._retry = true;
    try {
      const token = await refreshAccessToken();
      config.headers.Authorization = `Bearer ${token}`;
      return await api.request(config);
    } catch {
      setAuthToken(null);
      if (window.location.pathname.startsWith('/app')) {
        window.location.replace('/login');
      }
      return Promise.reject(error);
    }
  },
);

export const setAuthToken = (token: string | null): void => {
  writeStoredToken(token);
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
};

export const apiErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError<{ error?: { message?: string } }>(error)) {
    return error.response?.data?.error?.message ?? fallback;
  }
  return fallback;
};

export const downloadBlob = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
