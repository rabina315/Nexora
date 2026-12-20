import { afterEach, describe, expect, it } from 'vitest';
import { restoreSession, signedIn, signedOut } from '../store/authSlice';
import authReducer from '../store/authSlice';
import type { User } from '../types/auth';

const candidate: User = {
  id: 'candidate-1',
  name: 'Candidate',
  email: 'candidate@example.com',
  role: 'candidate',
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const admin: User = { ...candidate, id: 'admin-1', role: 'admin' };

afterEach(() => {
  localStorage.clear();
});

describe('authSlice', () => {
  it('stores the signed-in user role and token, then clears both on logout', () => {
    const signedInState = authReducer(
      undefined,
      signedIn({ user: candidate, token: 'candidate-access-token' }),
    );

    expect(signedInState.user?.role).toBe('candidate');
    expect(signedInState.token).toBe('candidate-access-token');
    expect(localStorage.getItem('hireai_token')).toBe('candidate-access-token');

    const signedOutState = authReducer(signedInState, signedOut());
    expect(signedOutState.user).toBeNull();
    expect(signedOutState.token).toBeNull();
    expect(localStorage.getItem('hireai_token')).toBeNull();
  });

  it('persists the server-restored role in authenticated state', () => {
    const restoredState = authReducer(
      {
        user: candidate,
        token: 'persisted-access-token',
        isInitializing: true,
      },
      restoreSession.fulfilled(admin, 'restore-request'),
    );

    expect(restoredState.user?.role).toBe('admin');
    expect(restoredState.token).toBe('persisted-access-token');
    expect(restoredState.isInitializing).toBe(false);
  });
});
