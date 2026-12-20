import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { api, apiErrorMessage } from '../lib/api';
import { signedIn } from '../store/authSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import type { AuthResponse } from '../types/auth';

const personalEmailDomains = new Set(['gmail.com', 'yahoo.com', 'outlook.com']);

const schema = z.object({
  name: z.string().trim().min(2, 'Enter your full name'),
  designation: z.string().trim().min(2, 'Enter your designation'),
  email: z.string().trim().email('Enter a valid work email'),
  companyName: z.string().trim().min(2, 'Enter your company name'),
  companyWebsite: z.string().trim().url('Enter a valid URL, including https://'),
  password: z
    .string()
    .min(8, 'Use at least 8 characters')
    .regex(/[A-Za-z]/, 'Include a letter')
    .regex(/[0-9]/, 'Include a number'),
});

type FormValues = z.infer<typeof schema>;

export function ForEmployersPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector((state) => state.auth.user);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: 'onChange',
  });

  const email = watch('email', '').trim().toLowerCase();
  const emailDomain = email.includes('@') ? email.split('@').pop() ?? '' : '';
  const isValidEmail = z.string().email().safeParse(email).success;
  const isPersonalEmail = personalEmailDomains.has(emailDomain);

  const onSubmit = async ({ name, email: workEmail, password }: FormValues) => {
    setServerError(null);
    try {
      const { data } = await api.post<AuthResponse>('/auth/register', {
        name,
        email: workEmail,
        password,
        role: 'recruiter',
      });
      dispatch(signedIn(data.data));
      navigate('/app/recruiter/jobs', { replace: true });
    } catch (error) {
      setServerError(apiErrorMessage(error, 'Unable to create the recruiter account.'));
    }
  };

  const handleDemoLogin = () => {
    if (user?.role === 'recruiter') {
      navigate('/app/recruiter/jobs');
      return;
    }
    navigate('/login');
  };

  return (
    <main className="min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-[#EEF2F6] px-4 py-8 text-[#0F172A] sm:px-6 lg:px-8">
      <div className="mx-auto w-full min-w-0 max-w-7xl">
        <header className="mb-8 flex min-w-0 flex-wrap items-center justify-between gap-3 sm:mb-10">
          <Link aria-label="NEXORA home" className="flex items-center gap-2.5" to="/">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#4338CA] text-sm font-bold text-white">
              N
            </span>
            <span className="text-sm font-bold tracking-[0.16em]">NEXORA</span>
          </Link>
          <Link
            className="text-sm font-medium text-[#475569] transition-colors hover:text-[#4338CA]"
            to="/login"
          >
            Recruiter login
          </Link>
        </header>

        <div className="grid min-w-0 grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
          <section className="min-w-0 pt-4 lg:col-span-7 lg:pt-12">
            <p className="font-mono-num text-xs font-semibold tracking-[0.16em] text-[#4338CA]">
              NEXORA FOR EMPLOYERS
            </p>
            <h1 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-[-0.035em] text-[#0F172A] sm:text-5xl">
              Meet the people who move your business forward.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-[#475569]">
              Find qualified candidates faster with structured applications, verified skills, and
              AI-assisted evaluation in one recruiter workspace.
            </p>

            <div className="mt-9 grid gap-4 sm:grid-cols-2">
              {[
                {
                  number: '01',
                  title: 'Hire with better signals',
                  detail: 'Review relevant skills and structured candidate profiles.',
                },
                {
                  number: '02',
                  title: 'Keep your pipeline moving',
                  detail: 'Manage roles and candidate stages from one workspace.',
                },
                {
                  number: '03',
                  title: 'Make interviews count',
                  detail: 'Use role-aligned interview preparation and scorecards.',
                },
                {
                  number: '04',
                  title: 'Stay in control',
                  detail: 'Your recruiter account is protected by NEXORA sign-in.',
                },
              ].map((item) => (
                <article className="obsidian-surface rounded-2xl p-5" key={item.number}>
                  <p className="font-mono-num text-[11px] font-semibold text-[#4338CA]">
                    {item.number}
                  </p>
                  <h2 className="mt-2 text-sm font-semibold text-[#0F172A]">{item.title}</h2>
                  <p className="mt-1.5 text-xs leading-5 text-[#64748B]">{item.detail}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="obsidian-surface min-w-0 rounded-2xl p-4 sm:p-8 lg:col-span-5">
            <div className="mb-6">
              <p className="font-mono-num text-xs font-semibold tracking-wide text-[#4338CA]">
                RECRUITER VERIFICATION
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">
                Create employer account
              </h2>
              <p className="mt-1.5 text-sm text-[#475569]">
                Set up your recruiter profile and verify your work email domain.
              </p>
            </div>

            <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[#475569]">
                  Full name
                  <input
                    autoComplete="name"
                    className="field mt-1.5"
                    placeholder="Your full name"
                    {...register('name')}
                  />
                  {errors.name && (
                    <span className="mt-1 block text-xs text-rose-700">{errors.name.message}</span>
                  )}
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Designation
                  <input
                    autoComplete="organization-title"
                    className="field mt-1.5"
                    placeholder="e.g. Talent Acquisition Lead"
                    {...register('designation')}
                  />
                  {errors.designation && (
                    <span className="mt-1 block text-xs text-rose-700">
                      {errors.designation.message}
                    </span>
                  )}
                </label>
              </div>

              <label className="block text-xs font-medium text-[#475569]">
                Official work email
                <input
                  autoComplete="email"
                  className="field mt-1.5"
                  placeholder="you@company.com"
                  type="email"
                  {...register('email')}
                />
                {errors.email ? (
                  <span className="mt-1 block text-xs text-rose-700">{errors.email.message}</span>
                ) : isValidEmail ? (
                  <span
                    aria-live="polite"
                    className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      isPersonalEmail
                        ? 'border-amber-200 bg-amber-50 text-amber-800'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isPersonalEmail
                      ? 'Personal Email — Manual Review Required'
                      : '✓ Corporate Domain Verified'}
                  </span>
                ) : (
                  <span className="mt-1 block text-[11px] text-[#64748B]">
                    Use a company domain for faster recruiter verification.
                  </span>
                )}
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-[#475569]">
                  Company name
                  <input
                    autoComplete="organization"
                    className="field mt-1.5"
                    placeholder="Your company"
                    {...register('companyName')}
                  />
                  {errors.companyName && (
                    <span className="mt-1 block text-xs text-rose-700">
                      {errors.companyName.message}
                    </span>
                  )}
                </label>
                <label className="block text-xs font-medium text-[#475569]">
                  Company website URL
                  <input
                    className="field mt-1.5"
                    placeholder="https://company.com"
                    type="url"
                    {...register('companyWebsite')}
                  />
                  {errors.companyWebsite && (
                    <span className="mt-1 block text-xs text-rose-700">
                      {errors.companyWebsite.message}
                    </span>
                  )}
                </label>
              </div>

              <label className="block text-xs font-medium text-[#475569]">
                Password
                <input
                  autoComplete="new-password"
                  className="field mt-1.5"
                  placeholder="At least 8 characters"
                  type="password"
                  {...register('password')}
                />
                {errors.password && (
                  <span className="mt-1 block text-xs text-rose-700">
                    {errors.password.message}
                  </span>
                )}
              </label>

              <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-[11px] leading-5 text-[#64748B]">
                Email-domain status is an initial client-side check, not proof of domain ownership.
                The existing account API stores name, email, password, and recruiter role; company
                name, designation, and website are not persisted.
              </p>

              {serverError && (
                <p
                  aria-live="assertive"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                  role="alert"
                >
                  {serverError}
                </p>
              )}

              <button className="btn-primary w-full py-3" disabled={isSubmitting} type="submit">
                {isSubmitting ? 'Creating recruiter account…' : 'Create recruiter account'}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-[#E2E8F0]" />
              <span className="text-[11px] font-medium text-[#64748B]">OR</span>
              <span className="h-px flex-1 bg-[#E2E8F0]" />
            </div>

            <button
              className="button w-full py-3 text-sm font-semibold"
              onClick={handleDemoLogin}
              type="button"
            >
              1-Click Demo Recruiter Login <span aria-hidden="true">→</span>
            </button>
            <p className="mt-2 text-center text-[11px] leading-5 text-[#64748B]">
              Signed-in recruiters go straight to their workspace. Otherwise, continue through the
              existing secure login flow; no demo credentials or auth bypass are used.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
