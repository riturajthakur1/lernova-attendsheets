# Lernova Attendsheets

Attendance management for teachers, students, institutions, department administrators and platform administrators. The app includes academic structure/batches/semesters, course assignments, attendance and QR sessions, device approval, absence explanations, reporting and account settings. Public marketing pages share the frontend.

## Project layout

- `sheets-frontend/`: Next.js application, marketing pages, public brand assets, client API utilities.
- `sheets-backend/`: FastAPI API, MongoDB persistence, authentication, institution workflows.
- `deployment/`: hosting instructions and public environment templates; private import files are kept locally.

The local workspace also has `Temp/` for reference files, regression tests and verification reports. This folder is not included in this production repository and is not required to run the app.

Keep `public/`, dependency manifests/lockfile and configuration with their application. Regression tests and their development requirements are under `Temp/tests/`, excluded from production packaging. `node_modules/`, `.next/`, `.venv/` and Python caches are local generated/runtime files, not source archives.

## Local development

Backend, from `sheets-backend`:

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
# For a new setup only: copy .env.example to .env and configure it.
.venv/Scripts/python.exe main.py
```

Use MongoDB, a unique `SECRET_KEY`, your `FRONTEND_URL`, allowed `CORS_ORIGINS`, and email provider settings from `.env.example`. Existing environment files should be preserved. The backend defaults to `http://127.0.0.1:8000`.

Frontend, from `sheets-frontend`:

```powershell
yarn install --frozen-lockfile
# For a new setup only: copy .env.example to .env.local.
yarn dev
```

Open `http://localhost:3000`. `NEXT_PUBLIC_API_URL` must point to the running backend. Only public browser configuration belongs in this file; database, signing, email and payment secrets belong in the backend environment. Restart the appropriate process after environment changes. If a port is already occupied, use the existing server or stop it from its original terminal before starting another instance.

## Vercel and Render deployment

See [deployment/README.md](deployment/README.md) for the configured domains, private environment import files, Render and Vercel settings, same-origin authentication proxy, and UptimeRobot HTTP health monitoring. Local development environment files remain separate from production configuration.

## Super administrator

Sign in at `http://localhost:3000/super-admin/login`. The platform dashboard is `/super-admin`; institution owners and HODs have different accounts and permissions.

For the first platform account:

1. Configure a unique `SUPER_ADMIN_BOOTSTRAP_SECRET` in `sheets-backend/.env` and restart the backend.
2. Open `http://localhost:3000/super-admin/bootstrap`.
3. Enter the exact server bootstrap secret, your name, an unused email address and a password of 10–128 characters.
4. After creation, remove the bootstrap secret from the environment and restart the backend. Setup also automatically locks once an administrator exists.

There are no seeded/default administrator credentials. Existing platform administrators manage further platform accounts through the dashboard. A locked bootstrap screen means an administrator already exists or bootstrap is not enabled; use the existing account rather than changing database records.

## Verification

Frontend checks available from this repository: `yarn lint` and `yarn build` from `sheets-frontend`.

The remaining commands below apply to the original development workspace, where the unpublished `Temp/tests/` folder is available. The frontend's `yarn test:unit` script also requires that local folder.

Backend: install `../Temp/tests/requirements-dev.txt`, then run `.venv/Scripts/python.exe -m pytest -c ../Temp/tests/pytest.ini ../Temp/tests/backend` from `sheets-backend`. These tests use isolated in-memory storage and stub providers. `Temp/tests/manual_mongodb_diagnostic.py` is an opt-in write diagnostic for a disposable database only; never run it against production.

Browser verification harness: `Temp/tests/backend/run_browser_backend.py` explicitly starts a disposable backend on port 8001, with local captured mail and no payment credentials. Use a separate frontend configured to that test backend; do not add demo data to the application database.

## Performance and API conventions

Use the shared API/session client for authenticated requests and the classroom persistence queue for attendance/roster saves. PDF, Excel, CSV and QR engines load when their actions are invoked. Roster validation uses indexed lookups and rejects more than 10,000 rows. Workspace and report related records are fetched in scoped batches instead of per-row database queries. Keep tenant/role checks server-side when extending these paths.

## Institution classroom permissions and joining

Owners and department administrators create and assign institution classes, and control names, enrollment modes, custom columns and thresholds. Assigned teachers record attendance and export permitted reports. Attendance saves automatically; failed writes offer Retry saving. Independent teachers retain management of their own classes.

Code-enrollment classes use self-enrollment rosters; Excel imports and manual student edits are unavailable. Institution students sign up with Department Code and Batch Code (no institution, teacher or individual class code is required). Codes are available to administrators under Join codes. Both codes must identify the same institution and permission branch. Matching batch courses, across semesters, enroll automatically. Newly assigned courses also enroll existing batch members. A full class is reported as pending and retried when the student refreshes their workspace. Existing institution students without a batch can connect it from Department & batch in their student workspace.

To remove an institute teacher or student, open Teachers or Students, open their profile, and select **Remove from institution**. Owners can remove either role; department administrators are limited to their own branches. Removal revokes sessions and membership. Removed students leave active rosters and cannot rejoin that institute through batch codes; their removed roster records are retained internally for history. Removed teachers' course classes and attendance remain, with no assigned teacher, ready for an administrator to reassign. The person's Lernova account is retained. Administrator accounts cannot be removed through this control.

Student Classes opens with all enrollments, period-specific attendance summaries, search and an attention filter. Selecting a class opens `/student/dashboard/classes?class=<id>` with attendance history, calendar, schedule and teacher details. The global period applies throughout; unmarked dates are excluded, and present plus late sessions count toward attendance. Each class's at-risk threshold takes precedence over the workspace's attendance requirement.

Students use the **Scan attendance** button in the workspace header. They first choose an enrolled class, then enable the camera on the scanner screen. A QR from a different class is rejected. Changing classes or closing the scanner releases the camera.

Student totals count distinct people across courses, using account/enrollment identity and normalized email for legacy rosters. Names and roll numbers alone never merge people. Dashboards, reports and cached teacher overview totals follow this rule. Class rosters and report detail rows remain specific to each course; report summaries include `student_class_records` separately from the distinct `students` count.

Security, privacy, database maintenance and production configuration: [SECURITY_AND_PRIVACY.md](SECURITY_AND_PRIVACY.md).
