export type ResumeAnalysisResult = {
  overallScore: number;
  summary: string;
  skills: string[];
  strengths: string[];
  weaknesses: string[];
  missingSkills: string[];
  experienceAnalysis: string;
  projectAnalysis: string;
  educationAnalysis: string;
  suggestions: string[];
  atsSuggestions: string[];
  matchedSkills?: string[];
  improvements?: string[];
};

export type ResumeAnalysis = ResumeAnalysisResult & {
  _id: string;
  resumeId: string;
  resumeVersion: string;
  provider: string;
  model: string;
  promptVersion: string;
  createdAt: string;
  updatedAt: string;
};
