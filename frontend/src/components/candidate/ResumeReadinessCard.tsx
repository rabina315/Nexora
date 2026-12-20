import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../ui/Primitives';
import { api, apiErrorMessage } from '../../lib/api';
import type { Resume } from '../../types/candidate';
import type { ResumeAnalysis, ResumeAnalysisResult } from '../../types/analysis';

type RawResumeAnalysis = Partial<ResumeAnalysis> & {
  analysis?: Partial<ResumeAnalysisResult>;
};

export type ResumeReadiness = {
  hasActiveResume: boolean;
  atsScore: number | null;
  verifiedSkills: string[];
};

const emptyReadiness: ResumeReadiness = {
  hasActiveResume: false,
  atsScore: null,
  verifiedSkills: [],
};

function extractReadiness(raw: RawResumeAnalysis): ResumeReadiness {
  const nested = raw.analysis ?? {};
  const overallScore = nested.overallScore ?? raw.overallScore;
  const skills = [
    ...(nested.matchedSkills ?? raw.matchedSkills ?? []),
    ...(nested.skills ?? raw.skills ?? []),
  ];
  return {
    hasActiveResume: true,
    atsScore:
      typeof overallScore === 'number'
        ? Math.max(0, Math.min(100, overallScore))
        : null,
    verifiedSkills: [...new Set(skills.map((skill) => skill.trim()).filter(Boolean))],
  };
}

export function ResumeReadinessCard({
  onReadinessChange,
}: {
  onReadinessChange: (readiness: ResumeReadiness) => void;
}) {
  const [readiness, setReadiness] = useState(emptyReadiness);
  const [activeResume, setActiveResume] = useState<Resume | null>(null);
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const updateReadiness = useCallback(
    (next: ResumeReadiness) => {
      setReadiness(next);
      onReadinessChange(next);
    },
    [onReadinessChange],
  );

  const load = useCallback(async () => {
    try {
      const { data } = await api.get<{ data: { resumes: Resume[] } }>('/resumes');
      const resumes = data.data.resumes;
      const active = resumes.find((resume) => resume.isActive) ?? null;
      setActiveResume(active);
      updateReadiness({ ...emptyReadiness, hasActiveResume: Boolean(active) });

      if (active) {
        try {
          const response = await api.get<{
            data: { analyses: RawResumeAnalysis[] };
          }>('/ai/resume/analyses');
          const latest = [...response.data.data.analyses]
            .filter((item) => item.resumeId === active.id)
            .sort(
              (left, right) =>
                Date.parse(right.createdAt ?? '') - Date.parse(left.createdAt ?? ''),
            )[0];
          if (latest) updateReadiness(extractReadiness(latest));
        } catch (error) {
          setMessage(apiErrorMessage(error, 'Resume is ready, but ATS history is unavailable.'));
        }
      }
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Resume services are unavailable right now.'));
    } finally {
      setLoading(false);
    }
  }, [updateReadiness]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const analyzeResume = async (resumeId: string): Promise<ResumeReadiness> => {
    const { data } = await api.post<{ data: { analysis: RawResumeAnalysis } }>(
      '/ai/resume/analyze',
      { resumeId },
    );
    return extractReadiness(data.data.analysis);
  };

  const uploadFile = async (file?: File) => {
    if (!file) return;
    setFileName(file.name);
    if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
      setMessage('Choose a PDF resume to upload.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage('Resume must be 5 MB or smaller.');
      return;
    }

    setPreviewUrl(URL.createObjectURL(file));
    setUploading(true);
    setMessage('');
    try {
      const form = new FormData();
      form.append('resume', file);
      await api.post('/resumes', form);

      const { data } = await api.get<{ data: { resumes: Resume[] } }>('/resumes');
      const resumes = data.data.resumes;
      const uploaded = [...resumes].sort(
        (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
      )[0];

      if (!uploaded) {
        setMessage('Resume uploaded, but it could not be found in your resume list.');
        return;
      }

      if (!uploaded.isActive) {
        await api.patch(`/resumes/${uploaded.id}/active`);
      }
      setActiveResume({ ...uploaded, isActive: true });
      updateReadiness({ ...emptyReadiness, hasActiveResume: true });

      try {
        updateReadiness(await analyzeResume(uploaded.id));
        setMessage('Resume uploaded and analyzed.');
      } catch (error) {
        setMessage(
          `Resume uploaded. ATS analysis is unavailable: ${apiErrorMessage(
            error,
            'try again later.',
          )}`,
        );
      }
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Resume upload failed. Your local file preview is preserved.'));
    } finally {
      setUploading(false);
    }
  };

  const runAnalysis = async () => {
    if (!activeResume) {
      setMessage('Upload a PDF resume before running ATS analysis.');
      return;
    }
    setUploading(true);
    setMessage('');
    try {
      updateReadiness(await analyzeResume(activeResume.id));
      setMessage('ATS analysis complete.');
    } catch (error) {
      setMessage(apiErrorMessage(error, 'ATS analysis is temporarily unavailable.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono-num text-xs font-semibold tracking-wide text-[#4338CA]">
            RESUME AUTO-PARSER
          </p>
          <h2 className="mt-1 text-lg font-semibold text-[#0F172A]">ATS readiness</h2>
        </div>
        <div className="text-right">
          <p className="font-mono-num text-3xl font-semibold text-[#4338CA]">
            {readiness.atsScore ?? '—'}
            <span className="text-xs font-medium text-[#64748B]"> / 100</span>
          </p>
          <p className="text-[10px] text-[#64748B]">Latest analysis</p>
        </div>
      </div>

      <label
        className={`block min-w-0 cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-colors sm:p-6 ${
          dragging
            ? 'border-[#4338CA] bg-indigo-50'
            : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
        }`}
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void uploadFile(event.dataTransfer.files[0]);
        }}
      >
        <input
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={uploading}
          onChange={(event) => {
            void uploadFile(event.target.files?.[0]);
            event.target.value = '';
          }}
          type="file"
        />
        <span aria-hidden="true" className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-white text-lg text-[#4338CA]">
          ↑
        </span>
        <span className="mt-2 block text-sm font-semibold text-[#0F172A]">
          {uploading ? 'Uploading or analyzing…' : 'Drop your PDF resume here'}
        </span>
        <span className="mt-1 block text-xs text-[#64748B]">or browse · PDF, up to 5 MB</span>
      </label>

      {(fileName || activeResume) && (
        <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-[#0F172A]">
              {fileName || activeResume?.originalFilename}
            </p>
            <p className="text-[10px] text-[#64748B]">
              {activeResume
                ? `${(activeResume.fileSize / 1024).toFixed(0)} KB · active resume`
                : 'Local file preview · not uploaded yet'}
            </p>
          </div>
          {activeResume && (
            <button
              className="button w-full px-2.5 py-1 text-[11px] sm:w-auto"
              disabled={uploading}
              onClick={() => void runAnalysis()}
              type="button"
            >
              Analyze now
            </button>
          )}
        </div>
      )}

      {previewUrl && (
        <object
          aria-label="Local PDF resume preview"
          className="h-56 w-full rounded-lg border border-[#E2E8F0] bg-white"
          data={previewUrl}
          type="application/pdf"
        >
          <p className="p-3 text-xs text-[#64748B]">Your browser cannot preview this PDF inline.</p>
        </object>
      )}

      {message && (
        <p aria-live="polite" className="text-xs leading-5 text-[#475569]" role="status">
          {message}
        </p>
      )}

      {readiness.verifiedSkills.length > 0 ? (
        <div>
          <p className="mb-2 text-xs font-semibold text-[#475569]">Verified skills from resume</p>
          <div className="flex flex-wrap gap-2">
            {readiness.verifiedSkills.map((skill) => (
              <span
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700"
                key={skill}
              >
                ✓ {skill}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#64748B]">
          {loading
            ? 'Checking your active resume…'
            : 'Upload and analyze a resume to extract verified skill chips.'}
        </p>
      )}

      <Link
        className="inline-flex text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]"
        to="/app/resumes"
      >
        Manage resumes <span aria-hidden="true" className="ml-1">→</span>
      </Link>
    </Card>
  );
}
