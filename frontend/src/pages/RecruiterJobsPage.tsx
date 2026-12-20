import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  StatusBadge,
} from '../components/ui/Primitives';
import { api, apiErrorMessage } from '../lib/api';
import type { Job } from '../types/job';

type CandidateMatch = {
  candidateId: string;
  matchPercentage: number;
  matchedSkills: string[];
  missingSkills: string[];
};

export function RecruiterJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [message, setMessage] = useState('');
  const [matches, setMatches] = useState<Record<string, CandidateMatch[]>>({});
  const [expandedMatches, setExpandedMatches] = useState<string | null>(null);
  const [matchesLoading, setMatchesLoading] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = () =>
    api
      .get<{ data: { jobs: Job[] } }>('/jobs/mine')
      .then(({ data }) => setJobs(data.data.jobs))
      .catch((error) => setMessage(apiErrorMessage(error, 'Unable to load your jobs.')));

  useEffect(() => {
    void load();
  }, []);

  const close = async (id: string) => {
    if (!window.confirm('Close this job?')) return;
    try {
      await api.patch(`/jobs/${id}/status`, { status: 'CLOSED' });
      await load();
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to close job.'));
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this job posting? This cannot be undone.')) return;
    setDeletingId(id);
    setMessage('');
    try {
      await api.delete(`/jobs/${id}`);
      setJobs((current) => current.filter((job) => job._id !== id));
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to delete job.'));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleMatches = async (jobId: string) => {
    if (expandedMatches === jobId) {
      setExpandedMatches(null);
      return;
    }
    setExpandedMatches(jobId);
    if (matches[jobId]) return;
    setMatchesLoading(jobId);
    try {
      const { data } = await api.get<{ data: { matches: CandidateMatch[] } }>(
        `/jobs/${jobId}/matches?top_k=10`,
      );
      setMatches((current) => ({ ...current, [jobId]: data.data.matches }));
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to load candidate skill matches.'));
    } finally {
      setMatchesLoading(null);
    }
  };

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="Recruiter jobs"
        description="Create postings, manage job status, and inspect skill-ranked candidate matches."
        actions={
          <Link className="btn-primary" to="/app/recruiter/jobs/new">
            Create job
          </Link>
        }
      />

      {message && <AlertBanner tone="error">{message}</AlertBanner>}

      {jobs.length === 0 ? (
        <EmptyState
          title="No jobs created yet"
          description="Publish your first role to start receiving applications and skill matches."
          action={
            <Link className="btn-primary" to="/app/recruiter/jobs/new">
              Create job
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Card className="min-w-0" key={job._id}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="break-words text-[15px] font-semibold text-[#09090B]">
                      {job.title}
                    </h2>
                    <StatusBadge status={job.status} />
                  </div>
                  <p className="text-xs text-[#52525B]">
                    {job.companyName} · {job.location}
                  </p>
                </div>

                <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
                  <Link className="button" to={`/app/recruiter/jobs/${job._id}/edit`}>
                    Edit
                  </Link>
                  {job.status !== 'CLOSED' && (
                    <button className="button" onClick={() => void close(job._id)} type="button">
                      Close
                    </button>
                  )}
                  <button
                    className="button border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                    disabled={deletingId === job._id}
                    onClick={() => void remove(job._id)}
                    type="button"
                  >
                    {deletingId === job._id ? 'Deleting...' : 'Delete'}
                  </button>
                  <button
                    className="button"
                    aria-expanded={expandedMatches === job._id}
                    onClick={() => void toggleMatches(job._id)}
                    type="button"
                  >
                    {expandedMatches === job._id ? 'Hide matches' : 'Top candidate matches'}
                  </button>
                </div>
              </div>

              {expandedMatches === job._id && (
                <section className="mt-5 border-t border-[#E4E4E7] pt-5">
                  <h3 className="text-xs font-medium tracking-wider text-[#71717A] uppercase">
                    Top 10 by required skill match
                  </h3>
                  {matchesLoading === job._id ? (
                    <p className="mt-3 text-sm text-[#52525B]">Finding matches…</p>
                  ) : (matches[job._id] ?? []).length === 0 ? (
                    <p className="mt-3 text-sm text-[#71717A]">
                      No candidate profiles are available for matching yet.
                    </p>
                  ) : (
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      {matches[job._id].map((match, index) => (
                        <div
                          className="min-w-0 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4"
                          key={match.candidateId}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-mono-num text-[11px] text-[#71717A]">
                                RANK #{String(index + 1).padStart(2, '0')}
                              </p>
                              <p className="font-mono-num mt-0.5 break-all text-xs text-[#52525B]">
                                Candidate {match.candidateId}
                              </p>
                            </div>
                            <strong className="font-mono-num shrink-0 text-sm font-semibold text-[#2563EB]">
                              {match.matchPercentage}%
                            </strong>
                          </div>
                          <SkillGroup
                            title="Matched skills"
                            skills={match.matchedSkills}
                            tone="matched"
                          />
                          <SkillGroup
                            title="Missing skills"
                            skills={match.missingSkills}
                            tone="missing"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}

function SkillGroup({
  title,
  skills,
  tone,
}: {
  title: string;
  skills: string[];
  tone: 'matched' | 'missing';
}) {
  return (
    <div className="mt-3">
      <p className="text-[11px] text-[#71717A]">{title}</p>
      {skills.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {skills.map((skill) => (
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] ${
                tone === 'matched'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
              key={skill}
            >
              {skill}
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-xs text-[#71717A]">None</p>
      )}
    </div>
  );
}

export function RecruiterJobForm({ editId: providedId }: { editId?: string }) {
  const { id } = useParams();
  const editId = providedId || id;
  const [form, setForm] = useState({
    title: '',
    companyName: '',
    description: '',
    requiredSkills: '',
    preferredSkills: '',
    experienceLevel: 'ENTRY',
    location: '',
    employmentType: 'FULL_TIME',
    workMode: 'REMOTE',
    salaryMin: '',
    salaryMax: '',
    currency: 'USD',
    education: '',
    deadline: '',
  });
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (editId) {
      api
        .get<{ data: { job: Job } }>(`/jobs/${editId}`)
        .then(({ data }) => {
          const job = data.data.job;
          setForm({
            title: job.title,
            companyName: job.companyName,
            description: job.description,
            requiredSkills: job.requiredSkills.join(', '),
            preferredSkills: job.preferredSkills.join(', '),
            experienceLevel: job.experienceLevel,
            location: job.location,
            employmentType: job.employmentType,
            workMode: job.workMode,
            salaryMin: String(job.salaryMin ?? ''),
            salaryMax: String(job.salaryMax ?? ''),
            currency: job.currency,
            education: job.education ?? '',
            deadline: job.deadline.slice(0, 10),
          });
        })
        .catch(() => setMessage('Unable to load job.'));
    }
  }, [editId]);

  const update = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setMessage('');
    const payload = {
      ...form,
      requiredSkills: form.requiredSkills
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      preferredSkills: form.preferredSkills
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      salaryMin: form.salaryMin ? Number(form.salaryMin) : undefined,
      salaryMax: form.salaryMax ? Number(form.salaryMax) : undefined,
      deadline: new Date(form.deadline).toISOString(),
      status: 'ACTIVE',
    };
    try {
      if (editId) await api.patch(`/jobs/${editId}`, payload);
      else await api.post('/jobs', payload);
      setMessage('Job saved successfully.');
    } catch {
      setMessage('Unable to save job. Check the form details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PageShell maxWidth="4xl">
      <PageHeader
        backTo="/app/recruiter/jobs"
        backLabel="My jobs"
        title={editId ? 'Edit job' : 'Create job'}
        description="Define clear role requirements and skill signals for candidate matching."
      />

      <Card>
        <form className="grid min-w-0 grid-cols-1 gap-5 md:grid-cols-2" onSubmit={submit}>
          {[
            ['title', 'Title'],
            ['companyName', 'Company name'],
            ['location', 'Location'],
            ['requiredSkills', 'Required skills (comma separated)'],
            ['preferredSkills', 'Preferred skills (comma separated)'],
            ['salaryMin', 'Minimum salary'],
            ['salaryMax', 'Maximum salary'],
            ['education', 'Education'],
          ].map(([key, label]) => (
            <label className="block text-xs font-medium text-[#52525B]" key={key}>
              <span>{label}</span>
              <input
                required={['title', 'companyName', 'location', 'requiredSkills'].includes(key)}
                className="field mt-1.5"
                value={form[key as keyof typeof form]}
                onChange={(e) => update(key as keyof typeof form, e.target.value)}
              />
            </label>
          ))}

          <label className="block text-xs font-medium text-[#52525B] md:col-span-2">
            <span>Description</span>
            <textarea
              required
              className="field mt-1.5 min-h-36"
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
            />
          </label>

          <SelectField
            label="Experience"
            value={form.experienceLevel}
            options={['ENTRY', 'MID', 'SENIOR', 'LEAD']}
            onChange={(v) => update('experienceLevel', v)}
          />
          <SelectField
            label="Employment type"
            value={form.employmentType}
            options={['FULL_TIME', 'PART_TIME', 'INTERNSHIP', 'CONTRACT']}
            onChange={(v) => update('employmentType', v)}
          />
          <SelectField
            label="Work mode"
            value={form.workMode}
            options={['REMOTE', 'HYBRID', 'ONSITE']}
            onChange={(v) => update('workMode', v)}
          />

          <label className="block text-xs font-medium text-[#52525B]">
            <span>Deadline</span>
            <input
              required
              type="date"
              className="field mt-1.5"
              value={form.deadline}
              onChange={(e) => update('deadline', e.target.value)}
            />
          </label>

          <div className="flex flex-wrap items-center gap-4 pt-2 md:col-span-2">
            <button className="btn-primary px-5 py-2.5" disabled={isSubmitting} type="submit">
              {isSubmitting ? 'Saving...' : 'Save job'}
            </button>
            {message && (
              <span
                className={`text-sm ${
                  message.includes('Unable') ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {message}
              </span>
            )}
          </div>
        </form>
      </Card>
    </PageShell>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-xs font-medium text-[#52525B]">
      <span>{label}</span>
      <select className="field mt-1.5" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}
