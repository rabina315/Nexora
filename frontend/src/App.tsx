import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { DashboardLayout } from './components/DashboardLayout';
import { getStoredToken } from './lib/api';
import { restoreSession } from './store/authSlice';
import { useAppDispatch } from './store/hooks';
const AppHomePage = lazy(() =>
  import('./pages/AppHomePage').then((module) => ({ default: module.AppHomePage })),
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((module) => ({ default: module.RegisterPage })),
);
const CandidateProfilePage = lazy(() =>
  import('./pages/CandidateProfilePage').then((module) => ({ default: module.CandidateProfilePage })),
);
const ResumeManagementPage = lazy(() =>
  import('./pages/ResumeManagementPage').then((module) => ({ default: module.ResumeManagementPage })),
);
const JobSearchPage = lazy(() =>
  import('./pages/JobSearchPage').then((module) => ({ default: module.JobSearchPage })),
);
const JobDetailsPage = lazy(() =>
  import('./pages/JobDetailsPage').then((module) => ({ default: module.JobDetailsPage })),
);
const SavedJobsPage = lazy(() =>
  import('./pages/SavedJobsPage').then((module) => ({ default: module.SavedJobsPage })),
);
const RecruiterJobsPage = lazy(() =>
  import('./pages/RecruiterJobsPage').then((module) => ({ default: module.RecruiterJobsPage })),
);
const RecruiterJobForm = lazy(() =>
  import('./pages/RecruiterJobsPage').then((module) => ({ default: module.RecruiterJobForm })),
);
const MyApplicationsPage = lazy(() =>
  import('./pages/MyApplicationsPage').then((module) => ({ default: module.MyApplicationsPage })),
);
const ApplicationDetailsPage = lazy(() =>
  import('./pages/ApplicationDetailsPage').then((module) => ({ default: module.ApplicationDetailsPage })),
);
const ForEmployersPage = lazy(() =>
  import('./pages/ForEmployersPage').then((module) => ({ default: module.ForEmployersPage })),
);

const RecruiterApplicationsPage = lazy(() =>
  import('./pages/RecruiterApplicationsPage').then((module) => ({
    default: module.RecruiterApplicationsPage,
  })),
);
const RecruiterApplicationDetailsPage = lazy(() =>
  import('./pages/RecruiterApplicationsPage').then((module) => ({
    default: module.RecruiterApplicationDetailsPage,
  })),
);
const ResumeAnalyzerPage = lazy(() =>
  import('./pages/ResumeAnalyzerPage').then((module) => ({
    default: module.ResumeAnalyzerPage,
  })),
);
const MockInterviewPage = lazy(() =>
  import('./pages/MockInterviewPage').then((module) => ({
    default: module.MockInterviewPage,
  })),
);
const AdminDashboardPage = lazy(() =>
  import('./pages/AdminDashboardPage').then((module) => ({
    default: module.AdminDashboardPage,
  })),
);

function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedQuickFilters, setSelectedQuickFilters] = useState<string[]>([]);
  const [companyFilter, setCompanyFilter] = useState('All');
  const [searchSummary, setSearchSummary] = useState('');
  const quickFilterRows = [
    ['Remote', 'Product SaaS', 'Full Stack', 'AI & ML'],
    ['QA & Testing', 'Startup', 'Fresher', 'FinTech'],
  ];
  const hiringCategories = [
    { title: 'Technology & Engineering', detail: 'Build products people rely on', count: '1,240+ roles', filter: 'Full Stack', symbol: '</>' },
    { title: 'Product & Design', detail: 'Shape thoughtful digital experiences', count: '680+ roles', filter: 'Product SaaS', symbol: '✳' },
    { title: 'AI & Data', detail: 'Turn intelligent systems into impact', count: '520+ roles', filter: 'AI & ML', symbol: '⌘' },
    { title: 'Quality & Testing', detail: 'Make every release more reliable', count: '390+ roles', filter: 'QA & Testing', symbol: '✓' },
  ];
  const companyFilters = ['All', 'FinTech', 'AI & SaaS', 'Developer Tools'];
  const companies = [
    { name: 'NebulaPay', initials: 'N', category: 'FinTech', rating: '4.8', reviews: '2.4k', openings: 18 },
    { name: 'MintLedger', initials: 'M', category: 'FinTech', rating: '4.6', reviews: '1.8k', openings: 12 },
    { name: 'OrbitAI', initials: 'O', category: 'AI & SaaS', rating: '4.9', reviews: '3.1k', openings: 24 },
    { name: 'TalentFlow', initials: 'T', category: 'AI & SaaS', rating: '4.7', reviews: '980', openings: 9 },
    { name: 'DevKit Labs', initials: 'D', category: 'Developer Tools', rating: '4.8', reviews: '1.2k', openings: 15 },
    { name: 'CloudRail', initials: 'C', category: 'Developer Tools', rating: '4.5', reviews: '760', openings: 11 },
  ];
  const visibleCompanies =
    companyFilter === 'All' ? companies : companies.filter((company) => company.category === companyFilter);
  const pillars = [
    { label: 'Resume Scoring', detail: 'Structured ATS & skill gap signals' },
    { label: 'Mock Interview Studio', detail: 'Role-calibrated Q&A with instant rubrics' },
    { label: 'Skill Matching', detail: 'Ranked candidate shortlists per role' },
    { label: 'Pipeline Automation', detail: 'Real-time status sync via webhooks' },
  ];

  return (
    <main className="relative isolate min-h-screen w-full min-w-0 max-w-full overflow-x-clip bg-[#EEF2F6] text-[#0F172A]">
      <style>{'html { scroll-behavior: smooth; scroll-padding-top: 5.5rem; }'}</style>

      <div className="relative mx-auto w-full min-w-0 max-w-6xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
        <header className="sticky top-3 z-50">
          <nav
            aria-label="Main navigation"
            className="frosted-navbar relative flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl px-3 py-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:px-5"
          >
            <Link aria-label="NEXORA home" className="flex shrink-0 items-center gap-2.5" to="/">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#4338CA] text-xs font-bold text-white">
                N
              </span>
              <span className="text-xs font-semibold tracking-[0.18em] text-[#0F172A]">
                NEXORA
              </span>
            </Link>

            <div className="hidden min-w-0 items-center gap-5 text-xs font-medium text-[#475569] md:flex">
              <a className="transition-colors hover:text-[#4338CA]" href="#job-search">
                Jobs
              </a>
              <a className="transition-colors hover:text-[#4338CA]" href="#companies">
                Companies
              </a>
              <a className="transition-colors hover:text-[#4338CA]" href="#interview-prep">
                AI Studio
              </a>
              <a className="transition-colors hover:text-[#4338CA]" href="#campus">
                Campus
              </a>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2 md:ml-0">
              <Link
                className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 text-xs font-medium text-[#475569] transition-colors hover:text-[#4338CA] sm:px-3"
                to="/login"
              >
                Login
              </Link>
              <Link className="btn-primary px-3.5 py-1.5 text-xs" to="/register">
                Register
              </Link>
              <Link
                className="hidden border-l border-[#CBD5E1] pl-3 text-[10px] font-semibold text-[#4338CA] transition-colors hover:text-[#3730A3] sm:text-xs md:inline-flex md:items-center"
                to="/for-employers"
              >
                For Employers / Recruiters →
              </Link>
              <button
                aria-controls="mobile-navigation"
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                className="button min-h-[44px] w-11 p-0 text-lg md:hidden"
                onClick={() => setMobileMenuOpen((open) => !open)}
                type="button"
              >
                {mobileMenuOpen ? '×' : '☰'}
              </button>
            </div>
            {mobileMenuOpen && (
              <div
                className="grid w-full gap-1 border-t border-[#CBD5E1] pt-2 md:hidden"
                id="mobile-navigation"
              >
                {[
                  { label: 'Jobs', href: '#job-search' },
                  { label: 'Companies', href: '#companies' },
                  { label: 'AI Studio', href: '#interview-prep' },
                  { label: 'Campus', href: '#campus' },
                ].map((item) => (
                  <a
                    className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[#475569] hover:bg-white/70 hover:text-[#4338CA]"
                    href={item.href}
                    key={item.label}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.label}
                  </a>
                ))}
                <Link
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-semibold text-[#4338CA] hover:bg-white/70"
                  onClick={() => setMobileMenuOpen(false)}
                  to="/for-employers"
                >
                  For Employers / Recruiters →
                </Link>
              </div>
            )}
          </nav>
        </header>

        <section className="grid min-w-0 grid-cols-1 items-center gap-8 pb-16 pt-12 sm:gap-12 sm:pt-20 lg:grid-cols-12 lg:pt-24">
          <div className="min-w-0 max-w-xl lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-[11px] font-medium text-[#52525B] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
              <span>India's career marketplace</span>
            </div>

            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#0F172A] sm:text-5xl lg:text-[3.5rem]">
              Find work that
              <br />
              <span className="text-[#4338CA]">moves you forward.</span>
            </h1>

            <p className="mt-5 text-[15px] leading-7 text-[#475569]">
              Discover roles from ambitious teams, get noticed for your skills, and prepare for
              every interview with AI-powered practice.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link className="btn-primary px-5 py-2.5" to="/register">
                Explore opportunities
              </Link>
              <Link className="button px-5 py-2.5 text-sm" to="/login">
                Login
              </Link>
            </div>

            <dl className="mt-10 grid grid-cols-1 gap-4 border-t border-[#E4E4E7] pt-6 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-[#71717A]">Resume evaluation</dt>
                <dd className="font-mono-num mt-1 text-sm font-medium text-[#09090B]">
                  Gemini JSON
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#71717A]">Mock interviews</dt>
                <dd className="font-mono-num mt-1 text-sm font-medium text-[#09090B]">
                  3–7 turns
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[#71717A]">Status sync</dt>
                <dd className="font-mono-num mt-1 text-sm font-medium text-[#09090B]">
                  n8n webhooks
                </dd>
              </div>
            </dl>
          </div>

          <div className="obsidian-surface min-w-0 rounded-2xl p-4 sm:p-6 lg:col-span-6">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 border-b border-[#E4E4E7] pb-4 sm:flex-nowrap sm:items-center">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#71717A]">Candidate Evaluation</p>
                <p className="mt-0.5 break-words text-[15px] font-semibold text-[#09090B]">
                  Senior Full Stack Engineer
                </p>
              </div>
              <span className="badge-shortlisted font-mono-num shrink-0">
                SHORTLISTED
              </span>
            </div>

            <div className="mt-5 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3 sm:gap-5 sm:p-4">
              <div className="text-center">
                <p className="font-mono-num text-3xl font-semibold tracking-tight text-[#09090B]">
                  93<span className="text-sm text-[#71717A]">/100</span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#71717A]">Match score</p>
              </div>
              <div className="min-w-0 space-y-2.5 border-l border-[#E4E4E7] pl-3 sm:pl-5">
                {[
                  { label: 'Required skills', value: '96%' },
                  { label: 'Mock interview', value: '89%' },
                  { label: 'ATS readiness', value: '94%' },
                ].map((metric) => (
                  <div key={metric.label}>
                    <div className="mb-1 flex justify-between gap-2 text-[11px] text-[#52525B]">
                      <span className="break-words">{metric.label}</span>
                      <span className="font-mono-num shrink-0 text-[#09090B]">{metric.value}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#E4E4E7]">
                      <div
                        className="h-full rounded-full bg-[#18181B]"
                        style={{ width: metric.value }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5">
                <p className="text-[11px] font-medium text-[#71717A]">VERIFIED SKILLS</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {['TypeScript', 'React', 'FastAPI', 'MongoDB'].map((skill) => (
                    <span
                      className="rounded-md border border-[#E4E4E7] bg-white px-2 py-0.5 text-[11px] text-[#09090B]"
                      key={skill}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-3.5">
                <p className="text-[11px] font-medium text-[#71717A]">MOCK INTERVIEW</p>
                <p className="font-mono-num mt-2 text-xs font-medium text-[#09090B]">
                  Q 05 / 05 · Completed
                </p>
                <p className="mt-1 text-[11px] text-[#52525B]">
                  Clear architectural trade-offs and concise system design answers.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="job-search" className="min-w-0 scroll-mt-28 pt-5">
          <div className="mx-auto w-full min-w-0 max-w-4xl">
            <form
              className="obsidian-surface flex min-w-0 flex-col gap-2 rounded-2xl p-3 md:flex-row md:items-center md:rounded-full md:p-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                const terms = [formData.get('skills'), formData.get('experience'), formData.get('location')]
                  .map((value) => String(value ?? '').trim())
                  .filter(Boolean);
                setSearchSummary(
                  terms.length
                    ? `Explore opportunities for ${terms.join(' · ')}.`
                    : 'Add a skill, experience level, or location to start your search.',
                );
              }}
            >
              <label className="min-w-0 flex-[1.5] px-3 py-1 md:px-4">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Skills / Designations
                </span>
                <input
                  aria-label="Skills or designations"
                  className="min-h-[44px] w-full bg-transparent text-sm text-[#0F172A] outline-none placeholder:text-[#94A3B8]"
                  name="skills"
                  placeholder="e.g. Product Designer"
                />
              </label>
              <label className="min-w-0 flex-1 border-t border-[#E2E8F0] px-3 py-2 md:border-l md:border-t-0 md:px-4">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Experience
                </span>
                <select
                  aria-label="Experience"
                  className="min-h-[44px] w-full bg-transparent text-sm text-[#475569] outline-none"
                  defaultValue=""
                  name="experience"
                >
                  <option value="">Any experience</option>
                  <option>Fresher</option>
                  <option>1–3 years</option>
                  <option>3–5 years</option>
                  <option>5+ years</option>
                </select>
              </label>
              <label className="min-w-0 flex-1 border-t border-[#E2E8F0] px-3 py-2 md:border-l md:border-t-0 md:px-4">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Location
                </span>
                <input
                  aria-label="Location"
                  className="min-h-[44px] w-full bg-transparent text-sm text-[#0F172A] outline-none placeholder:text-[#94A3B8]"
                  name="location"
                  placeholder="City or remote"
                />
              </label>
              <button className="btn-primary w-full shrink-0 rounded-xl px-6 py-3 md:w-auto md:rounded-full" type="submit">
                Search
              </button>
            </form>

            <div className="mt-5 space-y-2.5">
              {quickFilterRows.map((row, rowIndex) => (
                <div
                  aria-label={`Quick job filters, row ${rowIndex + 1}`}
                  className="flex flex-wrap justify-center gap-2"
                  key={rowIndex}
                >
                  {row.map((filter) => {
                    const isSelected = selectedQuickFilters.includes(filter);
                    return (
                      <button
                        aria-pressed={isSelected}
                        className={`min-h-[44px] rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          isSelected
                            ? 'border-[#4338CA] bg-indigo-50 text-[#3730A3]'
                            : 'border-[#CBD5E1] bg-white/70 text-[#475569] hover:border-[#94A3B8] hover:bg-white'
                        }`}
                        key={filter}
                        onClick={() =>
                          setSelectedQuickFilters((current) =>
                            isSelected
                              ? current.filter((item) => item !== filter)
                              : [...current, filter],
                          )
                        }
                        type="button"
                      >
                        {filter}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            {searchSummary && (
              <p aria-live="polite" className="mt-4 text-center text-sm text-[#475569]">
                {searchSummary}
              </p>
            )}
          </div>
        </section>

        <section className="pt-20">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono-num text-xs font-semibold tracking-wide text-[#4338CA]">
                FIND YOUR FIT
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">
                Top hiring categories
              </h2>
            </div>
            <a className="text-sm font-semibold text-[#4338CA] hover:text-[#3730A3]" href="#companies">
              Explore companies <span aria-hidden="true">→</span>
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {hiringCategories.map((category) => (
              <button
                className="obsidian-surface obsidian-surface-interactive rounded-2xl p-5 text-left"
                key={category.title}
                onClick={() =>
                  setSelectedQuickFilters((current) =>
                    current.includes(category.filter) ? current : [...current, category.filter],
                  )
                }
                type="button"
              >
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-sm font-semibold text-[#4338CA]">
                  {category.symbol}
                </span>
                <h3 className="mt-4 text-sm font-semibold text-[#0F172A]">{category.title}</h3>
                <p className="mt-1 text-xs text-[#64748B]">{category.detail}</p>
                <p className="mt-4 text-xs font-semibold text-[#4338CA]">
                  {category.count} <span aria-hidden="true">→</span>
                </p>
              </button>
            ))}
          </div>
        </section>

        <section id="companies" className="scroll-mt-24 pt-20">
          <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono-num text-xs font-semibold tracking-wide text-[#4338CA]">
                TEAMS TO WATCH
              </p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">
                Featured companies
              </h2>
            </div>
            <div aria-label="Filter companies by category" className="flex flex-wrap gap-2">
              {companyFilters.map((filter) => (
                <button
                  aria-pressed={companyFilter === filter}
                  className={`min-h-[44px] rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    companyFilter === filter
                      ? 'border-[#4338CA] bg-[#4338CA] text-white'
                      : 'border-[#CBD5E1] bg-white text-[#475569] hover:border-[#94A3B8]'
                  }`}
                  key={filter}
                  onClick={() => setCompanyFilter(filter)}
                  type="button"
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {visibleCompanies.map((company) => (
              <article className="obsidian-surface rounded-2xl p-5" key={company.name}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#EEF2F6] text-sm font-bold text-[#4338CA]">
                      {company.initials}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-[#0F172A]">{company.name}</h3>
                      <p className="mt-0.5 text-xs text-[#64748B]">{company.category}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">
                    ★ {company.rating}
                  </span>
                </div>
                <p className="mt-4 text-xs text-[#64748B]">
                  {company.reviews} reviews <span className="px-1">·</span>{' '}
                  <span className="font-semibold text-[#475569]">{company.openings} open roles</span>
                </p>
                <Link
                  className="mt-4 inline-flex text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]"
                  to="/app/jobs"
                >
                  View jobs <span aria-hidden="true" className="ml-1">→</span>
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section id="campus" className="scroll-mt-24 pt-20">
          <div className="relative overflow-hidden rounded-3xl bg-[#312E81] px-6 py-9 text-white sm:px-10 sm:py-12">
            <div className="relative z-10 max-w-2xl">
              <p className="font-mono-num text-xs font-semibold tracking-[0.16em] text-indigo-200">
                NEXORA CAMPUS
              </p>
              <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                Your first role starts here.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-indigo-100">
                Explore fresher-friendly opportunities, build interview confidence, and take your
                next step from campus to career.
              </p>
              <Link
                className="mt-6 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#312E81] transition-colors hover:bg-indigo-50"
                to="/register"
              >
                Explore early-career jobs <span aria-hidden="true" className="ml-2">→</span>
              </Link>
            </div>
            <div aria-hidden="true" className="absolute -right-12 -top-20 h-72 w-72 rounded-full border-[34px] border-white/10" />
            <div aria-hidden="true" className="absolute -bottom-28 right-36 h-56 w-56 rounded-full bg-indigo-400/20 blur-2xl" />
          </div>
        </section>

        <section id="interview-prep" className="scroll-mt-24 pt-20">
          <div className="mb-7 max-w-2xl">
            <p className="font-mono-num text-xs font-semibold tracking-wide text-[#4338CA]">
              AI INTERVIEW PREP HUB
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A] sm:text-3xl">
              Walk into your next interview ready
            </h2>
            <p className="mt-2 text-sm text-[#475569]">
              Preview role-specific questions and practise with NEXORA's interview studio.
            </p>
          </div>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { company: 'OrbitAI', role: 'Frontend Engineer', question: 'How would you make a React application resilient to slow network conditions?', tag: 'Frontend · 12 questions' },
              { company: 'NebulaPay', role: 'Product Manager', question: 'How do you prioritize a roadmap when customer needs and reliability goals compete?', tag: 'Product · 10 questions' },
              { company: 'DevKit Labs', role: 'Data Scientist', question: 'How would you evaluate whether a model improvement is statistically meaningful?', tag: 'Data · 15 questions' },
            ].map((preview) => (
              <article className="obsidian-surface rounded-2xl p-5" key={preview.role}>
                <p className="text-xs font-semibold text-[#4338CA]">{preview.company}</p>
                <h3 className="mt-2 text-sm font-semibold text-[#0F172A]">{preview.role}</h3>
                <p className="mt-3 text-xs leading-5 text-[#475569]">“{preview.question}”</p>
                <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                  <span className="text-[11px] text-[#64748B]">{preview.tag}</span>
                  <Link className="shrink-0 text-xs font-semibold text-[#4338CA] hover:text-[#3730A3]" to="/app/mock-interview">
                    Practise <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-label="Core capabilities"
          className="grid gap-4 border-y border-[#E4E4E7] py-8 sm:grid-cols-2 lg:grid-cols-4"
        >
          {pillars.map((pillar) => (
            <div className="space-y-1" key={pillar.label}>
              <p className="text-sm font-medium text-[#09090B]">{pillar.label}</p>
              <p className="text-xs leading-relaxed text-[#71717A]">{pillar.detail}</p>
            </div>
          ))}
        </section>

        <section id="features" className="scroll-mt-24 pt-20">
          <div className="max-w-xl space-y-2">
            <p className="font-mono-num text-xs font-medium text-[#2563EB]">CAPABILITIES</p>
            <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#09090B] sm:text-3xl">
              Built for signal over noise
            </h2>
            <p className="text-sm text-[#52525B]">
              Every screen is designed around measurable candidate preparation and structured
              hiring decisions.
            </p>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-3">
            <article className="obsidian-surface rounded-xl p-6 lg:col-span-2">
              <p className="font-mono-num text-xs font-medium text-[#2563EB]">01 / RESUME AI</p>
              <h3 className="mt-3 text-lg font-semibold text-[#09090B]">
                Structured Resume &amp; ATS Analysis
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52525B]">
                Upload a PDF resume to extract verified skills, surface missing requirements, and
                receive actionable improvements scored out of 100.
              </p>
            </article>

            <article className="obsidian-surface rounded-xl p-6">
              <p className="font-mono-num text-xs font-medium text-[#2563EB]">02 / PRACTICE</p>
              <h3 className="mt-3 text-lg font-semibold text-[#09090B]">
                AI Mock Interview Studio
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
                Run role-tailored technical and behavioral sessions with voice or text input and
                instant per-turn scoring.
              </p>
            </article>

            <article className="obsidian-surface rounded-xl p-6">
              <p className="font-mono-num text-xs font-medium text-[#2563EB]">03 / PIPELINE</p>
              <h3 className="mt-3 text-lg font-semibold text-[#09090B]">
                Automated Status Sync
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#52525B]">
                Application submissions, recruiter transitions, and completed scorecards emit
                signed webhook events to keep candidates informed.
              </p>
            </article>

            <article className="obsidian-surface rounded-xl p-6 lg:col-span-2">
              <p className="font-mono-num text-xs font-medium text-[#2563EB]">04 / RECRUITING</p>
              <h3 className="mt-3 text-lg font-semibold text-[#09090B]">
                Skill-Ranked Shortlisting
              </h3>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52525B]">
                Recruiters publish structured job requirements, inspect top candidate skill matches
                with gap breakdowns, and advance applicants across clear stages.
              </p>
            </article>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-24 pt-20">
          <div className="grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Upload & Analyze',
                detail: 'Add your PDF resume and inspect skills, strengths, and ATS gaps.',
              },
              {
                step: '02',
                title: 'Practice Interviews',
                detail: 'Complete a calibrated mock interview and review your scorecard.',
              },
              {
                step: '03',
                title: 'Apply & Track',
                detail: 'Submit tailored applications and follow every status transition.',
              },
            ].map((item) => (
              <div className="obsidian-surface rounded-xl p-6" key={item.step}>
                <p className="font-mono-num text-xs font-medium text-[#2563EB]">
                  STEP {item.step}
                </p>
                <h3 className="mt-2.5 text-[15px] font-semibold text-[#09090B]">{item.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#52525B]">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="for-recruiters" className="scroll-mt-24 pt-20">
          <div className="obsidian-surface flex flex-col justify-between gap-6 rounded-2xl p-8 md:flex-row md:items-center">
            <div className="max-w-xl space-y-2">
              <p className="font-mono-num text-xs font-medium text-[#2563EB]">GET STARTED</p>
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#09090B]">
                Ready to enter your NEXORA workspace?
              </h2>
              <p className="text-sm text-[#52525B]">
                Create a candidate or recruiter account in seconds.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link className="btn-primary px-5 py-2.5" to="/register">
                Create account
              </Link>
              <Link className="button px-5 py-2.5 text-sm" to="/login">
                Sign in
              </Link>
            </div>
          </div>
        </section>

        <footer className="mt-20 flex flex-wrap items-center justify-between gap-4 border-t border-[#E4E4E7] pt-8 text-xs text-[#71717A]">
          <span className="font-semibold tracking-[0.14em] text-[#52525B]">NEXORA</span>
          <span>&#169; {new Date().getFullYear()} NEXORA. All rights reserved.</span>
        </footer>
      </div>
    </main>
  );
}

export default function App() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (getStoredToken()) {
      void dispatch(restoreSession());
    }
  }, [dispatch]);

  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-screen items-center justify-center bg-[#EEF2F6] text-sm text-[#475569]"
          role="status"
          aria-live="polite"
        >
          Loading page...
        </div>
      }
    >
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/for-employers" element={<ForEmployersPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/app" element={<AppHomePage />} />
            <Route path="/app/jobs" element={<JobSearchPage />} />
            <Route path="/app/jobs/:id" element={<JobDetailsPage />} />
            <Route element={<ProtectedRoute roles={['candidate']} />}>
              <Route path="/app/profile" element={<CandidateProfilePage />} />
              <Route path="/app/resumes" element={<ResumeManagementPage />} />
              <Route path="/app/resume-analyzer" element={<ResumeAnalyzerPage />} />
              <Route path="/app/mock-interview" element={<MockInterviewPage />} />
              <Route path="/app/saved-jobs" element={<SavedJobsPage />} />
              <Route path="/app/applications" element={<MyApplicationsPage />} />
              <Route path="/app/applications/:id" element={<ApplicationDetailsPage />} />
            </Route>
            <Route element={<ProtectedRoute roles={['recruiter']} />}>
              <Route path="/app/recruiter/jobs" element={<RecruiterJobsPage />} />
              <Route path="/app/recruiter/jobs/new" element={<RecruiterJobForm />} />
              <Route path="/app/recruiter/jobs/:id/edit" element={<RecruiterJobForm />} />
              <Route path="/app/recruiter/applications" element={<RecruiterApplicationsPage />} />
              <Route
                path="/app/recruiter/applications/:id"
                element={<RecruiterApplicationDetailsPage />}
              />
            </Route>
            <Route element={<ProtectedRoute roles={['admin']} />}>
              <Route path="/app/admin" element={<AdminDashboardPage />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
