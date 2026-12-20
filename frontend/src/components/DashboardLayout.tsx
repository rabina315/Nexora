import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { signedOut } from '../store/authSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';

export function DashboardLayout() {
  const user = useAppSelector((state) => state.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const links =
    user?.role === 'admin'
      ? [
          { label: 'Overview', to: '/app' },
          { label: 'Admin portal', to: '/app/admin' },
        ]
      : user?.role === 'recruiter'
      ? [
          { label: 'Overview', to: '/app' },
          { label: 'Jobs', to: '/app/recruiter/jobs' },
          { label: 'Applications', to: '/app/recruiter/applications' },
        ]
      : [
          { label: 'Overview', to: '/app' },
          { label: 'Find jobs', to: '/app/jobs' },
          { label: 'Saved', to: '/app/saved-jobs' },
          { label: 'Profile', to: '/app/profile' },
          { label: 'Resumes', to: '/app/resumes' },
          { label: 'Resume AI', to: '/app/resume-analyzer' },
          { label: 'Mock interview', to: '/app/mock-interview' },
          { label: 'Applications', to: '/app/applications' },
        ];

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      dispatch(signedOut());
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="dashboard-theme relative min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-[#EEF2F6] text-[#0F172A]">
      <header className="sticky top-0 z-50 border-b border-[#CBD5E1] bg-[#EEF2F6]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:flex-nowrap sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <NavLink
              aria-label="NEXORA dashboard home"
              className="flex shrink-0 items-center gap-2 text-xs font-semibold tracking-[0.16em] text-[#0F172A]"
              to="/app"
            >
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#4338CA] text-white">
                N
              </span>
              <span>NEXORA</span>
            </NavLink>
            <span className="font-mono-num rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-medium capitalize text-[#475569]">
              {user?.role ?? 'Workspace'}
            </span>
          </div>

          <nav
            aria-label="Dashboard navigation"
            className="order-3 flex w-full min-w-0 items-center gap-1 overflow-x-auto pb-0.5 sm:order-none sm:ml-4 sm:w-auto sm:flex-1"
          >
            {links.map((link) => (
              <NavLink
                className={({ isActive }) =>
                  `shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-all duration-150 ${
                    isActive
                      ? 'border border-[#CBD5E1] bg-white text-[#4338CA] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
                      : 'border border-transparent text-[#475569] hover:bg-white/60 hover:text-[#0F172A]'
                  }`
                }
                end={link.to === '/app'}
                key={link.to}
                to={link.to}
              >
                {({ isActive }) => (
                  <span className="inline-flex items-center gap-1.5">
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[#4338CA]"
                      />
                    )}
                    <span>{link.label}</span>
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <button
            className="button ml-auto shrink-0 sm:ml-0"
            onClick={() => void logout()}
            type="button"
          >
            Sign out
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
