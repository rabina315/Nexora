import axios, {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, describe, expect, it } from 'vitest';
import { API_URL, api, getStoredToken, setAuthToken } from '../lib/api';

const response = (
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): AxiosResponse => ({
  config,
  data,
  headers: {},
  status,
  statusText: status === 200 ? 'OK' : 'Unauthorized',
});

const unauthorized = (config: InternalAxiosRequestConfig) =>
  new AxiosError(
    'Unauthorized',
    AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    response(config, 401, { error: { code: 'UNAUTHORIZED' } }),
  );

const wait = (milliseconds: number) =>
  new Promise((resolve) => window.setTimeout(resolve, milliseconds));

afterEach(() => {
  api.defaults.adapter = axios.getAdapter(axios.defaults.adapter);
  setAuthToken(null);
  localStorage.clear();
});

describe('Axios access-token refresh', () => {
  it('shares one refresh request and retries each original request with the new token', async () => {
    let refreshCalls = 0;
    const refreshedRequests: string[] = [];

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCalls += 1;
        await wait(20);
        expect(config.withCredentials).toBe(true);
        expect(`${config.baseURL}${config.url}`).toBe(`${API_URL}/auth/refresh`);
        return response(config, 200, { data: { token: 'new-access-token' } });
      }

      const authorization = config.headers.Authorization;
      if (authorization === 'Bearer expired-access-token') {
        throw unauthorized(config);
      }
      if (authorization === 'Bearer new-access-token') {
        refreshedRequests.push(config.url ?? '');
        return response(config, 200, { success: true });
      }
      throw new Error(`Unexpected Authorization header: ${String(authorization)}`);
    };

    api.defaults.adapter = adapter;
    setAuthToken('expired-access-token');

    const [first, second] = await Promise.all([
      api.get('/private/first'),
      api.get('/private/second'),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(refreshCalls).toBe(1);
    expect(refreshedRequests).toHaveLength(2);
    expect(refreshedRequests).toEqual(expect.arrayContaining(['/private/first', '/private/second']));
    expect(getStoredToken()).toBe('new-access-token');
  });

  it('clears the stored session token when refresh fails', async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw unauthorized(config);
    };
    api.defaults.adapter = adapter;
    setAuthToken('expired-access-token');

    await expect(api.get('/private/data')).rejects.toMatchObject({
      response: { status: 401 },
    });

    expect(getStoredToken()).toBeNull();
    expect(api.defaults.headers.common.Authorization).toBeUndefined();
  });
});
