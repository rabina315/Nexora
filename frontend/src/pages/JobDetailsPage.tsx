import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  PageHeader,
  PageShell,
  SkeletonList,
  StatusBadge,
} from '../components/ui/Primitives';
import { api } from '../lib/api';
import { useAppSelector } from '../store/hooks';
import type { Resume } from '../types/candidate';
import type { Job } from '../types/job';

export function JobDetailsPage() {
  const { id } = useParams();
  const role = useAppSelector((state) => state.auth.user?.role);
  const [job, setJob] = useState<Job | null>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [resumeId, setResumeId] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [applied, setApplied] = useState(false);
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!id) return;
    api
      .get<{ data: { job: Job } }>(`/jobs/${id}`)
      .then(({ data }) => setJob(data.data.job))
      .catch(() => setMessage('Job not found or no longer active.'));
    if (role === 'candidate') {
      api
        .get<{ data: { resumes: Resume[] } }>('/resumes')
        .then(({ data }) => {
          setResumes(data.data.resumes);
          const active = data.data.resumes.find((resume) => resume.isActive);
          if (active) setResumeId(active.id);
        })
        .catch(() => undefined);
    }
  }, [id, role]);

  if (!job) {
    return (
      <PageShell maxWidth="5xl">
        <PageHeader backTo="/app/jobs" backLabel="Job search" title="Role details" />
        {message ? <AlertBanner tone="error">{message}</AlertBanner> : <SkeletonList count={2} />}
      </PageShell>
    );
  }

  const save = async () => {
    try {
      await api.post(`/jobs/${job._id}/save`);
      setMessage('Job saved.');
    } catch {
      setMessage('This job may already be saved.');
    }
  };

  const apply = async () => {
    if (!resumeId) {
      setMessage('Upload and select an active resume before applying.');
      return;
    }
    setApplying(true);
    try {
      await api.post('/applications', { jobId: job._id, resumeId, coverLetter });
      setApplied(true);
      setMessage('Application submitted successfully.');
    } catch {
      setMessage('Unable to apply. You may already have an application for this job.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <PageShell maxWidth="5xl">
      <PageHeader
        backTo="/app/jobs"
        backLabel="Job search"
        title={job.title}
        description={`${job.companyName} · ${job.location}`}
        actions={
          role === 'candidate' ? (
            <>
              <button className="button" onClick={() => void save()} type="button">
                Save job
              </button>
              <button
                className="btn-primary"
                disabled={applied || applying}
                onClick={() => void apply()}
                type="button"
              >
                {applied ? 'Applied' : applying ? 'Applying...' : 'Apply now'}
              </button>
            </>
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        <StatusBadge status="neutral" label={job.employmentType} />
        <StatusBadge status="neutral" label={job.workMode} />
        <StatusBadge status="neutral" label={job.experienceLevel} />
      </div>

      {message && (
        <AlertBanner
          tone={
            message.includes('Unable') || message.includes('before') ? 'error' : 'success'
          }
        >
          {message}
        </AlertBanner>
      )}

      <div className="grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="min-w-0 space-y-6">
          <div>
            <h2 className="text-[15px] font-semibold text-[#09090B]">About the role</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#52525B]">
              {job.description}
            </p>
          </div>

          <div className="border-t border-[#E4E4E7] pt-6">
            <h2 className="text-[15px] font-semibold text-[#09090B]">Required skills</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {job.requiredSkills.map((skill) => (
                <span
                  className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                  key={skill}
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>

          {job.preferredSkills.length > 0 && (
            <div className="border-t border-[#E4E4E7] pt-6">
              <h2 className="text-[15px] font-semibold text-[#09090B]">Preferred skills</h2>
              <p className="mt-2 text-sm text-[#52525B]">{job.preferredSkills.join(' · ')}</p>
            </div>
          )}
        </Card>

        <aside className="min-w-0 space-y-6">
          <Card className="space-y-4">
            <h2 className="text-xs font-medium tracking-wider text-[#71717A] uppercase">
              Role metadata
            </h2>
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs text-[#71717A]">Salary</dt>
                <dd className="font-mono-num mt-1 text-[#09090B]">
                  {job.salaryMin || job.salaryMax
                    ? `${job.currency} ${job.salaryMin ?? ''} - ${job.salaryMax ?? ''}`
                    : 'Not listed'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#71717A]">Deadline</dt>
                <dd className="font-mono-num mt-1 text-[#09090B]">
                  {new Date(job.deadline).toLocaleDateString()}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#71717A]">Posted</dt>
                <dd className="font-mono-num mt-1 text-[#09090B]">
                  {new Date(job.createdAt).toLocaleDateString()}
                </dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>

      {role === 'candidate' && (
        <Card className="space-y-5">
          <h2 className="text-lg font-semibold text-[#09090B]">Submit application</h2>
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Active resume</span>
            <select
              className="field mt-1.5"
              value={resumeId}
              onChange={(event) => setResumeId(event.target.value)}
            >
              <option value="">Select an active resume</option>
              {resumes
                .filter((resume) => resume.isActive)
                .map((resume) => (
                  <option key={resume.id} value={resume.id}>
                    {resume.originalFilename}
                  </option>
                ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Cover letter (optional)</span>
            <textarea
              className="field mt-1.5 min-h-28"
              maxLength={5000}
              placeholder="Briefly highlight relevant experience for this role..."
              value={coverLetter}
              onChange={(event) => setCoverLetter(event.target.value)}
            />
          </label>
        </Card>
      )}
    </PageShell>
  );
}
