import { Link, Navigate } from 'react-router-dom';
import { Card, PageHeader, PageShell } from '../components/ui/Primitives';
import { useAppSelector } from '../store/hooks';

export function AppHomePage() {
  const user = useAppSelector((state) => state.auth.user);

  if (user?.role === 'admin') {
    return <Navigate to="/app/admin" replace />;
  }

  const candidateActions = [
    {
      tag: 'JOBS',
      title: 'Find jobs',
      detail: 'Search active roles by skills, location, and work mode.',
      to: '/app/jobs',
    },
    {
      tag: 'AI',
      title: 'Resume analyzer',
      detail: 'Score your active PDF resume and uncover ATS skill gaps.',
      to: '/app/resume-analyzer',
    },
    {
      tag: 'PRACTICE',
      title: 'Mock interview studio',
      detail: 'Run role-calibrated Q&A sessions with instant rubrics.',
      to: '/app/mock-interview',
    },
    {
      tag: 'PIPELINE',
      title: 'My applications',
      detail: 'Track submitted roles, statuses, and cover letters.',
      to: '/app/applications',
    },
    {
      tag: 'DOCS',
      title: 'Manage resumes',
      detail: 'Upload PDF resumes and set your active profile document.',
      to: '/app/resumes',
    },
    {
      tag: 'PROFILE',
      title: 'Candidate profile',
      detail: 'Keep your skills, experience, and links up to date.',
      to: '/app/profile',
    },
  ];

  const recruiterActions = [
    {
      tag: 'ROLES',
      title: 'Manage jobs',
      detail: 'Create job postings, update status, and inspect top skill matches.',
      to: '/app/recruiter/jobs',
    },
    {
      tag: 'NEW',
      title: 'Post a new job',
      detail: 'Publish a role with required skills, salary range, and deadline.',
      to: '/app/recruiter/jobs/new',
    },
    {
      tag: 'PIPELINE',
      title: 'Review applications',
      detail: 'Screen applicants, download resumes, and advance stages.',
      to: '/app/recruiter/applications',
    },
  ];

  const actions = user?.role === 'recruiter' ? recruiterActions : candidateActions;

  return (
    <PageShell>
      <PageHeader
        title="Workspace"
        description={
          user?.role === 'recruiter'
            ? 'Manage open roles, candidate skill matches, and application stages.'
            : 'Prepare your resume, practice mock interviews, and track your applications.'
        }
      />

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#71717A]">Signed in as</p>
          <p className="text-lg font-semibold text-[#09090B]">{user?.name}</p>
          <p className="text-sm text-[#52525B]">{user?.email}</p>
        </div>
        <span className="font-mono-num rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium capitalize text-blue-700">
          {user?.role}
        </span>
      </Card>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-[-0.01em] text-[#09090B]">Quick actions</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {actions.map((item) => (
            <Link
              className="obsidian-surface obsidian-surface-interactive group block rounded-xl p-6"
              key={item.to}
              to={item.to}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-num text-[11px] font-medium text-[#2563EB]">
                  {item.tag}
                </span>
                <span
                  aria-hidden="true"
                  className="text-xs text-[#71717A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#09090B]"
                >
                  →
                </span>
              </div>
              <h3 className="mt-3 text-[15px] font-semibold text-[#09090B]">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#52525B]">{item.detail}</p>
            </Link>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
