export type InterviewDifficulty = 'Junior' | 'Mid' | 'Senior';
export type InterviewStatus = 'IN_PROGRESS' | 'COMPLETED';

export type InterviewQuestion = {
  index: number;
  topic: string;
  question: string;
};

export type InterviewTurn = {
  index: number;
  topic: string;
  question: string;
  answer: string;
  score: number;
  feedback: string;
  answeredAt: string;
};

export type InterviewScorecard = {
  overall_score: number;
  summary: string;
  strengths: string[];
  improvements: string[];
};

export type MockInterviewSession = {
  _id: string;
  candidateId: string;
  resumeId?: string | null;
  resumeFilename?: string | null;
  roleTitle: string;
  difficulty: InterviewDifficulty;
  questionCount: number;
  status: InterviewStatus;
  currentQuestion: InterviewQuestion | null;
  turns: InterviewTurn[];
  scorecard: InterviewScorecard | null;
  provider: string;
  model: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
};
