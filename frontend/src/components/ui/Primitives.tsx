import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function PageShell({
  children,
  maxWidth = '6xl',
}: {
  children: ReactNode;
  maxWidth?: '4xl' | '5xl' | '6xl';
}) {
  const widthClass =
    maxWidth === '4xl' ? 'max-w-4xl' : maxWidth === '5xl' ? 'max-w-5xl' : 'max-w-6xl';
  return (
    <main className="min-h-[calc(100vh-3.5rem)] w-full min-w-0 max-w-full overflow-x-clip px-4 py-8 text-[#0F172A] sm:px-6 lg:px-8">
      <div className={`mx-auto w-full min-w-0 ${widthClass} space-y-8`}>{children}</div>
    </main>
  );
}

export function PageHeader({
  backTo,
  backLabel = 'Workspace',
  title,
  description,
  actions,
}: {
  backTo?: string;
  backLabel?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="min-w-0 space-y-4">
      {backTo && (
        <Link
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] transition-colors duration-150 hover:text-[#4338CA]"
          to={backTo}
        >
          <span aria-hidden="true">←</span>
          <span>{backLabel}</span>
        </Link>
      )}
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-[#CBD5E1] pb-6">
        <div className="min-w-0 space-y-1.5">
          <h1 className="break-words text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#0F172A] sm:text-[32px]">
            {title}
          </h1>
          {description && (
            <p className="max-w-full text-sm leading-relaxed text-[#475569] sm:max-w-2xl">{description}</p>
          )}
        </div>
        {actions && <div className="flex max-w-full flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({
  children,
  className = '',
  interactive = false,
}: {
  children: ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={`obsidian-surface min-w-0 max-w-full rounded-xl p-4 sm:p-6 ${
        interactive ? 'obsidian-surface-interactive' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export type StatusTone =
  | 'APPLIED'
  | 'SHORTLISTED'
  | 'INTERVIEW'
  | 'HIRED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'ACTIVE'
  | 'CLOSED'
  | 'COMPLETED'
  | 'IN_PROGRESS'
  | 'neutral';

const STATUS_STYLES: Record<StatusTone, string> = {
  APPLIED: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  SHORTLISTED: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  INTERVIEW: 'border-amber-200 bg-amber-50 text-amber-800',
  HIRED: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-700',
  WITHDRAWN: 'border-slate-200 bg-slate-100 text-slate-600',
  ACTIVE: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  CLOSED: 'border-slate-200 bg-slate-100 text-slate-600',
  COMPLETED: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  IN_PROGRESS: 'border-amber-200 bg-amber-50 text-amber-800',
  neutral: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
};

export function StatusBadge({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const tone = (status in STATUS_STYLES ? status : 'neutral') as StatusTone;
  return (
    <span
      className={`font-mono-num inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide uppercase ${STATUS_STYLES[tone]}`}
    >
      {label ?? status.replace(/_/g, ' ')}
    </span>
  );
}

export function AlertBanner({
  tone = 'info',
  children,
}: {
  tone?: 'error' | 'success' | 'info';
  children: ReactNode;
}) {
  const styles =
    tone === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-700'
      : tone === 'success'
        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
        : 'border-[#CBD5E1] bg-white text-[#475569]';

  return (
    <div
      className={`rounded-lg border px-4 py-3 text-sm ${styles}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="min-w-0 max-w-full rounded-xl border border-dashed border-[#CBD5E1] bg-white p-6 text-center shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-10">
      <p className="text-[15px] font-medium text-[#0F172A]">{title}</p>
      {description && <p className="mt-1.5 text-sm text-[#64748B]">{description}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, index) => (
        <div className="obsidian-surface rounded-xl p-6" key={index}>
          <div className="flex items-start justify-between gap-4">
            <div className="w-full max-w-md space-y-2.5">
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton h-3 w-1/2" />
            </div>
            <div className="skeleton h-6 w-20 shrink-0" />
          </div>
          <div className="mt-4 flex gap-2">
            <div className="skeleton h-5 w-16" />
            <div className="skeleton h-5 w-20" />
            <div className="skeleton h-5 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}
