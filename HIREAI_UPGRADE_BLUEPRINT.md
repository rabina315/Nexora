# NEXORA — Enterprise SaaS & Indian Recruitment Upgrade Blueprint

> **Agent Memory & Execution Rule:** Read this file before modifying any frontend or backend code. Implement changes **one phase at a time**, keep all existing FastAPI routes (`localhost:8000`), MongoDB collections, React Router paths, and n8n webhook integrations (`NEXORA Email Automation`) 100% backward-compatible, and run `npm run typecheck` + `npm run build` after each phase.

## 1. Visual Design System: Cool Slate Mist & Deep Indigo (Enterprise SaaS)
- **Canvas Background (`--bg-canvas`):** `#EEF2F6`
- **Primary Elevated Cards (`--surface-card`):** `#FFFFFF` with `1px solid #CBD5E1` border (hover: `#94A3B8`) and shadow `0 2px 10px rgba(15, 23, 42, 0.04)`
- **Nested / Sub-Cards & Table Headers:** `#F8FAFC` with `1px solid #E2E8F0` border
- **Frosted Top Navbar:** `rgba(238, 242, 246, 0.88)` with `backdrop-filter: blur(12px)` and `1px solid #CBD5E1` bottom border
- **Typography:** `#0F172A` primary slate ink, `#475569` secondary body, `#64748B` muted metadata (`Inter` + `JetBrains Mono`)
- **Primary Accent:** Deep Indigo `#4338CA` (hover: `#3730A3`)
- **Semantic Badges:** `SHORTLISTED` (`bg-emerald-50 text-emerald-700 border-emerald-200`), `APPLIED` (`bg-indigo-50 text-indigo-700 border-indigo-200`), `INTERVIEW` (`bg-amber-50 text-amber-800 border-amber-200`), `REJECTED` (`bg-rose-50 text-rose-700 border-rose-200`)

## 2. Public Landing Page Architecture (Naukri / Instahyre Inspired)
- **Top Navbar:** `NEXORA` brand mark, `Jobs`, `Companies`, `AI Studio`, `Campus`, `Login`, `Register`, and a separated right-side link `For Employers / Recruiters →` routing to `/for-employers`.
- **Hero & Three-Part Pill Search Bar:** Unified pill search bar (`Skills / Designations` | `Experience` | `Location` + `Search` button) + two rows of interactive quick-filter chips (`Remote`, `Product SaaS`, `Full Stack`, `AI & ML`, `QA & Testing`, `Startup`, `Fresher`, `FinTech`).
- **Top Hiring Categories & Featured Companies Grid:** Category cards + filterable company cards (`All`, `FinTech`, `AI & SaaS`, `Developer Tools`) with ratings, review counts, and `View jobs`.
- **NEXORA Campus Banner & AI Interview Prep Hub:** Dedicated early-career/fresher banner + company/role interview question previews.

## 3. Candidate Onboarding & Naukri-Style Dashboard
- **Candidate Onboarding & Resume Auto-Parser:** Name, Email, Phone, Work Status (`Experienced`/`Fresher`), Target Role, Preferred City, Expected CTC (`₹ LPA`), Notice Period (`Immediate`, `15 Days`, `30 Days`), plus Drag-and-Drop Resume Upload showing ATS Readiness Score (`0–100`), extracted skill chips, and live Profile Strength % bar.
- **3-Column Naukri-Style Candidate Dashboard:** Left profile strength & filters (`₹ LPA`, Notice Period, Work Mode), Center curated jobs feed (`₹ LPA`, Notice Period badge, `⚡ Early Applicant`, `✓ Verified Skills`, `1-Click Apply`), and Right 4-stage live Application Status Tracker (`Applied` → `AI Evaluated` → `Shortlisted` → `Interview`).

## 4. Dedicated Employer Portal (`/for-employers`) & Cutshort/Weekday Recruiter Desk
- **Separate Employer Entry (`/for-employers`):** Corporate Work Email validation (flags `@gmail.com` for manual review, shows `Corporate Domain Verified` badge for company domains), Company Name, Website, and a `1-Click Demo Recruiter Login` option.
- **Cutshort & Weekday Recruiter Desk (`RecruiterApplicationsPage`):** Filter by Notice Period, Role, and Skills; display AI Match Score, Expected CTC (`₹ LPA`), Notice Period, and Verified Skill Chips; `Shortlist & Notify` (`SHORTLISTED`) and `Schedule Interview` (`INTERVIEW`) buttons calling `PATCH /api/applications/{id}/status` with a live n8n Gmail webhook confirmation toast.

## 5. Phased Execution Checklist
- [x] **Phase 1:** Confirm `index.css` Cool Slate & Deep Indigo design tokens and semantic badge styles.
- [x] **Phase 2:** Upgrade Public Landing Page (`/`) with Pill Search Bar, Quick Chips, Featured Companies, and `For Employers` link.
- [x] **Phase 3:** Build `/for-employers` Recruiter Onboarding & Corporate Email Verification page.
- [x] **Phase 4:** Upgrade Candidate Onboarding (Resume Auto-Parser + LPA/Notice fields) & 3-Column Naukri-Style Dashboard.
- [x] **Phase 5:** Upgrade Recruiter Desk with Indian Hiring Signals (`₹ LPA`, Notice Period, AI Score) and `Shortlist & Notify` + n8n toast feedback.
