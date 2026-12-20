import { Link } from 'react-router-dom';
import { Card, StatusBadge } from '../ui/Primitives';
import type { Application } from '../../types/application';
import type { CandidateProfile } from '../../types/candidate';
import type { CandidateNoticePeriod } from '../../lib/candidatePreferences';

const stages = ['Applied', 'AI Evaluated', 'Shortlisted', 'Interview'];

export function CandidateProfileSummary({
  profile,
  email,
  profileStrength,
  searchViews,
  recruiterActions,
}: {
  profile: CandidateProfile | null;
  email: string;
  profileStrength: number;
  searchViews: number;
  recruiterActions: number;
}) {
  return (
    <Card className="space-y-4 p-4">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-sm font-semibold text-[#4338CA]">
          {(profile?.fullName || 'C').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#0F172A]">
            {profile?.fullName || 'Complete your profile'}
          </p>
          <p className="truncate text-[11px] text-[#64748B]">{email || 'Candidate'}</p>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#475569]">Profile strength</span>
          <span className="font-mono-num font-semibold text-[#4338CA]">{profileStrength}%</span>
        </div>
        <div
          aria-label={`Profile strength ${profileStrength}%`}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={profileStrength}
          className="mt-2 h-2 overflow-hidden rounded-full bg-[#E2E8F0]"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-[#4338CA] transition-[width]"
            style={{ width: `${profileStrength}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="nested-surface rounded-lg p-2.5">
          <p
            className="font-mono-num text-sm font-semibold text-[#0F172A]"
            title="Locally tracked visits to the job-search dashboard"
          >
            {searchViews}
          </p>
          <p className="text-[10px] text-[#64748B]">Search views</p>
        </div>
        <div className="nested-surface rounded-lg p-2.5">
          <p
            className="font-mono-num text-sm font-semibold text-[#0F172A]"
            title="Applications advanced from Applied by recruiting teams"
          >
            {recruiterActions}
          </p>
          <p className="text-[10px] text-[#64748B]">Recruiter actions</p>
        </div>
      </div>

      <Link
        className="inline-flex text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]"
        to="/app/profile"
      >
        Edit profile <span aria-hidden="true" className="ml-1">→</span>
      </Link>
    </Card>
  );
}

export function CandidateJobFilters({
  workMode,
  onWorkModeChange,
  salaryFloorLpa,
  onSalaryFloorChange,
  noticePeriod,
  onNoticePeriodChange,
}: {
  workMode: string;
  onWorkModeChange: (value: string) => void;
  salaryFloorLpa: string;
  onSalaryFloorChange: (value: string) => void;
  noticePeriod: CandidateNoticePeriod;
  onNoticePeriodChange: (value: CandidateNoticePeriod) => void;
}) {
  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="text-sm font-semibold text-[#0F172A]">Job preferences</h2>
        <p className="mt-0.5 text-[11px] text-[#64748B]">Filter roles that fit your next move.</p>
      </div>
      <label className="block text-xs font-medium text-[#475569]">
        Work mode
        <select
          className="field mt-1.5"
          value={workMode}
          onChange={(event) => onWorkModeChange(event.target.value)}
        >
          <option value="">All work modes</option>
          <option value="REMOTE">Remote</option>
          <option value="HYBRID">Hybrid</option>
          <option value="ONSITE">WFO</option>
        </select>
      </label>
      <label className="block text-xs font-medium text-[#475569]">
        Minimum salary (₹ LPA)
        <select
          className="field mt-1.5"
          value={salaryFloorLpa}
          onChange={(event) => onSalaryFloorChange(event.target.value)}
        >
          <option value="">Any salary</option>
          <option value="5">₹5 LPA+</option>
          <option value="10">₹10 LPA+</option>
          <option value="15">₹15 LPA+</option>
          <option value="20">₹20 LPA+</option>
        </select>
      </label>
      <label className="block text-xs font-medium text-[#475569]">
        Notice period
        <select
          className="field mt-1.5"
          value={noticePeriod}
          onChange={(event) => onNoticePeriodChange(event.target.value as CandidateNoticePeriod)}
        >
          <option value="">Any notice period</option>
          <option value="Immediate">Immediate</option>
          <option value="15 Days">15 Days</option>
          <option value="30 Days">30 Days</option>
        </select>
      </label>
      <p className="text-[10px] leading-4 text-[#64748B]">
        Salary filters use INR listings where available. Employers have not supplied notice-period
        requirements for every role.
      </p>
    </Card>
  );
}

export function ApplicationStatusTracker({ applications }: { applications: Application[] }) {
  const recentApplications = [...applications]
    .sort((left, right) => Date.parse(right.appliedAt) - Date.parse(left.appliedAt))
    .slice(0, 3);

  return (
    <Card className="space-y-4 p-4">
      <div>
        <h2 className="text-sm font-semibold text-[#0F172A]">Application tracker</h2>
        <p className="mt-0.5 text-[11px] text-[#64748B]">Live status from your applications.</p>
      </div>
      {recentApplications.length === 0 ? (
        <p className="text-xs leading-5 text-[#64748B]">
          Your application stages will appear here after you apply to a role.
        </p>
      ) : (
        <div className="space-y-5">
          {recentApplications.map((application) => {
            const job =
              typeof application.jobId === 'string' ? null : application.jobId;
            const currentStage =
              application.status === 'APPLIED'
                ? 0
                : application.status === 'SHORTLISTED'
                  ? 2
                  : application.status === 'INTERVIEW' || application.status === 'HIRED'
                    ? 3
                    : 0;
            const isClosed = ['REJECTED', 'WITHDRAWN'].includes(application.status);
            return (
              <article className="border-t border-[#E2E8F0] pt-3" key={application._id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#0F172A]">
                      {job?.title ?? 'Job application'}
                    </p>
                    <p className="truncate text-[10px] text-[#64748B]">
                      {job?.companyName ?? 'Company'}
                    </p>
                  </div>
                  <StatusBadge status={application.status} />
                </div>
                <ol aria-label={`Status timeline for ${job?.title ?? 'application'}`} className="mt-3 space-y-2">
                  {stages.map((stage, index) => {
                    const complete = index <= currentStage && !isClosed;
                    const applied = index === 0;
                    return (
                      <li className="flex items-center gap-2" key={stage}>
                        <span
                          aria-hidden="true"
                          className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[9px] ${
                            complete || (isClosed && applied)
                              ? 'border-[#4338CA] bg-[#4338CA] text-white'
                              : 'border-[#CBD5E1] bg-white text-transparent'
                          }`}
                        >
                          ✓
                        </span>
                        <span
                          className={`text-[10px] ${
                            complete || (isClosed && applied)
                              ? 'font-medium text-[#0F172A]'
                              : 'text-[#94A3B8]'
                          }`}
                        >
                          {stage}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {isClosed && (
                  <p className="mt-2 text-[11px] text-[#64748B]">
                    This application was {application.status.toLowerCase()}.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
      <Link
        className="inline-flex text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]"
        to="/app/applications"
      >
        View applications <span aria-hidden="true" className="ml-1">→</span>
      </Link>
    </Card>
  );
}

