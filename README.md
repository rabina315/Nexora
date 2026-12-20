# NEXORA — AI-Powered Career & Recruiting Workspace

NEXORA is a full-stack hiring and career-preparation platform that unifies candidate workflows and recruiter pipelines in a single workspace. Candidates can manage profiles and PDF resumes, run structured **Google Gemini** resume evaluations, and track applications, while recruiters can publish roles, rank matched candidates, and synchronize hiring status updates via **n8n** webhooks.

---

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Redux Toolkit, React Router, React Hook Form + Zod, Axios
- **Backend:** Python 3.11+, FastAPI, Uvicorn, Pydantic v2, PyJWT, `bcrypt`, `pypdf`
- **Database:** MongoDB (`pymongo` async client)
- **AI & Automation:** Google Gemini (`google-genai` structured JSON output) and n8n (HMAC-SHA256 signed event webhooks & status callbacks)

```text
├── backend-python/          # FastAPI API, services, repositories, and pytest suite
│   ├── app/
│   │   ├── api/v1/          # Auth, profiles, resumes, jobs, applications, AI analysis, webhooks
│   │   ├── core/            # Settings, MongoDB client, JWT/bcrypt security, error handlers
│   │   ├── repositories/    # MongoDB data access layer
│   │   ├── schemas/         # Pydantic request/response contracts
│   │   └── services/        # Business logic & Gemini resume analyzer
│   ├── tests/               # Pytest unit & integration tests
│   └── Dockerfile           # Production container image
├── frontend/                # React + TypeScript + Vite SPA
│   ├── src/
│   │   ├── components/      # Dashboard layout & role-based ProtectedRoute
│   │   ├── lib/             # Axios client, token persistence, error helpers
│   │   ├── pages/           # Candidate & recruiter views
│   │   └── store/           # Redux Toolkit auth state & session restoration
│   └── vercel.json          # Vercel SPA rewrite rules
└── render.yaml              # Render deployment blueprint for FastAPI service
```

---

## Core Features

- **AI Resume Analyzer:** Extracts text from uploaded PDF resumes (`pypdf`) and generates structured feedback (`overallScore`, `skills`, `matchedSkills`, `missingSkills`, `strengths`, `weaknesses`, `improvements`, and `atsSuggestions`) using Google Gemini.
- **Job Marketplace:** Public job search and filtering, job detail views, candidate bookmarking (`/saved-jobs`), and end-to-end application submission & withdrawal.
- **Recruiter Screening:** Role-gated recruiter workspace for job CRUD, status management, candidate matching (`/jobs/{id}/matches`), and applicant pipeline updates (`APPLIED` -> `SHORTLISTED` -> `INTERVIEW` -> `HIRED` / `REJECTED`).
- **Automated Hiring Sync:** Emits HMAC-signed webhook events on application creation and status transitions to n8n, with a verified callback endpoint (`/api/v1/webhooks/n8n`).
- **AI Mock Interview Studio (Roadmap):** Showcased on the landing page as an upcoming interactive practice module.

---

## Local Setup

### Prerequisites
- Python 3.11+
- Node.js 18+
- MongoDB (local instance or MongoDB Atlas)

### 1. Backend (`backend-python/`)

```powershell
Set-Location backend-python
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Update `backend-python/.env` with your `MONGODB_URI`, `MONGODB_DATABASE`, `JWT_SECRET` (32+ characters), and optionally `GEMINI_API_KEY` and n8n webhook settings. Then start the API:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API base URL: `http://127.0.0.1:8000/api/v1`
- Health check: `GET /api/v1/health`
- Run tests: `python -m pytest -v`

### 2. Frontend (`frontend/`)

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env
npm run dev
```

- Frontend dev server: `http://localhost:3000`
- Typecheck & build: `npm run typecheck && npm run build`

---

## Deployment

### Backend on Render (`render.yaml` + `backend-python/Dockerfile`)
1. Connect this repository in Render using the root `render.yaml` blueprint (or create a Docker Web Service with `rootDir: backend-python`).
2. Configure the secret environment variables in Render:
   - `MONGODB_URI`, `MONGODB_DATABASE`
   - `FRONTEND_URL` (your deployed Vercel URL, e.g. `https://hireai.vercel.app`)
   - `GEMINI_API_KEY` (and `GEMINI_MODEL=gemini-2.5-flash`)
   - Optional n8n variables (`N8N_APPLICATION_WEBHOOK_URL`, `N8N_STATUS_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`)
3. Render automatically builds `backend-python/Dockerfile` and monitors `/api/v1/health`.

### Frontend on Vercel (`frontend/vercel.json`)
1. Import the repository in Vercel with **Root Directory** set to `frontend`.
2. Set `VITE_API_BASE_URL` to your deployed Render API URL (including `/api/v1`, e.g. `https://hireai-api.onrender.com/api/v1`).
3. `frontend/vercel.json` rewrites all routes to `/index.html` so client-side React Router paths never 404 on refresh.
