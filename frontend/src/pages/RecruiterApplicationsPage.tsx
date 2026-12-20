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
import { RecruiterApplicationsDesk } from './RecruiterApplicationsDesk';

export function RecruiterApplicationsPage() {
  return <RecruiterApplicationsDesk />;
}

export function RecruiterApplicationDetailsPage() {
  const { id } = useParams();
  const [application, setApplication] = useState<Application | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (id) {
      api
        .get<{ data: { application: Application } }>(`/applications/recruiter/${id}`)
        .then(({ data }) => setApplication(data.data.application))
        .catch(() => setMessage('Application not found.'));
    }
  }, [id]);

  if (!application) {
    return (
      <PageShell maxWidth="4xl">
        <PageHeader
          backTo="/app/recruiter/applications"
          backLabel="Applications"
          title="Application details"
        />
        {message ? <AlertBanner tone="error">{message}</AlertBanner> : <SkeletonList count={2} />}
      </PageShell>
    );
  }

  const candidateUser =
    typeof application.candidateId === 'string' ? null : application.candidateId;
  const job = typeof application.jobId === 'string' ? null : application.jobId;

  const downloadResume = async () => {
    const { data } = await api.get<Blob>(`/applications/recruiter/${application._id}/resume`, {
      responseType: 'blob',
    });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = application.resumeSnapshot.originalFilename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <PageShell maxWidth="4xl">
      <PageHeader
        backTo="/app/recruiter/applications"
        backLabel="Applications"
        title={candidateUser?.name ?? 'Candidate application'}
        description={`${candidateUser?.email ?? ''} · ${job?.title ?? ''}`}
        actions={
          <>
            <StatusBadge status={application.status} />
            <button className="button" onClick={() => void downloadResume()} type="button">
              Download submitted resume
            </button>
          </>
        }
      />

      <Card className="space-y-4">
        <h2 className="text-[15px] font-semibold text-[#0F172A]">Cover letter</h2>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#475569]">
          {application.coverLetter || 'No cover letter provided.'}
        </p>
      </Card>
    </PageShell>
  );
}
