import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { api } from '../lib/api';
import { signedIn } from '../store/authSlice';
import { useAppDispatch } from '../store/hooks';
import type { AuthResponse } from '../types/auth';

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Enter a valid email'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Include a letter')
    .regex(/[0-9]/, 'Include a number'),
  role: z.enum(['candidate', 'recruiter']),
});
type FormValues = z.infer<typeof schema>;

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { role: 'candidate' },
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const { data } = await api.post<AuthResponse>('/auth/register', values);
      dispatch(signedIn(data.data));
      navigate('/app', { replace: true });
    } catch (error) {
      const status =
        typeof error === 'object' && error !== null && 'response' in error
          ? (error as { response?: { data?: { error?: { message?: string } } } }).response?.data
              ?.error?.message
          : undefined;
      const isNetworkError =
        typeof error === 'object' && error !== null && 'request' in error && !('response' in error);
      setServerError(
        status ??
          (isNetworkError
            ? 'Backend is unavailable. Start the backend and confirm MongoDB is reachable.'
            : 'Unable to create this account. Check the details or use another email.'),
      );
    }
  };

  return (
    <main className="flex min-h-screen flex-col justify-center overflow-x-clip bg-[#EEF2F6] text-[#0F172A]">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:py-12">
        <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-12">
          <aside className="hidden flex-col justify-between rounded-2xl border border-[#CBD5E1] bg-white p-7 md:col-span-5 md:flex">
            <div>
              <Link aria-label="NEXORA home" className="inline-flex items-center gap-2" to="/">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#4338CA] text-sm font-bold text-white">
                  N
                </span>
                <span className="text-xs font-semibold tracking-[0.18em] text-[#0F172A]">
                  NEXORA
                </span>
              </Link>
              <h2 className="mt-10 text-2xl font-semibold tracking-tight text-[#0F172A]">
                Why join NEXORA?
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#475569]">
                Get discovered, prepare with confidence, and move through hiring with clear signals.
              </p>
              <ul className="mt-7 space-y-4">
                {[
                  'AI-powered ATS resume scoring',
                  '1-click apply to verified tech roles',
                  'Direct recruiter shortlist & interview updates',
                ].map((item) => (
                  <li className="flex items-start gap-3 text-sm text-[#475569]" key={item}>
                    <span aria-hidden="true" className="font-semibold text-emerald-600">✓</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-10 space-y-4">
              <Link className="button min-h-11 w-full" to="/login">
                Sign in to existing account
              </Link>
              <Link
                className="inline-flex min-h-11 items-center text-xs font-medium text-[#64748B] transition-colors hover:text-[#4338CA]"
                to="/for-employers"
              >
                Hiring as a company? Employer Portal →
              </Link>
            </div>
          </aside>

          <section className="obsidian-surface mx-auto w-full max-w-[440px] rounded-2xl p-6 shadow-sm sm:p-8 md:col-span-7">
            <Link
              aria-label="NEXORA home"
              className="mb-7 inline-flex items-center gap-2 md:hidden"
              to="/"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#4338CA] text-sm font-bold text-white">
                N
              </span>
              <span className="text-xs font-semibold tracking-[0.18em] text-[#0F172A]">
                NEXORA
              </span>
            </Link>
            <p className="font-mono-num text-[11px] font-medium tracking-wider text-[#4338CA]">
              CREATE WORKSPACE
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
              Create your account
            </h1>
            <p className="mt-1.5 text-sm text-[#475569]">Choose the workspace that fits your role.</p>

            <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
              <Field label="Full name" error={errors.name?.message} {...register('name')} />
              <Field label="Email" type="email" error={errors.email?.message} {...register('email')} />
              <Field
                label="Password"
                type="password"
                error={errors.password?.message}
                {...register('password')}
              />

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-[#52525B]">Account type</legend>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { value: 'candidate', label: 'Candidate', detail: 'Find your next role' },
                      { value: 'recruiter', label: 'Recruiter', detail: 'Build your team' },
                    ] as const
                  ).map((role) => (
                    <label className="group relative min-w-0 cursor-pointer" key={role.value}>
                      <input
                        className="peer sr-only"
                        type="radio"
                        value={role.value}
                        {...register('role')}
                      />
                      <span className="block h-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 transition-all duration-150 peer-checked:border-[#4338CA] peer-checked:bg-white peer-checked:shadow-[0_0_0_1px_#4338CA] peer-focus-visible:ring-2 peer-focus-visible:ring-[#4338CA]/30">
                        <span className="block text-sm font-medium text-[#0F172A]">{role.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-4 text-[#64748B]">
                          {role.detail}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
                <Link
                  className="inline-flex min-h-11 items-center text-xs font-medium text-[#64748B] transition-colors hover:text-[#4338CA]"
                  to="/for-employers"
                >
                  Hiring as a company? Employer Portal →
                </Link>
              </fieldset>

              {serverError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                >
                  {serverError}
                </p>
              )}

              <button className="btn-primary mt-2 h-11 w-full" disabled={isSubmitting}>
                {isSubmitting ? 'Creating account...' : 'Create account'}
              </button>
            </form>

            <p className="mt-6 text-center text-xs text-[#52525B] md:hidden">
              Already registered?{' '}
              <Link className="font-medium text-[#4338CA] hover:underline" to="/login">
                Sign in
              </Link>
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}

const Field = ({
  label,
  error,
  ...props
}: {
  label: string;
  error?: string;
  type?: string;
  name: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: (event: React.FocusEvent<HTMLInputElement>) => void;
  ref: React.Ref<HTMLInputElement>;
}) => (
  <label className="block text-xs font-medium text-[#52525B]">
    <span>{label}</span>
    <input className="field mt-1.5 w-full max-w-full" {...props} />
    {error && <span className="mt-1 block text-xs text-rose-600">{error}</span>}
  </label>
);
