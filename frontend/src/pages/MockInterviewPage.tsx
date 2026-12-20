import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertBanner,
  Card,
  PageHeader,
  PageShell,
  SkeletonList,
  StatusBadge,
} from '../components/ui/Primitives';
import { api, apiErrorMessage } from '../lib/api';
import type { Resume } from '../types/candidate';
import type {
  InterviewDifficulty,
  InterviewTurn,
  MockInterviewSession,
} from '../types/interview';

type SpeechRecognitionResultItem = {
  transcript: string;
};

type SpeechRecognitionResultList = {
  length: number;
  [index: number]: {
    isFinal: boolean;
    [index: number]: SpeechRecognitionResultItem;
  };
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: SpeechRecognitionResultList;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const DIFFICULTIES: InterviewDifficulty[] = ['Junior', 'Mid', 'Senior'];
const QUESTION_COUNTS = [3, 5, 7];

export function MockInterviewPage() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [sessions, setSessions] = useState<MockInterviewSession[]>([]);
  const [activeSession, setActiveSession] = useState<MockInterviewSession | null>(null);
  const [pendingSession, setPendingSession] = useState<MockInterviewSession | null>(null);
  const [latestFeedback, setLatestFeedback] = useState<InterviewTurn | null>(null);

  const [roleTitle, setRoleTitle] = useState('Full Stack Developer');
  const [difficulty, setDifficulty] = useState<InterviewDifficulty>('Mid');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [selectedResume, setSelectedResume] = useState('');
  const [answerText, setAnswerText] = useState('');

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = getSpeechRecognitionConstructor() !== null;

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors when recognition has already ended.
    }
    recognitionRef.current = null;
    setListening(false);
  };

  useEffect(() => {
    const load = async () => {
      try {
        const [resumeResponse, interviewResponse] = await Promise.all([
          api.get<{ data: { resumes: Resume[] } }>('/resumes'),
          api.get<{ data: { sessions: MockInterviewSession[] } }>('/ai/interviews'),
        ]);
        const availableResumes = Array.isArray(resumeResponse.data?.data?.resumes)
          ? resumeResponse.data.data.resumes
          : [];
        const pastSessions = Array.isArray(interviewResponse.data?.data?.sessions)
          ? interviewResponse.data.data.sessions
          : [];
        setResumes(availableResumes);
        setSessions(pastSessions);
        setSelectedResume(availableResumes.find((resume) => resume.isActive)?.id ?? '');
      } catch {
        setMessage('Unable to load your resumes and mock interview history.');
      } finally {
        setLoading(false);
      }
    };
    void load();
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, []);

  const toggleSpeech = () => {
    if (listening) {
      stopListening();
      return;
    }
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) return;

    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          transcript += `${event.results[i][0]?.transcript ?? ''} `;
        }
      }
      const cleaned = transcript.trim();
      if (cleaned) {
        setAnswerText((prev) => (prev ? `${prev.trimEnd()} ${cleaned}` : cleaned));
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const upsertSessionInList = (session: MockInterviewSession) => {
    setSessions((prev) => [session, ...prev.filter((item) => item._id !== session._id)]);
  };

  const startInterview = async () => {
    const trimmedRole = roleTitle.trim();
    if (trimmedRole.length < 2) {
      setMessage('Enter a target role title (at least 2 characters).');
      return;
    }
    setStarting(true);
    setMessage('');
    try {
      const { data } = await api.post<{ data: { session: MockInterviewSession } }>(
        '/ai/interviews/start',
        {
          role_title: trimmedRole,
          difficulty,
          resume_id: selectedResume || null,
          question_count: questionCount,
        },
      );
      const created = data.data.session;
      setActiveSession(created);
      setPendingSession(null);
      setLatestFeedback(null);
      setAnswerText('');
      upsertSessionInList(created);
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to start mock interview right now.'));
    } finally {
      setStarting(false);
    }
  };

  const submitAnswer = async () => {
    if (!activeSession) return;
    const trimmed = answerText.trim();
    if (!trimmed) {
      setMessage('Please enter or record an answer before submitting.');
      return;
    }
    stopListening();
    setSubmitting(true);
    setMessage('');
    try {
      const { data } = await api.post<{ data: { session: MockInterviewSession } }>(
        `/ai/interviews/${activeSession._id}/answer`,
        { answer_text: trimmed },
      );
      const updated = data.data.session;
      const lastTurn = updated.turns[updated.turns.length - 1] ?? null;
      setPendingSession(updated);
      setLatestFeedback(lastTurn);
      upsertSessionInList(updated);
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to evaluate your answer right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  const advanceToNext = () => {
    if (!pendingSession) return;
    setActiveSession(pendingSession);
    setPendingSession(null);
    setLatestFeedback(null);
    setAnswerText('');
    setMessage('');
  };

  const openSession = async (sessionId: string) => {
    setMessage('');
    try {
      const { data } = await api.get<{ data: { session: MockInterviewSession } }>(
        `/ai/interviews/${sessionId}`,
      );
      setActiveSession(data.data.session);
      setPendingSession(null);
      setLatestFeedback(null);
      setAnswerText('');
    } catch (error) {
      setMessage(apiErrorMessage(error, 'Unable to load mock interview session.'));
    }
  };

  const resetToSetup = () => {
    stopListening();
    setActiveSession(null);
    setPendingSession(null);
    setLatestFeedback(null);
    setAnswerText('');
    setMessage('');
  };

  if (loading) {
    return (
      <PageShell>
        <PageHeader backTo="/app" title="AI Mock Interview Studio" />
        <SkeletonList count={3} />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader
        backTo="/app"
        title="AI Mock Interview Studio"
        description="Practice role-specific technical and behavioral interviews with instant Gemini scoring."
        actions={
          <>
            {activeSession && (
              <button className="button" onClick={resetToSetup} type="button">
                All interviews
              </button>
            )}
            <Link className="button" to="/app/resumes">
              Manage resumes
            </Link>
          </>
        }
      />

      {message && <AlertBanner tone="error">{message}</AlertBanner>}

      {!activeSession && (
        <SetupAndHistoryView
          difficulty={difficulty}
          onDifficultyChange={setDifficulty}
          onOpenSession={(id) => void openSession(id)}
          onQuestionCountChange={setQuestionCount}
          onResumeChange={setSelectedResume}
          onRoleTitleChange={setRoleTitle}
          onStart={() => void startInterview()}
          questionCount={questionCount}
          resumes={resumes}
          roleTitle={roleTitle}
          selectedResume={selectedResume}
          sessions={sessions}
          starting={starting}
        />
      )}

      {activeSession && activeSession.status === 'IN_PROGRESS' && activeSession.currentQuestion && (
        <LiveInterviewRoom
          answerText={answerText}
          latestFeedback={latestFeedback}
          listening={listening}
          onAnswerChange={setAnswerText}
          onNext={advanceToNext}
          onSubmit={() => void submitAnswer()}
          onToggleSpeech={toggleSpeech}
          pendingSession={pendingSession}
          session={activeSession}
          speechSupported={speechSupported}
          submitting={submitting}
        />
      )}

      {activeSession && activeSession.status === 'COMPLETED' && (
        <ScorecardView onNewInterview={resetToSetup} session={activeSession} />
      )}
    </PageShell>
  );
}

function SetupAndHistoryView({
  roleTitle,
  onRoleTitleChange,
  difficulty,
  onDifficultyChange,
  questionCount,
  onQuestionCountChange,
  selectedResume,
  onResumeChange,
  resumes,
  sessions,
  starting,
  onStart,
  onOpenSession,
}: {
  roleTitle: string;
  onRoleTitleChange: (value: string) => void;
  difficulty: InterviewDifficulty;
  onDifficultyChange: (value: InterviewDifficulty) => void;
  questionCount: number;
  onQuestionCountChange: (value: number) => void;
  selectedResume: string;
  onResumeChange: (value: string) => void;
  resumes: Resume[];
  sessions: MockInterviewSession[];
  starting: boolean;
  onStart: () => void;
  onOpenSession: (id: string) => void;
}) {
  return (
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <Card className="min-w-0 space-y-6">
        <div className="border-b border-[#E4E4E7] pb-4">
          <p className="font-mono-num text-[11px] font-medium text-[#2563EB]">NEW SESSION</p>
          <h2 className="mt-1 text-lg font-semibold text-[#09090B]">Configure your interview</h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Target role</span>
            <input
              className="field mt-1.5"
              onChange={(e) => onRoleTitleChange(e.target.value)}
              placeholder="e.g. Full Stack MERN Developer"
              type="text"
              value={roleTitle}
            />
          </label>

          <label className="block text-xs font-medium text-[#52525B]">
            <span>Resume context (optional)</span>
            <select
              className="field mt-1.5"
              onChange={(e) => onResumeChange(e.target.value)}
              value={selectedResume}
            >
              <option value="">No resume (role-based only)</option>
              {resumes.map((resume) => (
                <option key={resume.id} value={resume.id}>
                  {resume.originalFilename}
                  {resume.isActive ? ' (Active)' : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <span className="block text-xs font-medium text-[#52525B]">Difficulty level</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {DIFFICULTIES.map((level) => (
                <button
                  className={`min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-all duration-150 ${
                    difficulty === level
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#09090B]'
                  }`}
                  key={level}
                  onClick={() => onDifficultyChange(level)}
                  type="button"
                >
                  {level}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#52525B]">Question count</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUESTION_COUNTS.map((count) => (
                <button
                  className={`font-mono-num min-h-[44px] rounded-lg border px-3.5 py-2 text-xs font-medium transition-all duration-150 ${
                    questionCount === count
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B] hover:border-[#D4D4D8] hover:text-[#09090B]'
                  }`}
                  key={count}
                  onClick={() => onQuestionCountChange(count)}
                  type="button"
                >
                  {count} Qs
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          className="btn-primary w-full px-5 py-2.5 sm:w-auto"
          disabled={starting}
          onClick={onStart}
          type="button"
        >
          {starting ? 'Preparing first question...' : 'Start mock interview'}
        </button>
      </Card>

      <Card className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#E4E4E7] pb-4">
          <h2 className="text-[15px] font-semibold text-[#09090B]">Past sessions</h2>
          <span className="font-mono-num text-xs text-[#71717A]">{sessions.length}</span>
        </div>

        {sessions.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#71717A]">
            No sessions yet. Start your first mock interview on the left.
          </p>
        ) : (
          <div className="space-y-3">
            {sessions.map((item) => (
              <button
                className="w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4 text-left transition-all duration-150 hover:border-[#D4D4D8] hover:bg-white"
                key={item._id}
                onClick={() => onOpenSession(item._id)}
                type="button"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-medium text-[#09090B]">{item.roleTitle}</h3>
                    <p className="font-mono-num mt-1 text-[11px] text-[#52525B]">
                      {item.difficulty} · {item.turns.length}/{item.questionCount} answered
                    </p>
                  </div>
                  {item.status === 'COMPLETED' && item.scorecard ? (
                    <span className="font-mono-num shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                      {item.scorecard.overall_score}/100
                    </span>
                  ) : (
                    <StatusBadge status="IN_PROGRESS" label="In progress" />
                  )}
                </div>
                <p className="font-mono-num mt-2 text-[11px] text-[#71717A]">
                  {new Date(item.createdAt).toLocaleString()}
                </p>
              </button>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function LiveInterviewRoom({
  session,
  pendingSession,
  latestFeedback,
  answerText,
  onAnswerChange,
  submitting,
  listening,
  speechSupported,
  onToggleSpeech,
  onSubmit,
  onNext,
}: {
  session: MockInterviewSession;
  pendingSession: MockInterviewSession | null;
  latestFeedback: InterviewTurn | null;
  answerText: string;
  onAnswerChange: (value: string) => void;
  submitting: boolean;
  listening: boolean;
  speechSupported: boolean;
  onToggleSpeech: () => void;
  onSubmit: () => void;
  onNext: () => void;
}) {
  const current = session.currentQuestion;
  if (!current) return null;

  const progressPct = Math.round((current.index / session.questionCount) * 100);
  const showingFeedback = Boolean(latestFeedback && pendingSession);
  const paddedIndex = String(current.index).padStart(2, '0');
  const paddedTotal = String(session.questionCount).padStart(2, '0');

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
      <Card className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-num rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
              {paddedIndex} / {paddedTotal}
            </span>
            <StatusBadge status="neutral" label={current.topic} />
          </div>
          <span className="font-mono-num min-w-0 break-words text-xs text-[#71717A]">
            {session.roleTitle} · {session.difficulty}
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E4E4E7]">
          <div
            className="h-full rounded-full bg-[#18181B] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div>
          <p className="font-mono-num text-[11px] font-medium tracking-wider text-[#2563EB] uppercase">
            Interviewer prompt
          </p>
          <p className="mt-2 text-lg leading-relaxed font-medium text-[#09090B]">
            {current.question}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#52525B]" htmlFor="interview-answer">
              Your answer
            </label>
            {speechSupported ? (
              <button
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-all duration-150 ${
                  listening
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-[#E4E4E7] bg-white text-[#52525B] hover:border-[#D4D4D8] hover:text-[#09090B]'
                }`}
                disabled={submitting || showingFeedback}
                onClick={onToggleSpeech}
                type="button"
              >
                {listening ? 'Stop mic (listening...)' : 'Use voice mic'}
              </button>
            ) : (
              <span className="text-xs text-[#71717A]">Voice input unavailable</span>
            )}
          </div>

          <textarea
            className="field min-h-[170px] resize-y"
            disabled={submitting || showingFeedback}
            id="interview-answer"
            onChange={(e) => onAnswerChange(e.target.value)}
            placeholder="Structure your response clearly with concrete examples, trade-offs, and outcomes..."
            value={answerText}
          />
        </div>

        {!showingFeedback && (
          <button
            className="btn-primary px-5 py-2.5"
            disabled={submitting || !answerText.trim()}
            onClick={onSubmit}
            type="button"
          >
            {submitting ? 'Evaluating answer...' : 'Submit answer'}
          </button>
        )}
      </Card>

      <div className="space-y-6">
        {showingFeedback && latestFeedback && pendingSession ? (
          <Card className="space-y-4 border-blue-200 bg-blue-50/40">
            <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E7] pb-3">
              <h3 className="text-[15px] font-semibold text-[#09090B]">Instant AI Feedback</h3>
              <span className="font-mono-num rounded-md border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-sm font-semibold text-blue-700">
                {latestFeedback.score}/100
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#09090B]">{latestFeedback.feedback}</p>
            <button className="btn-primary w-full" onClick={onNext} type="button">
              {pendingSession.status === 'COMPLETED'
                ? 'View final scorecard →'
                : 'Next question →'}
            </button>
          </Card>
        ) : (
          <Card className="space-y-3">
            <p className="font-mono-num text-[11px] font-medium text-[#71717A]">SESSION GUIDE</p>
            <h3 className="text-[15px] font-semibold text-[#09090B]">Answering with signal</h3>
            <ul className="space-y-2 text-xs leading-relaxed text-[#52525B]">
              <li>• Lead with the architectural or behavioral decision.</li>
              <li>• Explain trade-offs, constraints, and measurable outcomes.</li>
              <li>• Submit to receive an instant rubric score before advancing.</li>
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

function ScorecardView({
  session,
  onNewInterview,
}: {
  session: MockInterviewSession;
  onNewInterview: () => void;
}) {
  const scorecard = session.scorecard;
  if (!scorecard) return null;

  return (
    <section className="space-y-6">
      <div className="grid min-w-0 gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <Card className="flex flex-col items-center justify-center border-blue-200 bg-blue-50/40 text-center">
          <p className="text-xs font-medium text-[#52525B]">Overall score</p>
          <p className="font-mono-num mt-2 text-5xl font-semibold tracking-tight text-[#09090B]">
            {scorecard.overall_score}
          </p>
          <p className="font-mono-num mt-1 text-xs text-[#71717A]">/ 100</p>
        </Card>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#09090B]">Interview Summary</h2>
            <span className="font-mono-num text-xs text-[#71717A]">
              {session.roleTitle} · {session.difficulty}
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#52525B]">{scorecard.summary}</p>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="text-[15px] font-semibold text-[#09090B]">Strengths</h2>
          <ul className="mt-3 space-y-2 text-sm text-emerald-700">
            {(scorecard.strengths ?? []).map((item, idx) => (
              <li className="flex gap-2.5" key={`${item}-${idx}`}>
                <span className="text-[#71717A]">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="text-[15px] font-semibold text-[#09090B]">Areas to improve</h2>
          <ul className="mt-3 space-y-2 text-sm text-amber-700">
            {(scorecard.improvements ?? []).map((item, idx) => (
              <li className="flex gap-2.5" key={`${item}-${idx}`}>
                <span className="text-[#71717A]">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
          <h2 className="text-lg font-semibold text-[#09090B]">
            Question-by-question breakdown
          </h2>
          <button className="btn-primary w-full sm:w-auto" onClick={onNewInterview} type="button">
            Start new interview
          </button>
        </div>
        <div className="space-y-4">
          {(session.turns ?? []).map((turn) => (
            <article
              className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-5"
              key={turn.index}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-num text-xs font-semibold text-[#2563EB]">
                  Q{String(turn.index).padStart(2, '0')} · {turn.topic}
                </span>
                <span className="font-mono-num rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                  {turn.score}/100
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-[#09090B]">{turn.question}</p>
              <p className="mt-3 text-sm text-[#52525B]">
                <span className="font-medium text-[#71717A]">Your answer: </span>
                {turn.answer}
              </p>
              <p className="mt-2 text-sm text-[#09090B]">
                <span className="font-medium text-[#2563EB]">AI feedback: </span>
                {turn.feedback}
              </p>
            </article>
          ))}
        </div>
      </Card>
    </section>
  );
}
