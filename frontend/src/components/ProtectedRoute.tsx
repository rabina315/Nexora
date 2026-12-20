import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAppSelector } from '../store/hooks';
import type { UserRole } from '../types/auth';

export function ProtectedRoute({ roles }: { roles?: UserRole[] }) {
  const token = useAppSelector((state) => state.auth.token);
  const user = useAppSelector((state) => state.auth.user);
  const isInitializing = useAppSelector((state) => state.auth.isInitializing);
  const location = useLocation();

  if (isInitializing) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-[#EEF2F6] text-[#475569]"
        role="status"
        aria-live="polite"
      >
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#CBD5E1] border-t-[#4338CA]" />
          <p className="text-xs font-medium tracking-wide text-[#64748B]">
            Restoring session...
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (roles && (!user || !roles.includes(user.role))) {
    return <Navigate to="/app" replace />;
  }

  return <Outlet />;
}
