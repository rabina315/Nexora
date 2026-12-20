export type CandidateProfile = {
  _id?: string;
  userId?: string;
  fullName: string;
  phone?: string;
  location?: string;
  bio?: string;
  avatarUrl?: string;
  skills: string[];
  education: Array<{ institution: string; degree: string; fieldOfStudy?: string; startYear?: number; endYear?: number }>;
  experience: Array<{ company: string; title: string; startDate?: string; endDate?: string; description?: string }>;
  projects: Array<{ name: string; description?: string; url?: string; technologies: string[] }>;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  targetJobRole?: string;
};

export type Resume = {
  id: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  isActive: boolean;
  createdAt: string;
};
