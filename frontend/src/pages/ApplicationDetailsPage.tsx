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
import type { Application } from '../types/application';

export function ApplicationDetailsPage() {
  const { id } = useParams();
  const [application, setApplication] = useState<Application | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (id) {
      api
        .get<{ data: { application: Application } }>(`/applications/mine/${id}`)
        .then(({ data }) => setApplication(data.data.application))
        .catch(() => setError('Application not found.'));
    }
  }, [id]);

  if (!application) {
    return (
      <PageShell maxWidth="4xl">
        <PageHeader
          backTo="/app/applications"
          backLabel="My applications"
          title="Application details"
        />
        {error ? <AlertBanner tone="error">{error}</AlertBanner> : <SkeletonList count={2} />}
      </PageShell>
    );
  }

  const job = typeof application.jobId === 'string' ? null : application.jobId;

  return (
    <PageShell maxWidth="4xl">
      <PageHeader
        backTo="/app/applications"
        backLabel="My applications"
        title={job?.title ?? 'Application'}
        description={`${job?.companyName ?? ''} · Applied ${new Date(
          application.appliedAt,
        ).toLocaleDateString()}`}
        actions={<StatusBadge status={application.status} />}
      />

      <Card className="space-y-6">
        <dl className="grid gap-6 border-b border-[#E4E4E7] pb-6 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-[#71717A]">Resume used</dt>
            <dd className="mt-1 text-sm text-[#09090B]">
              {application.resumeSnapshot.originalFilename}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#71717A]">Last updated</dt>
            <dd className="font-mono-num mt-1 text-sm text-[#09090B]">
              {new Date(application.updatedAt).toLocaleDateString()}
            </dd>
          </div>
        </dl>

        <div>
          <h2 className="text-[15px] font-semibold text-[#09090B]">Cover letter</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#52525B]">
            {application.coverLetter || 'No cover letter provided.'}
          </p>
        </div>
      </Card>
    </PageShell>
  );
}
