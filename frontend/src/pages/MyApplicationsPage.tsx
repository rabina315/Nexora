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
import {
  ApplicationStatusTracker,
  CandidateJobFilters,
  CandidateProfileSummary,
} from '../components/candidate/CandidateDashboardWidgets';
import { api, apiErrorMessage } from '../lib/api';
import {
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
import type { CandidateProfile, Resume } from '../types/candidate';
import type { ResumeAnalysis, ResumeAnalysisResult } from '../types/analysis';

type RawResumeAnalysis = Partial<ResumeAnalysis> & {
  analysis?: Partial<ResumeAnalysisResult>;
};

function applicationJob(application: Application) {
  return typeof application.jobId === 'string' ? null : application.jobId;
}

function salaryInLpa(value: number, currency?: string): number | null {
  if (currency?.toUpperCase() !== 'INR') return null;
  return value >= 1000 ? value / 100000 : value;
}

function getSearchViewCount(): number {
  try {
    const count = Number(
      window.localStorage.getItem('hireai_candidate_search_views_v1') ?? 0,
    );
    return Number.isFinite(count) ? count : 0;
  } catch (storageError) {
    console.warn('Candidate search views could not be read.', storageError);
    return 0;
  }
}

function formatApplicationSalary(
  salaryMin?: number,
  salaryMax?: number,
  currency?: string,
): string {
  if (salaryMin == null && salaryMax == null) return 'Salary not listed';
  if (currency?.toUpperCase() === 'INR') {
    const min = salaryMin == null ? null : salaryInLpa(salaryMin, currency);
    const max = salaryMax == null ? null : salaryInLpa(salaryMax, currency);
    const amount =
      min !== null && max !== null
        ? `${min.toFixed(1)}–${max.toFixed(1)}`
        : `${(min ?? max)?.toFixed(1)}`;
    return `₹${amount} LPA`;
  }
  return `${currency ?? 'Currency not listed'} ${salaryMin ?? '—'}–${salaryMax ?? '—'}`;
}

export function MyApplicationsPage() {
  const user = useAppSelector((state) => state.auth.user);
  const [applications, setApplications] = useState<Application[]>([]);
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [preferences, setPreferences] = useState<CandidatePreferences>(loadCandidatePreferences);
  const [noticePeriod, setNoticePeriod] = useState<CandidateNoticePeriod>(
    () => preferences.noticePeriod,
  );
  const [workMode, setWorkMode] = useState('');
  const [salaryFloorLpa, setSalaryFloorLpa] = useState('');
  const [hasActiveResume, setHasActiveResume] = useState(false);
  const [hasAtsScore, setHasAtsScore] = useState(false);
  const [searchViews] = useState(getSearchViewCount);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (): Promise<boolean> => {
    try {
      const { data } = await api.get<ApplicationListResponse>('/applications/mine');
      setApplications(data.data);
      setMessage('');
      return true;
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to load applications.'));
      return false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    let active = true;
    const loadProfileSummary = async () => {
      const results = await Promise.allSettled([
        api.get<{ data: { profile: CandidateProfile | null } }>('/candidates/profile'),
        api.get<{ data: { resumes: Resume[] } }>('/resumes'),
        api.get<{ data: { analyses: RawResumeAnalysis[] } }>('/ai/resume/analyses'),
      ]);
      if (!active) return;
      const [profileResult, resumeResult, analysisResult] = results;
      if (profileResult.status === 'fulfilled') {
        setProfile(profileResult.value.data.data.profile);
      }
      if (resumeResult.status === 'fulfilled') {
        setHasActiveResume(
          resumeResult.value.data.data.resumes.some((resume) => resume.isActive),
        );
      }
      if (analysisResult.status === 'fulfilled') {
        const hasScore = analysisResult.value.data.data.analyses.some((analysis) => {
          const nested = analysis.analysis ?? {};
          return typeof (nested.overallScore ?? analysis.overallScore) === 'number';
        });
        setHasAtsScore(hasScore);
      }
    };
    void loadProfileSummary();
    return () => {
      active = false;
    };
  }, []);

  const changeNoticePeriod = (value: CandidateNoticePeriod) => {
    setNoticePeriod(value);
    const next = { ...preferences, noticePeriod: value };
    setPreferences(next);
    try {
      saveCandidatePreferences(next);
    } catch (storageError) {
      setMessage('Notice-period preference could not be saved locally.');
      console.warn('Candidate notice-period preference could not be stored.', storageError);
    }
  };

  const filteredApplications = useMemo(() => {
    const salaryFloor = Number(salaryFloorLpa);
    return applications.filter((application) => {
      const job = applicationJob(application);
      if (!job) return true;
      if (workMode && job.workMode.toUpperCase() !== workMode) return false;
      if (noticePeriod && job.noticePeriod && job.noticePeriod !== noticePeriod) return false;
      if (salaryFloorLpa) {
        const salary = job.salaryMin ?? job.salaryMax;
        const lpa = salary == null ? null : salaryInLpa(salary, job.currency);
        if (lpa !== null && lpa < salaryFloor) return false;
      }
      return true;
    });
  }, [applications, noticePeriod, salaryFloorLpa, workMode]);

  const profileStrength = calculateProfileStrength(
    profile,
    user?.email ?? '',
    preferences,
    hasActiveResume,
    hasAtsScore,
  );

  const withdraw = async (id: string) => {
    if (!window.confirm('Withdraw this application?')) return;
    try {
      setLoading(true);
      await api.patch(`/applications/${id}/withdraw`);
      if (await load()) setMessage('Application withdrawn.');
    } catch (error) {
      setMessage(apiErrorMessage(error, 'This application cannot be withdrawn now.'));
    }
  };

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="My applications"
        description="Track roles, review your live hiring stages, and keep preferences up to date."
        actions={
          <Link className="button" to="/app/jobs">
            Browse jobs
          </Link>
        }
      />

      {message && (
        <AlertBanner tone={message.includes('Unable') || message.includes('cannot') ? 'error' : 'info'}>
          {message}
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
            onWorkModeChange={setWorkMode}
            noticePeriod={noticePeriod}
            salaryFloorLpa={salaryFloorLpa}
            workMode={workMode}
          />
        </aside>

        <section className="min-w-0 space-y-4 lg:col-span-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Application activity</h2>
            <span className="font-mono-num text-xs text-[#64748B]">
              {filteredApplications.length} roles
            </span>
          </div>
          <details className="lg:hidden">
            <summary className="button w-full cursor-pointer list-none justify-between">
              Filter Applications <span aria-hidden="true">⌄</span>
            </summary>
            <div className="mt-3">
              <CandidateJobFilters
                onNoticePeriodChange={changeNoticePeriod}
                onSalaryFloorChange={setSalaryFloorLpa}
                onWorkModeChange={setWorkMode}
                noticePeriod={noticePeriod}
                salaryFloorLpa={salaryFloorLpa}
                workMode={workMode}
              />
            </div>
          </details>
          {loading ? (
            <SkeletonList count={3} />
          ) : filteredApplications.length === 0 ? (
            <EmptyState
              title={applications.length ? 'No applications match these filters' : 'No applications yet'}
              description={
                applications.length
                  ? 'Try adjusting work mode, salary, or notice-period preferences.'
                  : 'Explore open roles and submit an active resume to get started.'
              }
              action={
                <Link className="btn-primary" to="/app/jobs">
                  Find jobs
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {filteredApplications.map((application) => {
                const job = applicationJob(application);
                return (
                  <Card className="space-y-3 p-4 sm:p-5" key={application._id}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <Link
                          className="text-sm font-semibold text-[#0F172A] hover:text-[#4338CA]"
                          to={`/app/applications/${application._id}`}
                        >
                          {job?.title ?? 'Job application'}
                        </Link>
                        <p className="mt-1 text-xs text-[#475569]">
                          {job?.companyName ?? 'Company'}
                          {job?.location ? ` · ${job.location}` : ''}
                        </p>
                      </div>
                      <StatusBadge status={application.status} />
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-[#64748B]">
                      <span>
                        {formatApplicationSalary(
                          job?.salaryMin,
                          job?.salaryMax,
                          job?.currency,
                        )}
                      </span>
                      <span>Notice: {job?.noticePeriod ?? 'Not specified'}</span>
                      <span>Applied {new Date(application.appliedAt).toLocaleDateString()}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
                      <span className="text-[10px] text-[#64748B]">
                        Resume: {application.resumeSnapshot.originalFilename}
                      </span>
                      {application.status === 'APPLIED' ? (
                        <button
                          className="button px-2.5 py-1 text-xs"
                          onClick={() => void withdraw(application._id)}
                          type="button"
                        >
                          Withdraw
                        </button>
                      ) : (
                        <Link
                          className="text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]"
                          to={`/app/applications/${application._id}`}
                        >
                          View details →
                        </Link>
                      )}
                    </div>
                  </Card>
                );
              })}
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
