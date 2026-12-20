import { useCallback, useEffect, useState } from 'react';
import {
  ResumeReadinessCard,
  type ResumeReadiness,
} from '../components/candidate/ResumeReadinessCard';
import {
  AlertBanner,
  Card,
  PageHeader,
  PageShell,
  SkeletonList,
} from '../components/ui/Primitives';
import { api } from '../lib/api';
import {
  loadCandidatePreferences,
  saveCandidatePreferences,
  type CandidatePreferences,
} from '../lib/candidatePreferences';
import { calculateProfileStrength } from '../lib/candidateDashboard';
import { useAppSelector } from '../store/hooks';
import type { CandidateProfile } from '../types/candidate';

const emptyProfile: CandidateProfile = {
  fullName: '',
  phone: '',
  location: '',
  bio: '',
  avatarUrl: '',
  skills: [],
  education: [],
  experience: [],
  projects: [],
  linkedinUrl: '',
  githubUrl: '',
  portfolioUrl: '',
  targetJobRole: '',
};

export function CandidateProfilePage() {
  const user = useAppSelector((state) => state.auth.user);
  const [profile, setProfile] = useState<CandidateProfile>(emptyProfile);
  const [preferences, setPreferences] = useState<CandidatePreferences>(loadCandidatePreferences);
  const [readiness, setReadiness] = useState<ResumeReadiness>({
    hasActiveResume: false,
    atsScore: null,
    verifiedSkills: [],
  });
  const [skillsText, setSkillsText] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const profileStrength = calculateProfileStrength(
    profile,
    user?.email ?? '',
    preferences,
    readiness.hasActiveResume,
    readiness.atsScore !== null,
  );
  const updateReadiness = useCallback((value: ResumeReadiness) => setReadiness(value), []);

  useEffect(() => {
    api
      .get<{ data: { profile: CandidateProfile | null } }>('/candidates/profile')
      .then(({ data }) => {
        if (data.data.profile) {
          setProfile({ ...emptyProfile, ...data.data.profile });
          setSkillsText(data.data.profile.skills.join(', '));
        }
        setStatus('ready');
      })
      .catch(() => {
        setStatus('error');
        setMessage('Unable to load your profile.');
      });
  }, []);

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus('saving');
    setMessage('');
    try {
      const payload = {
        ...profile,
        skills: skillsText
          .split(',')
          .map((skill) => skill.trim())
          .filter(Boolean),
      };
      const { data } = await api.put<{ data: { profile: CandidateProfile } }>(
        '/candidates/profile',
        payload,
      );
      setProfile(data.data.profile);
      setSkillsText(data.data.profile.skills.join(', '));
      try {
        saveCandidatePreferences(preferences);
      } catch {
        setStatus('error');
        setMessage('Profile saved, but local hiring preferences could not be stored.');
        return;
      }
      setStatus('ready');
      setMessage('Profile saved successfully.');
    } catch {
      setStatus('error');
      setMessage('Please check your profile details and try again.');
    }
  };

  const updateEducation = (
    index: number,
    change: Partial<CandidateProfile['education'][number]>,
  ) =>
    setProfile((current) => ({
      ...current,
      education: current.education.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...change } : item,
      ),
    }));

  const updateExperience = (
    index: number,
    change: Partial<CandidateProfile['experience'][number]>,
  ) =>
    setProfile((current) => ({
      ...current,
      experience: current.experience.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...change } : item,
      ),
    }));

  const updateProject = (index: number, change: Partial<CandidateProfile['projects'][number]>) =>
    setProfile((current) => ({
      ...current,
      projects: current.projects.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...change } : item,
      ),
    }));

  if (status === 'loading') {
    return (
      <PageShell maxWidth="4xl">
        <PageHeader backTo="/app" title="Candidate profile" />
        <SkeletonList count={3} />
      </PageShell>
    );
  }

  if (status === 'error' && !profile.fullName) {
    return (
      <PageShell maxWidth="4xl">
        <PageHeader backTo="/app" title="Candidate profile" />
        <AlertBanner tone="error">{message}</AlertBanner>
      </PageShell>
    );
  }

  return (
    <PageShell maxWidth="4xl">
      <PageHeader
        backTo="/app"
        title="Candidate profile"
        description="Build your profile, set hiring preferences, and check your resume readiness."
      />

      <Card className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#0F172A]">Live profile strength</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Complete your profile and analyze a resume to improve your readiness.
            </p>
          </div>
          <span className="font-mono-num text-xl font-semibold text-[#4338CA]">
            {profileStrength}%
          </span>
        </div>
        <div
          aria-label={`Profile strength ${profileStrength}%`}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={profileStrength}
          className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-[#4338CA] transition-[width]"
            style={{ width: `${profileStrength}%` }}
          />
        </div>
      </Card>

      <form className="space-y-8" onSubmit={saveProfile}>
        <Card className="grid min-w-0 gap-5 grid-cols-1 md:grid-cols-2">
          <TextField
            label="Full name"
            value={profile.fullName}
            onChange={(value) => setProfile({ ...profile, fullName: value })}
            required
          />
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Email</span>
            <input className="field mt-1.5" readOnly value={user?.email ?? ''} />
          </label>
          <TextField
            label="Phone"
            value={profile.phone ?? ''}
            onChange={(value) => setProfile({ ...profile, phone: value })}
          />
          <TextField
            label="Target job role"
            value={profile.targetJobRole ?? ''}
            onChange={(value) => setProfile({ ...profile, targetJobRole: value })}
          />
          <TextField
            label="Preferred city"
            value={profile.location ?? ''}
            onChange={(value) => setProfile({ ...profile, location: value })}
          />
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Work status</span>
            <select
              className="field mt-1.5"
              value={preferences.workStatus}
              onChange={(event) =>
                setPreferences((current) => ({
                  ...current,
                  workStatus: event.target.value as CandidatePreferences['workStatus'],
                }))
              }
            >
              <option value="">Select work status</option>
              <option value="Experienced">Experienced</option>
              <option value="Fresher">Fresher</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Expected CTC (₹ LPA)</span>
            <input
              className="field mt-1.5"
              min="0"
              placeholder="e.g. 12"
              step="0.1"
              type="number"
              value={preferences.expectedCtcLpa}
              onChange={(event) =>
                setPreferences((current) => ({
                  ...current,
                  expectedCtcLpa: event.target.value,
                }))
              }
            />
          </label>
          <label className="block text-xs font-medium text-[#52525B]">
            <span>Notice period</span>
            <select
              className="field mt-1.5"
              value={preferences.noticePeriod}
              onChange={(event) =>
                setPreferences((current) => ({
                  ...current,
                  noticePeriod: event.target.value as CandidatePreferences['noticePeriod'],
                }))
              }
            >
              <option value="">Select notice period</option>
              <option value="Immediate">Immediate</option>
              <option value="15 Days">15 Days</option>
              <option value="30 Days">30 Days</option>
            </select>
          </label>
          <TextField
            label="Avatar URL"
            type="url"
            value={profile.avatarUrl ?? ''}
            onChange={(value) => setProfile({ ...profile, avatarUrl: value })}
          />
          <TextField
            label="LinkedIn URL"
            type="url"
            value={profile.linkedinUrl ?? ''}
            onChange={(value) => setProfile({ ...profile, linkedinUrl: value })}
          />
          <TextField
            label="GitHub URL"
            type="url"
            value={profile.githubUrl ?? ''}
            onChange={(value) => setProfile({ ...profile, githubUrl: value })}
          />
          <TextField
            label="Portfolio URL"
            type="url"
            value={profile.portfolioUrl ?? ''}
            onChange={(value) => setProfile({ ...profile, portfolioUrl: value })}
          />
          <TextField
            label="Skills (comma separated)"
            value={skillsText}
            onChange={setSkillsText}
          />
          <label className="min-w-0 text-xs font-medium text-[#52525B] md:col-span-2">
            <span>Bio</span>
            <textarea
              className="field mt-1.5 min-h-28"
              maxLength={2000}
              value={profile.bio ?? ''}
              onChange={(event) => setProfile({ ...profile, bio: event.target.value })}
            />
          </label>
        </Card>

        <ResumeReadinessCard onReadinessChange={updateReadiness} />

        <ProfileSection
          title="Education"
          onAdd={() =>
            setProfile((current) => ({
              ...current,
              education: [...current.education, { institution: '', degree: '' }],
            }))
          }
        >
          {profile.education.map((item, index) => (
            <article
              className="grid min-w-0 grid-cols-1 gap-4 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4 md:grid-cols-2"
              key={`${item.institution}-${index}`}
            >
              <TextField
                label="Institution"
                value={item.institution}
                required
                onChange={(institution) => updateEducation(index, { institution })}
              />
              <TextField
                label="Degree"
                value={item.degree}
                required
                onChange={(degree) => updateEducation(index, { degree })}
              />
              <TextField
                label="Field of study"
                value={item.fieldOfStudy ?? ''}
                onChange={(fieldOfStudy) => updateEducation(index, { fieldOfStudy })}
              />
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <NumberField
                  label="Start year"
                  value={item.startYear}
                  onChange={(startYear) => updateEducation(index, { startYear })}
                />
                <NumberField
                  label="End year"
                  value={item.endYear}
                  onChange={(endYear) => updateEducation(index, { endYear })}
                />
              </div>
              <RemoveButton
                onClick={() =>
                  setProfile((current) => ({
                    ...current,
                    education: current.education.filter((_, itemIndex) => itemIndex !== index),
                  }))
                }
              />
            </article>
          ))}
        </ProfileSection>

        <ProfileSection
          title="Experience"
          onAdd={() =>
            setProfile((current) => ({
              ...current,
              experience: [...current.experience, { company: '', title: '' }],
            }))
          }
        >
          {profile.experience.map((item, index) => (
            <article
              className="grid min-w-0 grid-cols-1 gap-4 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4 md:grid-cols-2"
              key={`${item.company}-${index}`}
            >
              <TextField
                label="Company"
                value={item.company}
                required
                onChange={(company) => updateExperience(index, { company })}
              />
              <TextField
                label="Job title"
                value={item.title}
                required
                onChange={(title) => updateExperience(index, { title })}
              />
              <TextField
                label="Start date"
                value={item.startDate ?? ''}
                onChange={(startDate) => updateExperience(index, { startDate })}
              />
              <TextField
                label="End date"
                value={item.endDate ?? ''}
                onChange={(endDate) => updateExperience(index, { endDate })}
              />
              <label className="min-w-0 text-xs font-medium text-[#52525B] md:col-span-2">
                <span>Description</span>
                <textarea
                  className="field mt-1.5 min-h-24"
                  maxLength={3000}
                  value={item.description ?? ''}
                  onChange={(event) => updateExperience(index, { description: event.target.value })}
                />
              </label>
              <RemoveButton
                onClick={() =>
                  setProfile((current) => ({
                    ...current,
                    experience: current.experience.filter((_, itemIndex) => itemIndex !== index),
                  }))
                }
              />
            </article>
          ))}
        </ProfileSection>

        <ProfileSection
          title="Projects"
          onAdd={() =>
            setProfile((current) => ({
              ...current,
              projects: [...current.projects, { name: '', technologies: [] }],
            }))
          }
        >
          {profile.projects.map((item, index) => (
            <article
              className="grid min-w-0 grid-cols-1 gap-4 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4 md:grid-cols-2"
              key={`${item.name}-${index}`}
            >
              <TextField
                label="Project name"
                value={item.name}
                required
                onChange={(name) => updateProject(index, { name })}
              />
              <TextField
                label="Project URL"
                type="url"
                value={item.url ?? ''}
                onChange={(url) => updateProject(index, { url })}
              />
              <TextField
                label="Technologies (comma separated)"
                value={item.technologies.join(', ')}
                onChange={(value) =>
                  updateProject(index, {
                    technologies: value
                      .split(',')
                      .map((technology) => technology.trim())
                      .filter(Boolean),
                  })
                }
              />
              <label className="min-w-0 text-xs font-medium text-[#52525B] md:col-span-2">
                <span>Description</span>
                <textarea
                  className="field mt-1.5 min-h-24"
                  maxLength={3000}
                  value={item.description ?? ''}
                  onChange={(event) => updateProject(index, { description: event.target.value })}
                />
              </label>
              <RemoveButton
                onClick={() =>
                  setProfile((current) => ({
                    ...current,
                    projects: current.projects.filter((_, itemIndex) => itemIndex !== index),
                  }))
                }
              />
            </article>
          ))}
        </ProfileSection>

        <div className="flex flex-wrap items-center gap-4">
          <button className="btn-primary w-full px-5 py-2.5 sm:w-auto" disabled={status === 'saving'}>
            {status === 'saving' ? 'Saving...' : 'Save profile'}
          </button>
          {message && (
            <p className={status === 'error' ? 'text-sm text-rose-600' : 'text-sm text-emerald-700'}>
              {message}
            </p>
          )}
        </div>
      </form>
    </PageShell>
  );
}

function ProfileSection({
  title,
  addLabel = title,
  onAdd,
  children,
}: {
  title: string;
  addLabel?: string;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-[#09090B]">{title}</h2>
        <button className="button min-h-[44px]" type="button" onClick={onAdd}>
          Add {addLabel}
        </button>
      </div>
      <div className="space-y-4">{children}</div>
    </Card>
  );
}

function TextField({
  label,
  value,
  onChange,
  required = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <label className="block min-w-0 text-xs font-medium text-[#52525B]">
      <span>{label}</span>
      <input
        required={required}
        type={type}
        className="field mt-1.5 w-full"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <label className="block text-xs font-medium text-[#52525B]">
      <span>{label}</span>
      <input
        type="number"
        min="1900"
        max="2100"
        className="field mt-1.5"
        value={value ?? ''}
        onChange={(event) =>
          onChange(event.target.value ? Number(event.target.value) : undefined)
        }
      />
    </label>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="min-h-[44px] justify-self-start text-xs font-medium text-rose-600 transition-colors hover:text-rose-700"
      type="button"
      onClick={onClick}
    >
      Remove
    </button>
  );
}
