export type CandidateWorkStatus = 'Experienced' | 'Fresher' | '';
export type CandidateNoticePeriod = 'Immediate' | '15 Days' | '30 Days' | '';

export type CandidatePreferences = {
  workStatus: CandidateWorkStatus;
  expectedCtcLpa: string;
  noticePeriod: CandidateNoticePeriod;
};

const STORAGE_KEY = 'hireai_candidate_preferences_v1';

export const defaultCandidatePreferences: CandidatePreferences = {
  workStatus: '',
  expectedCtcLpa: '',
  noticePeriod: '',
};

export function loadCandidatePreferences(): CandidatePreferences {
  let saved: string | null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Candidate preferences could not be read from local storage.', error);
    return defaultCandidatePreferences;
  }
  if (!saved) return defaultCandidatePreferences;

  try {
    const parsed: unknown = JSON.parse(saved);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('Stored candidate preferences are not an object.');
    }

    const values = parsed as Record<string, unknown>;
    return {
      workStatus:
        values.workStatus === 'Experienced' || values.workStatus === 'Fresher'
          ? values.workStatus
          : '',
      expectedCtcLpa:
        typeof values.expectedCtcLpa === 'string' ? values.expectedCtcLpa : '',
      noticePeriod:
        values.noticePeriod === 'Immediate' ||
        values.noticePeriod === '15 Days' ||
        values.noticePeriod === '30 Days'
          ? values.noticePeriod
          : '',
    };
  } catch (error) {
    console.warn('Invalid saved candidate preferences were cleared.', error);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (storageError) {
      console.warn('Invalid saved candidate preferences could not be cleared.', storageError);
    }
    return defaultCandidatePreferences;
  }
}

export function saveCandidatePreferences(preferences: CandidatePreferences): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
}
