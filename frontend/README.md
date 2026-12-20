# NEXORA Frontend

React, TypeScript, and Vite frontend for the NEXORA career and recruiting workspace.

## Local development

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

The local API URL in `.env.example` points to `http://127.0.0.1:8000/api/v1`. See the root [README](../README.md) for backend setup, environment variables, and deployment instructions.

## Vercel deployment

- Set the Vercel project Root Directory to `frontend`.
- Add `www.nexorajobsai.com` as a project domain and configure its DNS using the values Vercel provides.
- Set Production environment variable `VITE_API_BASE_URL` to `https://api.nexorajobsai.com/api/v1`.
- Redeploy after changing environment variables; Vite includes this API URL in the built frontend.

`vercel.json` sends app routes to `index.html` so client-side routes work when opened directly or refreshed.
