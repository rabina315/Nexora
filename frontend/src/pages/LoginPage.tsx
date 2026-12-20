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
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
type FormValues = z.infer<typeof schema>;

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const { data } = await api.post<AuthResponse>('/auth/login', values);
      dispatch(signedIn(data.data));
      navigate('/app', { replace: true });
    } catch {
      setServerError('Invalid email or password.');
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to continue to your NEXORA workspace.">
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Field label="Email" type="email" error={errors.email?.message} {...register('email')} />
        <Field
          label="Password"
          type="password"
          error={errors.password?.message}
          {...register('password')}
        />
        {serverError && (
          <p
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
          >
            {serverError}
          </p>
        )}
        <button className="btn-primary mt-2 h-11 w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
      <p className="mt-6 text-center text-xs text-[#52525B]">
        New to NEXORA?{' '}
        <Link className="font-medium text-[#2563EB] hover:underline" to="/register">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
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
                New to NEXORA?
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#475569]">
                Find your next opportunity with a hiring workspace built for clarity.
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
              <Link className="button min-h-11 w-full" to="/register">
                Create free candidate account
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
              WORKSPACE ACCESS
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">{title}</h1>
            <p className="mt-1.5 text-sm text-[#475569]">{subtitle}</p>
            <div className="mt-6">{children}</div>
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
  type: string;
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
