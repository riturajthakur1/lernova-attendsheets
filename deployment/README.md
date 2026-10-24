# Deploy Lernova Attendsheets

Configured domains:

- Frontend: https://attendsheets.vercel.app
- Backend: https://attendsheets.onrender.com

The configuration is prepared locally; hosting accounts, deployments and monitoring still need to be configured in their dashboards.

Private `.env.render` and `.env.vercel` files exist only in the original local workspace. For a fresh clone, create them from `render.env.example` and `vercel.env.example`, supply your own provider credentials, and generate distinct strong signing and proxy secrets. The proxy secret must match across the two services. Do not commit the filled files.

## 1. Render backend

Create a **Web Service** from this repository, or use the repository's `render.yaml` Blueprint. If the service already exists, update it instead of creating a duplicate.

| Setting | Value |
| --- | --- |
| Root directory | `sheets-backend` |
| Runtime | Python |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:app --host 0.0.0.0 --port $PORT --no-proxy-headers --no-access-log` |
| Health check path | `/health` |
| Python version | `PYTHON_VERSION=3.12.14` (matches the tested local environment) |

In **Environment → Add from .env**, import the local private file `deployment/.env.render`. With a Blueprint, supply its `sync: false` values from that file; then add optional sandbox billing values if required. Render supplies `PORT`; do not set it to the local development port. Save and deploy. These commands follow [Render's FastAPI guide](https://render.com/docs/deploy-fastapi).

The private file contains the existing MongoDB database and email configuration, a new production signing secret, and a shared proxy secret. **It points to the same database currently configured locally.** It does not migrate, reset, or seed any records. If you want a separate production database, change `MONGO_DB_NAME` before the first deployment. Existing accounts will only be available when using the same database. The new production signing secret requires a fresh sign-in.

In MongoDB Atlas Network Access, allow the outbound IP ranges listed for your Render service. Keep the database user scoped to the intended database. Confirm the configured Brevo sender is verified. Missing network access or email configuration can prevent startup or account verification.

The Blueprint selects the free instance because a paid plan has not been requested. For dependable classroom use, choose an appropriate always-on instance. Free services sleep after 15 minutes of inactivity and can take about a minute to wake; monitoring does not guarantee availability. See [Render's free-service limitations](https://render.com/docs/free).

## 2. Vercel frontend

Import the same repository as a Vercel project and configure:

| Setting | Value |
| --- | --- |
| Root directory | `sheets-frontend` |
| Framework | Next.js |
| Node.js | 24.x |
| Install command | `yarn install --frozen-lockfile` |
| Build command | `yarn build` |
| Production domain | `attendsheets.vercel.app` |

Under **Settings → Environment Variables**, import `deployment/.env.vercel` for **Production**. This file contains:

```dotenv
NEXT_PUBLIC_API_URL=/api/backend
BACKEND_API_URL=https://attendsheets.onrender.com
API_PROXY_SECRET=<the same private value configured on Render>
```

Deploy after saving variables. Redeploy whenever these values change; the public API path is built into the frontend bundle. The project's `vercel.json` and Node engine declaration supply the build settings. Node 24 is a [supported Vercel runtime](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

Production API requests go through `https://attendsheets.vercel.app/api/backend/...`. This keeps HttpOnly session cookies on the frontend's origin. The server proxy forwards requests to Render and authenticates itself using `API_PROXY_SECRET`. Never rename that secret with a `NEXT_PUBLIC_` prefix. Vercel's trusted client IP header is used for per-visitor backend rate limits; caller-supplied forwarding headers are discarded.

Render rejects direct API calls without the proxy key, except `/health` and the signature-verified sandbox payment webhook. This is expected. Do not configure the frontend to call Render directly. Preview domains are not automatically authorized against production; configure separate preview backend credentials and exact allowed origins if previews need working authentication.

## 3. UptimeRobot

Create an **HTTP(S) website monitor**, using GET, with:

- Name: `Lernova API`
- URL: `https://attendsheets.onrender.com/health`
- Interval: 5 minutes
- Expected response: HTTP 200
- Alert contact: your chosen verified UptimeRobot contact

Use [website/endpoint monitoring](https://uptimerobot.com/website-monitoring/), rather than the ICMP ping monitor. `/health` returns 503 when MongoDB is unavailable, exposes no credentials, and caches database probes for five seconds. No proxy key or account cookie is needed for monitoring. An optional keyword check can require `"status":"ok"`.

For full-path monitoring, add `https://attendsheets.vercel.app/api/backend/health`; this also exercises the frontend proxy. A separate homepage monitor can check `https://attendsheets.vercel.app`. Monitoring may detect cold starts or outages; it does not replace an always-on service or bypass hosting quotas.

## 4. Verify after deploying

1. Open the direct backend `/health`: expect 200 with `status: ok`.
2. Open the frontend `/api/backend/health`: expect the same response. A 503 configuration message means Vercel's backend URL or proxy secret is missing/invalid; a 403 on protected API calls usually means the two proxy secrets differ.
3. Sign in through the frontend, refresh, open a protected dashboard, and sign out. Inspect browser Network: API requests should remain on the Vercel hostname. No database URL, signing secret, or proxy key should appear in browser requests or responses.
4. Verify email links point to the Vercel URL. Check a permitted attendance operation with your own account and confirm it persists after refresh.
5. Confirm an unauthenticated direct request to Render `/auth/me` returns 403. Through Vercel it should return 401 when signed out.
6. Check both hosting dashboards for errors and verify UptimeRobot receives a successful response.

The local checks use isolated storage and providers. Actual hosting, Atlas networking, provider delivery and browser sessions must still be verified after deployment.

## Platform administrator

Sign in at `https://attendsheets.vercel.app/super-admin/login`. An existing platform administrator carries over when the same database is used. The deployment file leaves `SUPER_ADMIN_BOOTSTRAP_SECRET` empty, so setup is disabled by default.

If this database has no administrator, temporarily configure a strong unique `SUPER_ADMIN_BOOTSTRAP_SECRET` on Render, redeploy, and open `https://attendsheets.vercel.app/super-admin/bootstrap`. Create the first account, then remove the secret and redeploy. An existing administrator locks bootstrap regardless of the secret. No default accounts are created.

## Private configuration and launch prerequisites

The two `.env` import files are ignored by Git. Keep them private and import them only into their intended service. Public `*.env.example` files contain names and placeholders only. Local `.env` and `.env.local` remain configured for local development. Rotate the shared proxy secret on both hosts together; rotate provider/database credentials in their provider consoles if they have previously been exposed.

Sandbox Razorpay keys remain optional; no live billing is enabled by this setup. If testing webhooks, use `https://attendsheets.onrender.com/billing/test/webhook` and the matching sandbox webhook signing secret.

`GUARDIAN_VERIFICATION_ENABLED=false` is retained intentionally. Do not enable it merely to unblock minor sign-ups: the verified guardian process needs to be operational first. Review the remaining privacy and launch prerequisites in [SECURITY_AND_PRIVACY.md](../SECURITY_AND_PRIVACY.md), including legacy student age records and operator details.
