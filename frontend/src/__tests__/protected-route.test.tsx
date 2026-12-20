import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ProtectedRoute } from '../components/ProtectedRoute';
import authReducer from '../store/authSlice';
import type { User, UserRole } from '../types/auth';

const candidate: User = {
  id: 'candidate-1',
  name: 'Candidate',
  email: 'candidate@example.com',
  role: 'candidate',
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function renderProtectedPath(path: string, roles?: UserRole[], token: string | null = 'test-token') {
  const store = configureStore({
    reducer: { auth: authReducer },
    preloadedState: {
      auth: { user: token ? candidate : null, token, isInitializing: false },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<ProtectedRoute roles={roles} />}>
            <Route path={path} element={<p>Protected content</p>} />
          </Route>
          <Route path="/login" element={<p>Login page</p>} />
          <Route path="/app" element={<p>Workspace page</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe('ProtectedRoute', () => {
  it('redirects an unauthenticated visitor to login', () => {
    renderProtectedPath('/app/admin', ['admin'], null);

    expect(screen.getByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
  });

  it.each([
    ['/app/admin', 'admin'],
    ['/app/recruiter/jobs', 'recruiter'],
  ] as const)('blocks a candidate from %s', (path, role) => {
    renderProtectedPath(path, [role]);

    expect(screen.getByText('Workspace page')).toBeInTheDocument();
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
  });
});
