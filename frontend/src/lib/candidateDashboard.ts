import type { Application } from '../types/application';
import type { CandidateProfile } from '../types/candidate';
import type { CandidatePreferences } from './candidatePreferences';

export function calculateProfileStrength(
  profile: CandidateProfile | null,
  email: string,
  preferences: CandidatePreferences,
  hasActiveResume: boolean,
  hasAtsScore: boolean,
): number {
  const completed = [
    Boolean(profile?.fullName.trim()),
    Boolean(email.trim()),
    Boolean(profile?.phone?.trim()),
    Boolean(preferences.workStatus),
    Boolean(profile?.targetJobRole?.trim()),
    Boolean(profile?.location?.trim()),
    Boolean(preferences.expectedCtcLpa),
    Boolean(preferences.noticePeriod),
    hasActiveResume,
    hasAtsScore,
  ].filter(Boolean).length;
  return Math.round((completed / 10) * 100);
}

export function recruiterActionCount(applications: Application[]): number {
  return applications.filter((application) =>
    ['SHORTLISTED', 'INTERVIEW', 'HIRED', 'REJECTED'].includes(application.status),
  ).length;
}

export function applicationJobId(application: Application): string | null {
  return typeof application.jobId === 'string' ? application.jobId : application.jobId._id;
}
