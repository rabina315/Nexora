import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  SkeletonList,
  StatusBadge,
} from '../components/ui/Primitives';
import { api, apiErrorMessage } from '../lib/api';
import type {
  Application,
  ApplicationListResponse,
  ApplicationStatus,
} from '../types/application';

type CandidateMatch = {
  candidateId: string;
  matchPercentage: number;
  matchedSkills: string[];
  missingSkills: string[];
};

type CandidateSignals = {
  expectedCtcLpa?: number | string;
  expectedCTC?: number | string;
  noticePeriod?: string;
  skills?: string[];
};

type ApplicationWithSignals = Application & {
  candidateProfile?: CandidateSignals;
  expectedCtcLpa?: number | string;
  expectedCTC?: number | string;
  noticePeriod?: string;
};

type ToastMessage = {
  tone: 'success' | 'error';
  text: string;
};

const noticePeriods = ['Immediate', '15 Days', '30 Days'];
const applicationStatuses: ApplicationStatus[] = [
  'APPLIED',
  'SHORTLISTED',
  'INTERVIEW',
  'REJECTED',
  'HIRED',
  'WITHDRAWN',
];

function applicationJob(application: Application) {
  return typeof application.jobId === 'string' ? null : application.jobId;
}

function applicationCandidateId(application: Application): string {
  return typeof application.candidateId === 'string'
    ? application.candidateId
    : application.candidateId._id;
}

function expectedCtc(application: Application): string {
  const withSignals = application as ApplicationWithSignals;
  const value =
    withSignals.candidateProfile?.expectedCtcLpa ??
    withSignals.candidateProfile?.expectedCTC ??
    withSignals.expectedCtcLpa ??
    withSignals.expectedCTC;
  if (value == null || value === '') return 'Not provided';
  if (typeof value === 'string' && /₹|lpa/i.test(value)) return value;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return String(value);
  return `₹${amount > 1000 ? (amount / 100000).toFixed(1) : amount.toFixed(1)} LPA`;
}

function noticePeriod(application: Application): string {
  const withSignals = application as ApplicationWithSignals;
  return (
    withSignals.candidateProfile?.noticePeriod ??
    withSignals.noticePeriod ??
    'Not provided'
  );
}

export function RecruiterApplicationsDesk() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [matches, setMatches] = useState<Record<string, Record<string, CandidateMatch>>>({});
  const [roleFilter, setRoleFilter] = useState('');
  const [noticeFilter, setNoticeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [loading, setLoading] = useState(true);
  const [matchLoading, setMatchLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<ApplicationListResponse['meta'] | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setMessage('');
      try {
        const { data } = await api.get<ApplicationListResponse>(
          `/applications/recruiter?page=${page}&limit=50`,
        );
        if (!active) return;
        const rows = data.data;
        setApplications(rows);
        setMeta(data.meta);

        const jobIds = [
          ...new Set(
            rows
              .map((application) => applicationJob(application)?._id)
              .filter((jobId): jobId is string => Boolean(jobId)),
          ),
        ];
        setMatchLoading(true);
        const matchResults: Array<
          PromiseSettledResult<{ jobId: string; candidates: CandidateMatch[] }>
        > = [];
        for (let index = 0; index < jobIds.length; index += 5) {
          const batch = await Promise.allSettled(
            jobIds.slice(index, index + 5).map(async (jobId) => {
              const response = await api.get<{ data: { matches: CandidateMatch[] } }>(
                `/jobs/${jobId}/matches?top_k=100`,
              );
              return { jobId, candidates: response.data.data.matches };
            }),
          );
          matchResults.push(...batch);
          if (!active) return;
        }
        const nextMatches: Record<string, Record<string, CandidateMatch>> = {};
        let failedMatchRequests = false;
        for (const result of matchResults) {
          if (result.status === 'rejected') {
            failedMatchRequests = true;
            continue;
          }
          nextMatches[result.value.jobId] = Object.fromEntries(
            result.value.candidates.map((candidateMatch) => [
              candidateMatch.candidateId,
              candidateMatch,
            ]),
          );
        }
        setMatches(nextMatches);
        if (failedMatchRequests) {
          setMessage('Some AI match scores or matched skills could not be loaded.');
        }
      } catch (error) {
        if (active) {
          setMessage(apiErrorMessage(error, 'Unable to load applications.'));
        }
      } finally {
        if (active) {
          setLoading(false);
          setMatchLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [page]);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const roles = useMemo(
    () =>
      [...new Set(applications.map((application) => applicationJob(application)?.title ?? 'Job'))]
        .sort((left, right) => left.localeCompare(right)),
    [applications],
  );

  const filteredApplications = useMemo(() => {
    const skillTerm = skillFilter.trim().toLowerCase();
    return applications.filter((application) => {
      const job = applicationJob(application);
      if (roleFilter && (job?.title ?? 'Job') !== roleFilter) return false;
      if (statusFilter && application.status !== statusFilter) return false;
      if (noticeFilter && noticePeriod(application) !== noticeFilter) return false;
      if (skillTerm) {
        const jobId = job?._id ?? '';
        const skills = matches[jobId]?.[applicationCandidateId(application)]?.matchedSkills ?? [];
        const profileSkills =
          (application as ApplicationWithSignals).candidateProfile?.skills ?? [];
        if (![...skills, ...profileSkills].some((skill) => skill.toLowerCase().includes(skillTerm))) {
          return false;
        }
      }
      return true;
    });
  }, [applications, matches, noticeFilter, roleFilter, skillFilter, statusFilter]);

  const updateStatus = async (application: Application, status: ApplicationStatus) => {
    setUpdatingId(application._id);
    setMessage('');
    try {
      const { data } = await api.patch<{ data: { application: Application } }>(
        `/applications/recruiter/${application._id}/status`,
        { status },
      );
      setApplications((current) =>
        current.map((item) => (item._id === application._id ? data.data.application : item)),
      );
      const candidateName =
        typeof application.candidateId === 'string'
          ? 'Candidate'
          : application.candidateId.name;
      if (status === 'SHORTLISTED') {
        setToast({
          tone: 'success',
          text: `${candidateName} shortlisted. n8n Gmail Notification workflow triggered.`,
        });
      } else if (status === 'INTERVIEW') {
        setToast({
          tone: 'success',
          text: `Interview scheduled for ${candidateName}. n8n Gmail Notification workflow triggered.`,
        });
      } else {
        setToast({ tone: 'success', text: `${candidateName} status updated to ${status}.` });
      }
    } catch (error) {
      setToast({
        tone: 'error',
        text: apiErrorMessage(error, 'Unable to update application status.'),
      });
    } finally {
      setUpdatingId('');
    }
  };

  const clearFilters = () => {
    setRoleFilter('');
    setNoticeFilter('');
    setStatusFilter('');
    setSkillFilter('');
  };

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="Recruiter applications"
        description="Review hiring signals, verify role-aligned skills, and move candidates through your pipeline."
        actions={
          <Link className="button" to="/app/recruiter/jobs">
            Manage jobs
          </Link>
        }
      />

      {message && <AlertBanner tone="info">{message}</AlertBanner>}

      <Card className="grid min-w-0 grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs font-medium text-[#475569]">
          Job role
          <select
            className="field mt-1.5"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <option value="">All roles</option>
            {roles.map((role) => (
              <option key={role} value={role}>{role}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-[#475569]">
          Notice period
          <select
            className="field mt-1.5"
            value={noticeFilter}
            onChange={(event) => setNoticeFilter(event.target.value)}
          >
            <option value="">All</option>
            {noticePeriods.map((period) => (
              <option key={period} value={period}>{period}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-[#475569]">
          Application status
          <select
            className="field mt-1.5"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">All statuses</option>
            {applicationStatuses.map((status) => (
              <option key={status} value={status}>{status.replace('_', ' ')}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-medium text-[#475569]">
          Skill search
          <input
            className="field mt-1.5"
            onChange={(event) => setSkillFilter(event.target.value)}
            placeholder="Search matched skills"
            value={skillFilter}
          />
        </label>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] sm:col-span-2 lg:col-span-4">
          <span>
            Notice period and CTC are shown when candidate data provides them; unavailable values
            are labeled.
          </span>
          <button className="min-h-[44px] shrink-0 font-semibold text-[#4338CA] hover:text-[#3730A3]" onClick={clearFilters} type="button">
            Clear filters
          </button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[#0F172A]">
          {filteredApplications.length} candidates
        </p>
        {matchLoading && (
          <p aria-live="polite" className="text-xs text-[#64748B]" role="status">
            Calculating AI skill matches…
          </p>
        )}
      </div>

      {loading ? (
        <SkeletonList count={4} />
      ) : applications.length === 0 ? (
        <EmptyState
          title="No applications yet"
          description="Candidate submissions for your active roles will appear here."
        />
      ) : filteredApplications.length === 0 ? (
        <EmptyState
          title="No candidates match these filters"
          description="Adjust the role, notice period, status, or skill search."
          action={
            <button className="button" onClick={clearFilters} type="button">
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          {filteredApplications.map((application) => {
            const job = applicationJob(application);
            const jobId = job?._id ?? '';
            const match = matches[jobId]?.[applicationCandidateId(application)];
            const profileSkills =
              (application as ApplicationWithSignals).candidateProfile?.skills ?? [];
            const verifiedSkills = [
              ...new Set([...(match?.matchedSkills ?? []), ...profileSkills]),
            ];
            const candidateName =
              typeof application.candidateId === 'string'
                ? 'Candidate'
                : application.candidateId.name;
            const canShortlist = application.status === 'APPLIED';
            const canSchedule = application.status === 'SHORTLISTED';
            const canReject = ['APPLIED', 'SHORTLISTED', 'INTERVIEW'].includes(
              application.status,
            );
            const isLocked = ['REJECTED', 'HIRED', 'WITHDRAWN'].includes(application.status);

            return (
              <Card className="flex h-full min-w-0 flex-col gap-4 p-4 sm:p-5" key={application._id}>
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      className="text-base font-semibold text-[#0F172A] hover:text-[#4338CA]"
                      to={`/app/recruiter/applications/${application._id}`}
                    >
                      {candidateName}
                    </Link>
                    <p className="mt-1 truncate text-xs text-[#64748B]">
                      {typeof application.candidateId === 'string'
                        ? ''
                        : application.candidateId.email}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono-num text-2xl font-semibold leading-none text-[#4338CA]">
                      {match ? Math.round(match.matchPercentage) : '—'}
                      <span className="ml-1 text-[10px] font-medium text-[#64748B]">/100</span>
                    </p>
                    <p className="mt-1 text-[10px] text-[#64748B]">AI match score</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={application.status} />
                  <span className="rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
                    {job?.title ?? 'Job role unavailable'}
                  </span>
                </div>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="nested-surface rounded-lg p-3">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                      Expected CTC
                    </p>
                    <p className="font-mono-num mt-1 text-sm font-semibold text-[#0F172A]">
                      {expectedCtc(application)}
                    </p>
                  </div>
                  <div className="nested-surface rounded-lg p-3">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                      Notice period
                    </p>
                    <p className="mt-1 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800">
                      {noticePeriod(application)}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-[#475569]">
                    Verified matched skills
                  </p>
                  {verifiedSkills.length ? (
                    <div className="flex flex-wrap gap-1.5">
                      {verifiedSkills.map((skill) => (
                        <span
                          className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium text-emerald-700"
                          key={skill}
                        >
                          ✓ {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#64748B]">
                      {matchLoading
                        ? 'Loading matched skills…'
                        : 'No matched skills available for this application.'}
                    </p>
                  )}
                </div>

                <div className="mt-auto flex min-w-0 flex-col items-stretch gap-3 border-t border-[#E2E8F0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-[10px] text-[#64748B]">
                    Applied {new Date(application.appliedAt).toLocaleDateString()}
                    <span className="mx-1.5">·</span>
                    <Link
                      className="font-semibold text-[#4338CA] hover:text-[#3730A3]"
                      to={`/app/recruiter/applications/${application._id}`}
                    >
                      Review resume
                    </Link>
                  </div>
                  {isLocked ? (
                    <span className="font-mono-num text-[10px] font-medium text-[#64748B]">
                      {application.status}
                    </span>
                  ) : (
                    <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
                      {canShortlist && (
                        <button
                          className="button min-h-[44px] w-full border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 sm:w-auto"
                          disabled={updatingId === application._id}
                          onClick={() => void updateStatus(application, 'SHORTLISTED')}
                          type="button"
                        >
                          Shortlist &amp; Notify
                        </button>
                      )}
                      {canSchedule && (
                        <button
                          className="btn-primary min-h-[44px] w-full px-3 py-1.5 text-xs sm:w-auto"
                          disabled={updatingId === application._id}
                          onClick={() => void updateStatus(application, 'INTERVIEW')}
                          type="button"
                        >
                          Schedule Interview
                        </button>
                      )}
                      {canReject && (
                        <button
                          className="button min-h-[44px] w-full border-rose-200 px-3 py-1.5 text-xs text-rose-700 hover:bg-rose-50 sm:w-auto"
                          disabled={updatingId === application._id}
                          onClick={() => void updateStatus(application, 'REJECTED')}
                          type="button"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#CBD5E1] pt-5">
          <button
            className="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((current) => current - 1)}
            type="button"
          >
            Previous
          </button>
          <span className="font-mono-num text-xs text-[#64748B]">
            Page {meta.page} / {meta.totalPages}
          </span>
          <button
            className="button"
            disabled={page >= meta.totalPages || loading}
            onClick={() => setPage((current) => current + 1)}
            type="button"
          >
            Next
          </button>
        </div>
      )}

      {toast && (
        <div
          aria-live="polite"
          className={`fixed bottom-4 left-4 right-4 z-[100] w-auto max-w-full rounded-xl border px-4 py-3 text-sm shadow-lg sm:left-auto sm:right-6 sm:w-96 ${
            toast.tone === 'success'
              ? 'border-emerald-200 bg-white text-emerald-800'
              : 'border-rose-200 bg-white text-rose-700'
          }`}
          role="status"
        >
          <div className="flex items-start justify-between gap-4">
            <span>{toast.text}</span>
            <button
              aria-label="Dismiss notification"
              className="min-h-[44px] min-w-[44px] font-semibold text-[#64748B] hover:text-[#0F172A]"
              onClick={() => setToast(null)}
              type="button"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </PageShell>
  );
}
