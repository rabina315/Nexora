import { useEffect, useState, type FormEvent } from 'react';
import { AlertBanner, Card, PageHeader, PageShell, StatusBadge } from '../components/ui/Primitives';
import { api, apiErrorMessage } from '../lib/api';

type AdminStats = {
  totalUsers: number;
  candidates: number;
  recruiters: number;
  activeUsers: number;
  suspendedUsers: number;
  totalJobs: number;
  totalApplications: number;
  automation: {
    pending: number;
    deliveredLast24Hours: number;
    failedLast24Hours: number;
    callbacksLast24Hours: number;
  };
};

type AdminUser = {
  id: string;
  name: string;
  email: string;
  role: 'candidate' | 'recruiter' | 'admin';
  isActive: boolean;
  isVerified: boolean;
  createdAt: string | null;
};

type AdminJob = {
  _id: string;
  title?: string;
  companyName?: string;
  status: string;
  createdAt?: string;
};

type AuditEntry = {
  _id: string;
  actorId: string;
  targetId?: string | null;
  action: string;
  metadata: Record<string, unknown>;
  requestId?: string | null;
  createdAt: string;
};

type PageMeta = { page: number; totalPages: number; total: number };
type ApiResponse<T> = { success: boolean; data: T; meta?: PageMeta };
type Tab = 'users' | 'jobs' | 'audit';
type Confirmation = { user: AdminUser; nextStatus: 'active' | 'suspended' };

const pageSize = 20;

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const inputClass =
  'min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] outline-none focus:border-[#4338CA] focus:ring-2 focus:ring-[#4338CA]/15';
const buttonClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#334155] transition hover:border-[#94A3B8] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50';
const primaryButtonClass =
  'inline-flex min-h-11 items-center justify-center rounded-lg bg-[#4338CA] px-4 text-sm font-semibold text-white transition hover:bg-[#3730A3] disabled:cursor-not-allowed disabled:opacity-50';

export function AdminDashboardPage() {
  const [tab, setTab] = useState<Tab>('users');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [meta, setMeta] = useState<PageMeta>({ page: 1, totalPages: 1, total: 0 });
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [jobStatus, setJobStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get<ApiResponse<{ stats: AdminStats }>>('/admin/stats')
      .then(({ data }) => {
        if (active) setStats(data.data.stats);
      })
      .catch((error: unknown) => {
        if (active) setMessage({ tone: 'error', text: apiErrorMessage(error, 'Unable to load platform statistics.') });
      });
    return () => {
      active = false;
    };
  }, [reload]);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setMessage(null);

    const load = async () => {
      try {
        if (tab === 'users') {
          const { data } = await api.get<ApiResponse<AdminUser[]>>('/admin/users', {
            params: { page, limit: pageSize, search: search || undefined, role: role || undefined, status: status || undefined },
          });
          if (active) {
            setUsers(data.data);
            setMeta(data.meta ?? { page, totalPages: 1, total: data.data.length });
          }
        } else if (tab === 'jobs') {
          const { data } = await api.get<ApiResponse<AdminJob[]>>('/admin/jobs', {
            params: { page, limit: pageSize, search: search || undefined, status: jobStatus || undefined },
          });
          if (active) {
            setJobs(data.data);
            setMeta(data.meta ?? { page, totalPages: 1, total: data.data.length });
          }
        } else {
          const { data } = await api.get<ApiResponse<AuditEntry[]>>('/admin/audit-logs', {
            params: { page, limit: pageSize },
          });
          if (active) {
            setAuditLogs(data.data);
            setMeta(data.meta ?? { page, totalPages: 1, total: data.data.length });
          }
        }
      } catch (error: unknown) {
        if (active) setMessage({ tone: 'error', text: apiErrorMessage(error, 'Unable to load this admin view.') });
      } finally {
        if (active) setBusy(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [tab, page, search, role, status, jobStatus, reload]);

  const applySearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchDraft.trim());
  };

  const confirmUserStatus = async () => {
    if (!confirmation) return;
    setSaving(true);
    setMessage(null);
    try {
      await api.patch(`/admin/users/${confirmation.user.id}/status`, {
        status: confirmation.nextStatus,
      });
      setConfirmation(null);
      setMessage({
        tone: 'success',
        text: `${confirmation.user.name} is now ${confirmation.nextStatus}.`,
      });
      setReload((value) => value + 1);
    } catch (error: unknown) {
      setMessage({ tone: 'error', text: apiErrorMessage(error, 'Unable to update this account.') });
    } finally {
      setSaving(false);
    }
  };

  const updateRecruiterVerification = async (user: AdminUser) => {
    setSaving(true);
    setMessage(null);
    try {
      await api.patch(`/admin/users/${user.id}/verification`, { verified: !user.isVerified });
      setMessage({ tone: 'success', text: `${user.name}'s verification was updated.` });
      setReload((value) => value + 1);
    } catch (error: unknown) {
      setMessage({ tone: 'error', text: apiErrorMessage(error, 'Unable to update recruiter verification.') });
    } finally {
      setSaving(false);
    }
  };

  const moderateJob = async (job: AdminJob, nextStatus: string) => {
    setSaving(true);
    setMessage(null);
    try {
      await api.patch(`/admin/jobs/${job._id}/moderation`, { status: nextStatus });
      setMessage({ tone: 'success', text: `${job.title ?? 'Job'} moderation status updated.` });
      setReload((value) => value + 1);
    } catch (error: unknown) {
      setMessage({ tone: 'error', text: apiErrorMessage(error, 'Unable to moderate this job.') });
    } finally {
      setSaving(false);
    }
  };

  const changeTab = (nextTab: Tab) => {
    setTab(nextTab);
    setPage(1);
    setSearch('');
    setSearchDraft('');
  };

  const kpis = [
    { label: 'Users', value: stats?.totalUsers },
    { label: 'Candidates', value: stats?.candidates },
    { label: 'Recruiters', value: stats?.recruiters },
    { label: 'Jobs', value: stats?.totalJobs },
    { label: 'Applications', value: stats?.totalApplications },
  ];

  return (
    <PageShell>
      <PageHeader
        title="Admin portal"
        description="Manage platform accounts, job postings, and the administrative audit trail."
      />

      {message && (
        <AlertBanner tone={message.tone}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{message.text}</span>
            <button className="text-xs font-semibold underline" onClick={() => setMessage(null)} type="button">
              Dismiss
            </button>
          </div>
        </AlertBanner>
      )}

      <section aria-label="Platform statistics" className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((item) => (
          <Card className="space-y-2" key={item.label}>
            <p className="text-xs font-medium text-[#64748B]">{item.label}</p>
            <p className="text-2xl font-semibold tracking-tight text-[#0F172A]">
              {item.value?.toLocaleString() ?? '—'}
            </p>
          </Card>
        ))}
      </section>

      <Card className="space-y-5">
        <div className="flex flex-wrap gap-2 border-b border-[#E2E8F0] pb-3" role="tablist" aria-label="Admin management">
          {([
            ['users', 'Users & Recruiters'],
            ['jobs', 'Job Moderation'],
            ['audit', 'Audit Logs'],
          ] as const).map(([value, label]) => (
            <button
              aria-selected={tab === value}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium ${
                tab === value ? 'bg-[#4338CA] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
              }`}
              key={value}
              onClick={() => changeTab(value)}
              role="tab"
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        {tab !== 'audit' && (
          <form className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={applySearch}>
            <label className="sm:col-span-2">
              <span className="sr-only">Search by name, email, title, or company</span>
              <input
                className={inputClass}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder={tab === 'users' ? 'Search name or email' : 'Search title or company'}
                value={searchDraft}
              />
            </label>
            {tab === 'users' ? (
              <>
                <label>
                  <span className="sr-only">Filter by role</span>
                  <select className={inputClass} onChange={(event) => { setRole(event.target.value); setPage(1); }} value={role}>
                    <option value="">All roles</option>
                    <option value="candidate">Candidate</option>
                    <option value="recruiter">Recruiter</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter by account status</span>
                  <select className={inputClass} onChange={(event) => { setStatus(event.target.value); setPage(1); }} value={status}>
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
              </>
            ) : (
              <label>
                <span className="sr-only">Filter by job status</span>
                <select className={inputClass} onChange={(event) => { setJobStatus(event.target.value); setPage(1); }} value={jobStatus}>
                  <option value="">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="PAUSED">Paused</option>
                  <option value="REMOVED">Removed</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CLOSED">Closed</option>
                  <option value="EXPIRED">Expired</option>
                </select>
              </label>
            )}
            <button className={primaryButtonClass} type="submit">Apply filters</button>
          </form>
        )}

        <div aria-busy={busy} className="min-w-0">
          {busy ? (
            <p className="py-10 text-center text-sm text-[#64748B]">Loading records...</p>
          ) : tab === 'users' ? (
            <div className="space-y-3">
              {users.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#64748B]">No accounts match these filters.</p>
              ) : users.map((user) => (
                <article className="flex min-w-0 flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between" key={user.id}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-words font-semibold text-[#0F172A]">{user.name}</h3>
                      <StatusBadge status={user.isActive ? 'ACTIVE' : 'REJECTED'} label={user.isActive ? 'Active' : 'Suspended'} />
                      <span className="rounded-md border border-[#CBD5E1] bg-white px-2 py-0.5 text-[11px] font-medium capitalize text-[#475569]">{user.role}</span>
                    </div>
                    <p className="mt-1 break-all text-sm text-[#475569]">{user.email}</p>
                    <p className="mt-1 text-xs text-[#64748B]">Joined {formatDate(user.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {user.role === 'recruiter' && (
                      <button className={buttonClass} disabled={saving} onClick={() => void updateRecruiterVerification(user)} type="button">
                        {user.isVerified ? 'Revoke verification' : 'Verify recruiter'}
                      </button>
                    )}
                    {user.role !== 'admin' && (
                      <button
                        className={user.isActive ? buttonClass : primaryButtonClass}
                        disabled={saving}
                        onClick={() => setConfirmation({ user, nextStatus: user.isActive ? 'suspended' : 'active' })}
                        type="button"
                      >
                        {user.isActive ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : tab === 'jobs' ? (
            <div className="space-y-3">
              {jobs.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#64748B]">No job postings match these filters.</p>
              ) : jobs.map((job) => (
                <article className="flex min-w-0 flex-col gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:flex-row sm:items-center sm:justify-between" key={job._id}>
                  <div className="min-w-0">
                    <h3 className="break-words font-semibold text-[#0F172A]">{job.title ?? 'Untitled job'}</h3>
                    <p className="mt-1 text-sm text-[#475569]">{job.companyName ?? 'Company not specified'}</p>
                    <p className="mt-1 text-xs text-[#64748B]">Created {formatDate(job.createdAt)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={job.status} />
                    <select
                      aria-label={`Set moderation status for ${job.title ?? 'job'}`}
                      className={`${inputClass} w-full sm:w-40`}
                      defaultValue={job.status}
                      disabled={saving}
                      id={`job-status-${job._id}`}
                    >
                      <option value="ACTIVE">Active</option>
                      <option value="PAUSED">Paused</option>
                      <option value="REMOVED">Removed</option>
                    </select>
                    <button
                      className={buttonClass}
                      disabled={saving}
                      onClick={() => {
                        const select = document.getElementById(`job-status-${job._id}`) as HTMLSelectElement | null;
                        if (select) void moderateJob(job, select.value);
                      }}
                      type="button"
                    >
                      Update
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {auditLogs.length === 0 ? (
                <p className="py-10 text-center text-sm text-[#64748B]">No audit records found.</p>
              ) : auditLogs.map((entry) => (
                <article className="min-w-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4" key={entry._id}>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <h3 className="break-all text-sm font-semibold text-[#0F172A]">{entry.action}</h3>
                    <time className="text-xs text-[#64748B]" dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
                  </div>
                  <p className="mt-2 break-all text-xs text-[#475569]">
                    Actor: {entry.actorId}{entry.targetId ? ` · Target: ${entry.targetId}` : ''}
                  </p>
                  {entry.requestId && <p className="mt-1 break-all font-mono text-[11px] text-[#64748B]">Request: {entry.requestId}</p>}
                  <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-xs text-[#475569]">
                    {JSON.stringify(entry.metadata, null, 2)}
                  </pre>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4 text-sm text-[#64748B]">
          <span>{meta.total.toLocaleString()} records</span>
          <div className="flex items-center gap-2">
            <button className={buttonClass} disabled={page <= 1 || busy} onClick={() => setPage((value) => value - 1)} type="button">Previous</button>
            <span className="px-1">Page {meta.page} of {Math.max(meta.totalPages, 1)}</span>
            <button className={buttonClass} disabled={page >= meta.totalPages || busy} onClick={() => setPage((value) => value + 1)} type="button">Next</button>
          </div>
        </div>
      </Card>

      {stats && (
        <Card className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <p><span className="text-[#64748B]">Active accounts:</span> <strong>{stats.activeUsers.toLocaleString()}</strong></p>
          <p><span className="text-[#64748B]">Suspended accounts:</span> <strong>{stats.suspendedUsers.toLocaleString()}</strong></p>
          <p><span className="text-[#64748B]">Pending automations:</span> <strong>{stats.automation.pending.toLocaleString()}</strong></p>
          <p><span className="text-[#64748B]">Failed automations (24h):</span> <strong>{stats.automation.failedLast24Hours.toLocaleString()}</strong></p>
        </Card>
      )}

      {confirmation && (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/45 p-4" role="presentation">
          <section
            aria-labelledby="account-confirmation-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-[#CBD5E1] bg-white p-6 shadow-xl"
            role="dialog"
          >
            <h2 className="text-lg font-semibold text-[#0F172A]" id="account-confirmation-title">
              {confirmation.nextStatus === 'suspended' ? 'Suspend this account?' : 'Reactivate this account?'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              {confirmation.nextStatus === 'suspended'
                ? `${confirmation.user.name} will be signed out and will lose access immediately.`
                : `${confirmation.user.name} will be able to sign in and use the platform again.`}
            </p>
            <div className="mt-6 flex flex-col-reverse justify-end gap-2 sm:flex-row">
              <button className={buttonClass} disabled={saving} onClick={() => setConfirmation(null)} type="button">Cancel</button>
              <button className={primaryButtonClass} disabled={saving} onClick={() => void confirmUserStatus()} type="button">
                {saving ? 'Saving...' : confirmation.nextStatus === 'suspended' ? 'Confirm suspension' : 'Confirm reactivation'}
              </button>
            </div>
          </section>
        </div>
      )}
    </PageShell>
  );
}
