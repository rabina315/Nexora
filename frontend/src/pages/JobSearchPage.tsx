import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  SkeletonList,
} from '../components/ui/Primitives';
import {
  ApplicationStatusTracker,
  CandidateJobFilters,
  CandidateProfileSummary,
} from '../components/candidate/CandidateDashboardWidgets';
import { api, apiErrorMessage } from '../lib/api';
import {
  applicationJobId,
  calculateProfileStrength,
  recruiterActionCount,
} from '../lib/candidateDashboard';
import {
  loadCandidatePreferences,
  saveCandidatePreferences,
  type CandidateNoticePeriod,
  type CandidatePreferences,
} from '../lib/candidatePreferences';
import { useAppSelector } from '../store/hooks';
import type { Application, ApplicationListResponse } from '../types/application';
import type { Resume, CandidateProfile } from '../types/candidate';
import type { ResumeAnalysis, ResumeAnalysisResult } from '../types/analysis';
import type { Job, JobListResponse } from '../types/job';

export { PageShell };

type RawResumeAnalysis = Partial<ResumeAnalysis> & {
  analysis?: Partial<ResumeAnalysisResult>;
};

function salaryInLpa(value: number, currency: string): number | null {
  if (currency.toUpperCase() !== 'INR') return null;
  return value >= 1000 ? value / 100000 : value;
}

function formatSalary(job: Job): string {
  const { salaryMin, salaryMax, currency } = job;
  if (salaryMin == null && salaryMax == null) return 'Salary not listed';
  if (currency.toUpperCase() === 'INR') {
    const min = salaryMin == null ? null : salaryInLpa(salaryMin, currency);
    const max = salaryMax == null ? null : salaryInLpa(salaryMax, currency);
    const amount =
      min !== null && max !== null
        ? `${min.toFixed(1)}–${max.toFixed(1)}`
        : `${(min ?? max)?.toFixed(1)}`;
    return `₹${amount} LPA`;
  }
  return `${currency} ${salaryMin ?? '—'}–${salaryMax ?? '—'}`;
}

function isEarlyApplicant(job: Job): boolean {
  const postedAt = Date.parse(job.createdAt);
  return Number.isFinite(postedAt) && Date.now() - postedAt <= 3 * 24 * 60 * 60 * 1000;
}

function getNextSearchViewCount(): number {
  try {
    const previous = Number(
      window.localStorage.getItem('hireai_candidate_search_views_v1') ?? 0,
    );
    return (Number.isFinite(previous) ? previous : 0) + 1;
  } catch (storageError) {
    console.warn('Candidate search views could not be read.', storageError);
    return 1;
  }
}

export function JobSearchPage() {
  const user = useAppSelector((state) => state.auth.user);
  const [query, setQuery] = useState({
    search: '',
    location: '',
    workMode: '',
    page: 1,
  });
  const [salaryFloorLpa, setSalaryFloorLpa] = useState('');
  const [preferences, setPreferences] = useState<CandidatePreferences>(loadCandidatePreferences);
  const [noticePeriod, setNoticePeriod] = useState<CandidateNoticePeriod>(
    () => preferences.noticePeriod,
  );
  const [result, setResult] = useState<JobListResponse | null>(null);
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [activeResumeId, setActiveResumeId] = useState('');
  const [atsScore, setAtsScore] = useState<number | null>(null);
  const [verifiedSkills, setVerifiedSkills] = useState<string[]>([]);
  const [searchViews] = useState(getNextSearchViewCount);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dashboardError, setDashboardError] = useState('');
  const [applyingJobId, setApplyingJobId] = useState('');
  const [applyMessage, setApplyMessage] = useState('');
  const [applyError, setApplyError] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(
      Object.entries(query)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [key, String(value)]),
    );
    api
      .get<JobListResponse>(`/jobs?${params}`)
      .then(({ data }) => {
        if (active) setResult(data);
      })
      .catch((requestError: unknown) => {
        if (active) setError(apiErrorMessage(requestError, 'Unable to load jobs.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query]);

  useEffect(() => {
    let active = true;
    const loadDashboardData = async () => {
      const results = await Promise.allSettled([
        api.get<{ data: { profile: CandidateProfile | null } }>('/candidates/profile'),
        api.get<ApplicationListResponse>('/applications/mine'),
        api.get<{ data: { resumes: Resume[] } }>('/resumes'),
        api.get<{ data: { analyses: RawResumeAnalysis[] } }>('/ai/resume/analyses'),
      ]);
      if (!active) return;

      const messages: string[] = [];
      const [profileResult, applicationResult, resumeResult, analysisResult] = results;
      if (profileResult.status === 'fulfilled') {
        setProfile(profileResult.value.data.data.profile);
      } else {
        messages.push('Profile summary unavailable.');
      }
      if (applicationResult.status === 'fulfilled') {
        setApplications(applicationResult.value.data.data);
      } else {
        messages.push('Application tracker unavailable.');
      }
      if (resumeResult.status === 'fulfilled') {
        const resume = resumeResult.value.data.data.resumes.find((item) => item.isActive);
        setActiveResumeId(resume?.id ?? '');
      } else {
        messages.push('Active resume status unavailable.');
      }
      if (analysisResult.status === 'fulfilled') {
        const latest = [...analysisResult.value.data.data.analyses].sort(
          (left, right) =>
            Date.parse(right.createdAt ?? '') - Date.parse(left.createdAt ?? ''),
        )[0];
        if (latest) {
          const nested = latest.analysis ?? {};
          const score = nested.overallScore ?? latest.overallScore;
          setAtsScore(
            typeof score === 'number'
              ? Math.max(0, Math.min(100, score))
              : null,
          );
          setVerifiedSkills([
            ...new Set(
              [
                ...(nested.matchedSkills ?? latest.matchedSkills ?? []),
                ...(nested.skills ?? latest.skills ?? []),
              ]
                .map((skill) => skill.trim())
                .filter(Boolean),
            ),
          ]);
        }
      } else {
        messages.push('ATS readiness data unavailable.');
      }
      setDashboardError(messages.join(' '));
    };
    void loadDashboardData();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem('hireai_candidate_search_views_v1', String(searchViews));
    } catch (storageError) {
      console.warn('Candidate search views could not be stored.', storageError);
    }
  }, [searchViews]);

  const updateQuery = (key: 'search' | 'location' | 'workMode', value: string) => {
    setLoading(true);
    setError('');
    setQuery((current) => ({
      ...current,
      [key]: value,
      page: 1,
    }));
  };

  const changeNoticePeriod = (value: CandidateNoticePeriod) => {
    setNoticePeriod(value);
    const next = { ...preferences, noticePeriod: value };
    setPreferences(next);
    try {
      saveCandidatePreferences(next);
    } catch (storageError) {
      setDashboardError('Notice-period preference could not be saved locally.');
      console.warn('Candidate notice-period preference could not be stored.', storageError);
    }
  };

  const filteredJobs = useMemo(() => {
    const jobs = result?.data ?? [];
    const salaryFloor = Number(salaryFloorLpa);
    return jobs.filter((job) => {
      const jobNoticePeriod = job.noticePeriod ?? '';
      if (noticePeriod && jobNoticePeriod && jobNoticePeriod !== noticePeriod) return false;
      if (salaryFloorLpa) {
        const salary = job.salaryMin ?? job.salaryMax;
        const lpa = salary == null ? null : salaryInLpa(salary, job.currency);
        if (lpa !== null && lpa < salaryFloor) return false;
      }
      return true;
    });
  }, [noticePeriod, result, salaryFloorLpa]);

  const profileStrength = calculateProfileStrength(
    profile,
    user?.email ?? '',
    preferences,
    Boolean(activeResumeId),
    atsScore !== null,
  );

  const applyToJob = async (job: Job) => {
    if (!activeResumeId) {
      setApplyMessage('Upload a resume from your profile before applying.');
      return;
    }
    setApplyingJobId(job._id);
    setApplyMessage('');
    setApplyError(false);
    try {
      await api.post('/applications', {
        jobId: job._id,
        resumeId: activeResumeId,
        coverLetter: '',
      });
      setApplyMessage(`Application submitted for ${job.title}.`);
    } catch (requestError) {
      setApplyError(true);
      setApplyMessage(
        apiErrorMessage(
          requestError,
          'Unable to apply. You may already have an application for this role.',
        ),
      );
      setApplyingJobId('');
      return;
    }

    try {
      const { data } = await api.get<ApplicationListResponse>('/applications/mine');
      setApplications(data.data);
    } catch (requestError) {
      setApplyMessage(
        `Application submitted, but status refresh failed: ${apiErrorMessage(
          requestError,
          'please reload your applications.',
        )}`,
      );
    } finally {
      setApplyingJobId('');
    }
  };

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="Find your next role"
        description="A curated feed matched to your skills, salary goals, and work preferences."
        actions={
          <Link className="button" to="/app/saved-jobs">
            Saved jobs
          </Link>
        }
      />

      {dashboardError && <AlertBanner>{dashboardError}</AlertBanner>}
      {error && <AlertBanner tone="error">{error}</AlertBanner>}
      {applyMessage && (
        <AlertBanner tone={applyError ? 'error' : 'success'}>
          {applyMessage}
        </AlertBanner>
      )}

      <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <aside className="hidden min-w-0 space-y-4 lg:col-span-3 lg:block">
          <CandidateProfileSummary
            email={user?.email ?? ''}
            profile={profile}
            profileStrength={profileStrength}
            recruiterActions={recruiterActionCount(applications)}
            searchViews={searchViews}
          />
          <CandidateJobFilters
            onNoticePeriodChange={changeNoticePeriod}
            onSalaryFloorChange={setSalaryFloorLpa}
            onWorkModeChange={(value) => updateQuery('workMode', value)}
            noticePeriod={noticePeriod}
            salaryFloorLpa={salaryFloorLpa}
            workMode={query.workMode}
          />
        </aside>

        <section className="min-w-0 space-y-4 lg:col-span-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Curated opportunities</h2>
            <span className="font-mono-num text-xs text-[#64748B]">
              {result?.meta.total ?? 0} roles
            </span>
          </div>

          <details className="lg:hidden">
            <summary className="button w-full cursor-pointer list-none justify-between">
              Filter Jobs <span aria-hidden="true">⌄</span>
            </summary>
            <div className="mt-3">
              <CandidateJobFilters
                onNoticePeriodChange={changeNoticePeriod}
                onSalaryFloorChange={setSalaryFloorLpa}
                onWorkModeChange={(value) => updateQuery('workMode', value)}
                noticePeriod={noticePeriod}
                salaryFloorLpa={salaryFloorLpa}
                workMode={query.workMode}
              />
            </div>
          </details>

          <Card className="grid gap-3 p-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[#475569]">
              Search skills or role
              <input
                className="field mt-1.5"
                placeholder="e.g. React engineer"
                value={query.search}
                onChange={(event) => updateQuery('search', event.target.value)}
              />
            </label>
            <label className="block text-xs font-medium text-[#475569]">
              Preferred location
              <input
                className="field mt-1.5"
                placeholder="City or remote"
                value={query.location}
                onChange={(event) => updateQuery('location', event.target.value)}
              />
            </label>
          </Card>

          {loading ? (
            <SkeletonList count={4} />
          ) : filteredJobs.length === 0 ? (
            <EmptyState
              title={result?.data.length ? 'No roles match these filters' : 'No active jobs found'}
              description="Try a different work mode, salary range, or search term."
            />
          ) : (
            <div className="space-y-3">
              {filteredJobs.map((job) => {
                const applied = applications.some(
                  (application) => applicationJobId(application) === job._id,
                );
                const verifiedSkillSet = new Set(verifiedSkills.map((skill) => skill.toLowerCase()));
                return (
                  <article className="obsidian-surface rounded-xl p-4 sm:p-5" key={job._id}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link
                          className="text-sm font-semibold text-[#0F172A] hover:text-[#4338CA]"
                          to={`/app/jobs/${job._id}`}
                        >
                          {job.title}
                        </Link>
                        <p className="mt-1 text-xs text-[#475569]">
                          {job.companyName} · {job.location} · {job.workMode}
                        </p>
                      </div>
                      {job.companyRating != null ? (
                        <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">
                          ★ {job.companyRating.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#64748B]">Rating not listed</span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
                        {formatSalary(job)}
                      </span>
                      <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] text-[#64748B]">
                        Notice period: {job.noticePeriod || 'Not specified'}
                      </span>
                      {isEarlyApplicant(job) && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                          ⚡ Early Applicant
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {job.requiredSkills.slice(0, 6).map((skill) => {
                        const verified = verifiedSkillSet.has(skill.toLowerCase());
                        return (
                          <span
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${
                              verified
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                            }`}
                            key={skill}
                          >
                            {verified ? '✓ Verified · ' : ''}
                            {skill}
                          </span>
                        );
                      })}
                    </div>

                    <div className="mt-4 flex flex-col gap-3 border-t border-[#E2E8F0] pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-[10px] text-[#64748B]">
                        {job.experienceLevel} · {job.employmentType}
                      </div>
                      <button
                        className={`${applied ? 'button' : 'btn-primary'} min-h-[44px] w-full sm:w-auto`}
                        disabled={applied || applyingJobId === job._id || !activeResumeId}
                        onClick={() => void applyToJob(job)}
                        title={!activeResumeId ? 'Upload an active resume to apply' : undefined}
                        type="button"
                      >
                        {applied
                          ? 'Applied'
                          : applyingJobId === job._id
                            ? 'Applying…'
                            : '1-Click Apply'}
                      </button>
                    </div>
                    {!activeResumeId && (
                      <p className="mt-2 text-right text-[10px] text-[#64748B]">
                        <Link className="font-semibold text-[#4338CA]" to="/app/profile">
                          Add an active resume
                        </Link>{' '}
                        to apply.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {result && result.meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#CBD5E1] pt-4">
              <button
                className="button"
                disabled={query.page <= 1}
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setQuery((current) => ({ ...current, page: current.page - 1 }));
                }}
                type="button"
              >
                Previous
              </button>
              <span className="font-mono-num text-xs text-[#64748B]">
                Page {result.meta.page} / {result.meta.totalPages}
              </span>
              <button
                className="button"
                disabled={query.page >= result.meta.totalPages}
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setQuery((current) => ({ ...current, page: current.page + 1 }));
                }}
                type="button"
              >
                Next
              </button>
            </div>
          )}
        </section>

        <aside className="min-w-0 lg:col-span-3">
          <div className="space-y-4">
            <div className="lg:hidden">
              <CandidateProfileSummary
                email={user?.email ?? ''}
                profile={profile}
                profileStrength={profileStrength}
                recruiterActions={recruiterActionCount(applications)}
                searchViews={searchViews}
              />
            </div>
            <ApplicationStatusTracker applications={applications} />
          </div>
        </aside>
      </div>
    </PageShell>
  );
}
