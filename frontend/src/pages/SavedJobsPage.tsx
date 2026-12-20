import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
} from '../components/ui/Primitives';
import { api } from '../lib/api';
import type { Job } from '../types/job';

export function SavedJobsPage() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [message, setMessage] = useState('');

  const load = () =>
    api
      .get<{ data: { jobs: Array<{ jobId: Job }> } }>('/jobs/saved')
      .then(({ data }) => setJobs(data.data.jobs.map((item) => item.jobId).filter(Boolean)))
      .catch(() => setMessage('Unable to load saved jobs.'));

  useEffect(() => {
    void load();
  }, []);

  const remove = async (id: string) => {
    try {
      await api.delete(`/jobs/${id}/save`);
      await load();
    } catch {
      setMessage('Unable to remove saved job.');
    }
  };

  return (
    <PageShell maxWidth="5xl">
      <PageHeader
        backTo="/app/jobs"
        backLabel="Job search"
        title="Saved jobs"
        description="Roles you bookmarked to revisit or apply to later."
      />

      {message && <AlertBanner tone="error">{message}</AlertBanner>}

      {jobs.length === 0 ? (
        <EmptyState
          title="No saved jobs yet"
          description="Bookmark roles from the job marketplace to review them here."
          action={
            <Link className="button" to="/app/jobs">
              Browse jobs
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {jobs.map((job) => (
            <Card
              className="flex min-w-0 flex-wrap items-center justify-between gap-4"
              interactive
              key={job._id}
            >
              <div className="min-w-0">
                <Link
                  className="break-words text-[15px] font-semibold text-[#09090B] hover:text-[#2563EB]"
                  to={`/app/jobs/${job._id}`}
                >
                  {job.title}
                </Link>
                <p className="mt-1 text-xs text-[#52525B]">
                  {job.companyName} · {job.location}
                </p>
              </div>
              <button className="button" onClick={() => void remove(job._id)} type="button">
                Remove
              </button>
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}
