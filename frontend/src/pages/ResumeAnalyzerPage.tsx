import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  SkeletonList,
} from '../components/ui/Primitives';
import { api, apiErrorMessage } from '../lib/api';
import type { ResumeAnalysis, ResumeAnalysisResult } from '../types/analysis';
import type { Resume } from '../types/candidate';

type RawResumeAnalysis = ResumeAnalysis & {
  analysis?: Partial<ResumeAnalysisResult>;
};

function normalizeAnalysis(raw: RawResumeAnalysis): ResumeAnalysis {
  const nested = raw.analysis ?? {};
  return {
    ...raw,
    ...nested,
    overallScore: nested.overallScore ?? raw.overallScore ?? 0,
    summary: nested.summary ?? raw.summary ?? '',
    skills: nested.skills ?? raw.skills ?? [],
    strengths: nested.strengths ?? raw.strengths ?? [],
    weaknesses: nested.weaknesses ?? raw.weaknesses ?? [],
    missingSkills: nested.missingSkills ?? raw.missingSkills ?? [],
    experienceAnalysis: nested.experienceAnalysis ?? raw.experienceAnalysis ?? '',
    projectAnalysis: nested.projectAnalysis ?? raw.projectAnalysis ?? '',
    educationAnalysis: nested.educationAnalysis ?? raw.educationAnalysis ?? '',
    suggestions: nested.suggestions ?? raw.suggestions ?? [],
    atsSuggestions: nested.atsSuggestions ?? raw.atsSuggestions ?? [],
    matchedSkills: nested.matchedSkills ?? raw.matchedSkills,
    improvements: nested.improvements ?? raw.improvements,
  };
}

export function ResumeAnalyzerPage() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [analyses, setAnalyses] = useState<ResumeAnalysis[]>([]);
  const [selectedResume, setSelectedResume] = useState('');
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [message, setMessage] = useState('');

  const load = async () => {
    try {
      const [resumeResponse, analysisResponse] = await Promise.all([
        api.get<{ data: { resumes: Resume[] } }>('/resumes'),
        api.get<{ data: { analyses: ResumeAnalysis[] } }>('/ai/resume/analyses'),
      ]);
      const available = Array.isArray(resumeResponse.data?.data?.resumes)
        ? resumeResponse.data.data.resumes
        : [];
      const history = Array.isArray(analysisResponse.data?.data?.analyses)
        ? analysisResponse.data.data.analyses
        : [];
      setResumes(available);
      setAnalyses(history);
      setSelectedResume(available.find((resume) => resume.isActive)?.id ?? '');
    } catch {
      setMessage('Unable to load your resumes and analysis history.');
    } finally {
      setLoading(false);
    }
  };

  // The effect synchronizes this screen with the API on first render.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    void load();
  }, []);

  const analyze = async () => {
    if (!selectedResume) {
      setMessage('Select an active resume first.');
      return;
    }
    setAnalyzing(true);
    setMessage('');
    setAnalysis(null);
    try {
      const { data } = await api.post<{ data: { analysis: RawResumeAnalysis } }>(
        '/ai/resume/analyze',
        { resumeId: selectedResume },
      );
      const normalized = normalizeAnalysis(data.data.analysis);
      setAnalysis(normalized);
      setAnalyses((current) => [normalized, ...current]);
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Resume analysis is temporarily unavailable.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const loadAnalysisDetail = async (id: string) => {
    try {
      const { data } = await api.get<{ data: { analysis: RawResumeAnalysis } }>(
        `/ai/resume/analyses/${id}`,
      );
      setAnalysis(normalizeAnalysis(data.data.analysis));
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to load analysis details.'));
    }
  };

  if (loading) {
    return (
      <PageShell>
        <PageHeader backTo="/app" title="AI Resume Analyzer" />
        <SkeletonList count={3} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="AI Resume Analyzer"
        description="Structured evaluation on clarity, verified skills, projects, and ATS readiness."
        actions={
          <Link className="button" to="/app/resumes">
            Manage resumes
          </Link>
        }
      />

      <Card className="space-y-5">
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
          <label className="w-full min-w-0 flex-1 text-xs font-medium text-[#52525B]">
            <span>Active resume</span>
            <select
              className="field mt-1.5"
              value={selectedResume}
              onChange={(event) => setSelectedResume(event.target.value)}
            >
              <option value="">Select a resume</option>
              {resumes
                .filter((resume) => resume.isActive)
                .map((resume) => (
                  <option key={resume.id} value={resume.id}>
                    {resume.originalFilename}
                  </option>
                ))}
            </select>
          </label>
          <button
            className="btn-primary w-full px-5 py-2.5 sm:w-auto"
            disabled={analyzing || !selectedResume}
            onClick={() => void analyze()}
            type="button"
          >
            {analyzing ? 'Analyzing resume...' : 'Analyze resume'}
          </button>
        </div>

        {message && <AlertBanner tone="error">{message}</AlertBanner>}

        {resumes.length === 0 && (
          <EmptyState
            title="No resumes uploaded yet"
            description="Upload a PDF resume to run your first AI analysis."
            action={
              <Link className="button" to="/app/resumes">
                Upload PDF
              </Link>
            }
          />
        )}
      </Card>

      {analysis && <AnalysisResult analysis={analysis} />}

      {analyses.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-[#09090B]">Analysis history</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {analyses.map((item) => (
              <button
                className="obsidian-surface obsidian-surface-interactive rounded-xl p-5 text-left"
                key={item._id}
                onClick={() => void loadAnalysisDetail(item._id)}
                type="button"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#52525B]">Score</span>
                  <strong className="font-mono-num text-sm font-semibold text-[#2563EB]">
                    {item.overallScore}/100
                  </strong>
                </div>
                <p className="font-mono-num mt-2 text-[11px] text-[#71717A]">
                  {new Date(item.createdAt).toLocaleString()}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  );
}

function AnalysisResult({ analysis }: { analysis: ResumeAnalysis }) {
  const improvements = analysis.improvements?.length
    ? analysis.improvements
    : (analysis.suggestions ?? []);

  return (
    <section className="space-y-6">
      <div className="grid min-w-0 gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <Card className="flex flex-col items-center justify-center border-blue-200 bg-blue-50/50 text-center">
          <p className="text-xs font-medium text-[#52525B]">Overall score</p>
          <p className="font-mono-num mt-2 text-5xl font-semibold tracking-tight text-[#09090B]">
            {analysis.overallScore}
          </p>
          <p className="font-mono-num mt-1 text-xs text-[#71717A]">/ 100</p>
        </Card>
        <Panel title="Executive summary">
          <p>{analysis.summary}</p>
        </Panel>
      </div>

      <div className="grid min-w-0 gap-6 md:grid-cols-2">
        {analysis.matchedSkills && (
          <ListPanel title="Matched skills" items={analysis.matchedSkills} tone="positive" />
        )}
        <ListPanel title="Strengths" items={analysis.strengths} tone="positive" />
        <ListPanel title="Weaknesses" items={analysis.weaknesses} tone="negative" />
        <ListPanel title="Missing skills" items={analysis.missingSkills} />
        <ListPanel title="Improvements" items={improvements} />
        <ListPanel title="ATS suggestions" items={analysis.atsSuggestions} />
      </div>

      <div className="grid min-w-0 gap-6 md:grid-cols-3">
        <Panel title="Experience analysis">
          <p>{analysis.experienceAnalysis}</p>
        </Panel>
        <Panel title="Project analysis">
          <p>{analysis.projectAnalysis}</p>
        </Panel>
        <Panel title="Education analysis">
          <p>{analysis.educationAnalysis}</p>
        </Panel>
      </div>
    </section>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="text-[15px] font-semibold text-[#09090B]">{title}</h2>
      <div className="mt-3 break-words text-sm leading-relaxed text-[#52525B]">{children}</div>
    </Card>
  );
}

function ListPanel({
  title,
  items = [],
  tone = 'normal',
}: {
  title: string;
  items?: string[];
  tone?: 'positive' | 'negative' | 'normal';
}) {
  const textTone =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
        ? 'text-rose-700'
        : 'text-[#52525B]';

  return (
    <Panel title={title}>
      <ul className={`space-y-2 text-sm ${textTone}`}>
        {(items ?? []).map((item, index) => (
          <li className="flex gap-2.5" key={`${item}-${index}`}>
            <span className="text-[#71717A]">•</span>
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
