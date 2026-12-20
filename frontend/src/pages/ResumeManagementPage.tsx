import { useEffect, useState } from 'react';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  SkeletonList,
  StatusBadge,
} from '../components/ui/Primitives';
import { api, apiErrorMessage, downloadBlob } from '../lib/api';
import type { Resume } from '../types/candidate';

export function ResumeManagementPage() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);

  const loadResumes = () =>
    api
      .get<{ data: { resumes: Resume[] } }>('/resumes')
      .then(({ data }) => {
        setResumes(data.data.resumes);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        setStatus('error');
        setMessage(apiErrorMessage(error, 'Unable to load resumes.'));
      });

  useEffect(() => {
    void loadResumes();
  }, []);

  const upload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
      setMessage('Only PDF files are accepted.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage('Resume must be 5 MB or smaller.');
      return;
    }
    setUploading(true);
    setMessage('');
    try {
      const form = new FormData();
      form.append('resume', file);
      await api.post('/resumes', form);
      setMessage('Resume uploaded.');
      await loadResumes();
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Resume upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  const setActive = async (id: string) => {
    try {
      await api.patch(`/resumes/${id}/active`);
      setMessage('Active resume updated.');
      await loadResumes();
    } catch {
      setMessage('Unable to update active resume.');
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this resume?')) return;
    try {
      await api.delete(`/resumes/${id}`);
      setMessage('Resume deleted.');
      await loadResumes();
    } catch {
      setMessage('Unable to delete resume.');
    }
  };

  const download = async (id: string, filename: string) => {
    try {
      const { data } = await api.get<Blob>(`/resumes/${id}`, { responseType: 'blob' });
      downloadBlob(data, filename);
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to download resume.'));
    }
  };

  return (
    <PageShell maxWidth="4xl">
      <PageHeader
        backTo="/app"
        title="Resume management"
        description="Keep a current PDF ready for applications, AI analysis, and mock interviews."
        actions={
          <label className="btn-primary cursor-pointer">
            {uploading ? 'Uploading...' : 'Upload PDF'}
            <input
              className="sr-only"
              type="file"
              accept="application/pdf,.pdf"
              disabled={uploading}
              onChange={(event) => void upload(event)}
            />
          </label>
        }
      />

      {message && status !== 'error' && (
        <AlertBanner
          tone={
            message.includes('failed') ||
            message.includes('Unable') ||
            message.includes('Only') ||
            message.includes('5 MB')
              ? 'error'
              : 'success'
          }
        >
          {message}
        </AlertBanner>
      )}

      {status === 'loading' && <SkeletonList count={3} />}
      {status === 'error' && <AlertBanner tone="error">{message}</AlertBanner>}

      {status === 'ready' && resumes.length === 0 && (
        <EmptyState
          title="No resumes uploaded yet"
          description="Upload a PDF (up to 5 MB) to unlock AI resume analysis and job applications."
        />
      )}

      {status === 'ready' && resumes.length > 0 && (
        <div className="space-y-4">
          {resumes.map((resume) => (
            <Card
              className="flex min-w-0 flex-wrap items-center justify-between gap-4"
              interactive
              key={resume.id}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="break-all text-[15px] font-semibold text-[#09090B]">
                    {resume.originalFilename}
                  </h2>
                  {resume.isActive && <StatusBadge status="ACTIVE" label="Active" />}
                </div>
                <p className="font-mono-num mt-1.5 text-xs text-[#71717A]">
                  {(resume.fileSize / 1024).toFixed(0)} KB ·{' '}
                  {new Date(resume.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  className="button"
                  onClick={() => void download(resume.id, resume.originalFilename)}
                  type="button"
                >
                  Download
                </button>
                {!resume.isActive && (
                  <button
                    className="button"
                    onClick={() => void setActive(resume.id)}
                    type="button"
                  >
                    Set active
                  </button>
                )}
                <button
                  className="button border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                  onClick={() => void remove(resume.id)}
                  type="button"
                >
                  Delete
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </PageShell>
  );
}
