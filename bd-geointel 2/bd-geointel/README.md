# BD GeoIntel

## Local administrator login

Use this account only for the local development stack:

- Email: `admin@geointel.local`
- Password: `Admin123!Secure`

When `GEOINTEL_ADMIN_TEST_MODE=true`, Docker Compose creates this account on API
startup if it does not already exist. It receives the `Super Admin` role. With
Supabase configured, sign in with these credentials through the local development
login form; other accounts continue to use Supabase. You can override the
credentials with `GEOINTEL_LOCAL_ADMIN_EMAIL` and
`GEOINTEL_LOCAL_ADMIN_PASSWORD`. This account is created only in development;
change or remove these credentials before deployment. For an API run directly
from the backend directory, run `python -m app.seed_local_admin` after applying
the database migrations.

BD GeoIntel is a front-end prototype for exploring Bangladesh district data through an interactive map, district profiles, comparisons, a rule-based chat panel, and a local data editor. The dashboard uses the existing ten-record sample dataset. The full-screen District Map is available as a separate view and supports District and Upazila boundaries.

The dashboard's ten sample district indicator records remain bundled in `src/data/districtsData.js`; edits are temporary browser state and the indicators are not yet connected to the backend. The backend now has a PostGIS geographic catalog seeded with 8 divisions and 64 districts. The boundary source remains explicitly unverified, and no sample indicators are published as authoritative data. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

The app opens with a presentation login and overview. **Continue as a guest** enters a non-account demo view and does not receive a backend role or protected API access. When Supabase is configured, the official Supabase JavaScript client handles email/password registration, sign-in, session persistence, refresh, and sign-out. The backend validates Supabase access tokens and assigns roles through `/auth/me`; without Supabase configuration, the existing local FastAPI account flow remains available. Super Admin, Data Manager, and Reviewer accounts can open the admin workspace; Viewer accounts cannot. The overview provides links to the existing district explorer, boundary map, zilla intelligence map, and optional Google Maps preview.

For manual local admin testing, the development sign-in page also shows **Open admin workspace (local test only)**. This requests a temporary-purpose Super Admin test session from the backend without credentials. Enable `GEOINTEL_ADMIN_TEST_MODE=true` in the root `.env` used by Docker Compose (or `ADMIN_TEST_MODE=true` in `backend\.env` for a directly run API). The setting is rejected outside `ENVIRONMENT=development`; the Compose API port is bound to `127.0.0.1`. The test account can perform real backend operations, so never expose the development API or enable this mode in a shared or production environment. Normal account authentication and role checks remain unchanged.

The admin/viewer split is enforced in FastAPI and mirrored in the React navigation. Viewer sessions do not render admin controls. Backend role middleware blocks unauthorized document and user-management API calls even if browser UI state is manipulated.

## Stack

- React 18 and Vite
- Tailwind CSS 3
- Leaflet and React Leaflet
- lucide-react

## Setup

From this directory, run:

```sh
npm install
npm run dev
```

Vite serves the development app at `http://localhost:3000` by default.

## Scripts

- `npm run dev` starts the development server.
- `npm run build` creates a production build in `dist/`.
- `npm run preview` serves the production build locally.
- `npm run lint` runs ESLint.
- `npm test` runs Vitest.
- `npm run validate:sources` validates `src/data/sources.json`.
- `npm run boundaries:upazila` validates and regenerates the DRIP upazila boundary shards.

## Backend foundation (development)

The backend and the dashboard's location-sharing panel are connected. General account login uses FastAPI bearer tokens. Location groups use authenticated WebSocket updates with automatic reconnect and a 30-second HTTP reconciliation fallback.

Requirements: Python 3.14 and Docker Desktop.

Copy `.env.example` to `.env`, then start the API, PostgreSQL/PostGIS, Redis,
and Celery worker from this directory:

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Compose runs the initial Alembic migration before starting FastAPI. Verify
`http://127.0.0.1:8000/api/v1/health` and browse the interactive API at
`http://127.0.0.1:8000/docs`. To stop the services without deleting database
data, run `docker compose down`.

The API currently provides account registration and bearer-token login,
server-authorized temporary location groups, and the initial PostGIS intelligence
schema. WebSocket connections authenticate
with the bearer token in their first message; group membership is checked before
the initial snapshot and before sending updates. Redis Pub/Sub distributes
revisioned group snapshots, while clients ignore stale revisions and reconcile
over HTTP every 30 seconds. Development endpoints and the React app are not a
production-ready deployment. Group expiry is enforced by the API, and expired
group/location records are purged by the worker every minute. Default database
credentials and the development JWT secret are for local use only. Before
production, set `GEOINTEL_ENVIRONMENT=production`, `GEOINTEL_DB_PASSWORD` to a
strong URL-safe password, and `GEOINTEL_JWT_SECRET` to a unique random secret
of at least 32 characters; configure TLS, rate limits, and allowed CORS origins.
Production settings reject the default JWT secret and database password.

## Supabase Auth setup (free tier)

The app uses `@supabase/supabase-js` for browser authentication. Supabase Auth
provides identity and sessions; BD GeoIntel's API remains responsible for role
authorization. Only the API's configured roles grant access to protected
features.

1. Create a free project at [supabase.com](https://supabase.com/). In the
   project dashboard, open **Authentication → Providers → Email** and enable
   email/password sign-in. Keep email confirmation enabled so new accounts
   must verify their address before they can authenticate.
2. Open **Authentication → URL Configuration**. Set the Site URL to
   `http://localhost:3000` for local development and add
   `http://localhost:3000/**` and `http://127.0.0.1:3000/**` to the redirect
   URL allow list. Registration and password recovery redirect to the app's
   current origin. Add your deployed app's exact HTTPS origin and callback path
   before production use.
3. In **Project Settings → API**, copy the Project URL and the public
   `anon`/publishable key. Never copy the `service_role`/secret key into the
   browser or any `VITE_` variable.
4. In the app directory, copy `.env.example` to `.env`. Set the following
   values to the Project URL and public key. The `VITE_` values configure the
   browser client; the server-side values configure the API verifier:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-or-publishable-key
   SUPABASE_URL=https://your-project-ref.supabase.co
   SUPABASE_ANON_KEY=your-public-anon-or-publishable-key
   ```

   For a directly run API, set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in
   `backend/.env` as well. The API validates each Supabase access token against
   Supabase Auth's `/auth/v1/user` endpoint and requires a confirmed email.
   It does not need a Supabase JWT signing secret. Never put signing secrets
   or service-role keys in browser environment variables.
5. To make the first Supabase account a Super Admin, set
   `GEOINTEL_INITIAL_SUPER_ADMIN_EMAILS` in the root `.env` to that account's
   exact email address **before its first successful sign-in**. New users
   otherwise receive the Viewer role. Existing role assignments can be changed
   by a Super Admin in User Management.
6. To recover a password, use **Forgot password?** on the sign-in form, open
   the email link in the same browser origin, and set a new password. Restart
   Vite and the API after changing environment values. For Docker Compose, run
   `docker compose up -d --force-recreate api`; restart `npm run dev` if it is
   already running. Create an account, follow the confirmation email, then
   sign in. The app should load `/auth/me`, provision the API profile, and show
   its server-assigned role.

### Account, password, and session storage

- Supabase Auth owns Supabase account credentials. Passwords are handled and
  stored by Supabase Auth; the browser app does not save the user's password
  and does not send it to the BD GeoIntel API when Supabase is configured.
- The Supabase JavaScript client persists its session in browser `localStorage`
  under a project-scoped `sb-…-auth-token` key. That value includes access and
  refresh tokens plus user/session metadata; it is not the password. The app
  also copies the current access token to `sessionStorage` under
  `bd-geointel-location-access-token-v1` for API requests. Signing out clears
  the app copy and signs out this browser's Supabase session.
- After successful Supabase authentication, the API keeps an application
  profile in its configured database: the Supabase user ID, email, display
  name, and role assignments. The `password_hash` field is used for local
  FastAPI accounts; Supabase-provisioned profiles receive a random unusable
  hash, not the user's Supabase password. Role and application data are not
  stored in Supabase by this integration.
- Local FastAPI accounts are a separate fallback. Their password hashes are
  stored in the BD GeoIntel database, and no password-reset email flow is
  configured for that fallback.

The default local FastAPI login remains available when the Supabase browser
variables are blank. Use separate Supabase projects or credentials for
production, configure the production Site URL/redirects and API CORS origins,
and do not enable the development admin test endpoint in a shared deployment.
The backend example file previously contained a Supabase signing-secret value.
If that value was ever active in the Supabase project, rotate the project's
signing keys and revoke existing sessions; repository cleanup cannot invalidate
tokens already issued.

Authenticated users can upload 1–10 PDF, DOCX, XLSX, or CSV files per batch at
`POST /api/v1/uploads/batches`; each file is limited to 25 MiB by default
(`GEOINTEL_MAX_UPLOAD_FILE_BYTES`). The API validates file type and content,
rejects duplicate SHA-256 hashes, stores bytes under a random private key, and
creates extraction jobs without exposing storage keys. Batch and job status is
available from the batch list/detail routes. Users can download their own files
through an authorized no-store API response and read extracted segments at
`GET /api/v1/uploads/files/{file_id}/content`. Failed jobs can be retried up to
three total processing attempts.

Celery processes PDF, DOCX, XLSX, and CSV files asynchronously. PDF uploads use
Docling for layout-aware extraction and page-level Markdown; DOCX, XLSX, and
CSV retain their specialized paragraph, table, workbook, sheet, row, column,
and cell-position extraction, including Bangla text. Docling models are
downloaded on the first PDF conversion and cached by the worker. Scanned-PDF
OCR remains optional and disabled by default; enable it with
`GEOINTEL_OCR_ENABLED=true` and set `GEOINTEL_OCR_LANGUAGES` (default
`ben+eng`). The Compose image includes Poppler, Tesseract, and Bengali/English
language data. Set `GEOINTEL_DOCLING_ENABLED=false` to use the legacy PDF
parser instead.

The React admin workspace exposes document upload through this backend: select
1–10 PDF, DOCX, XLSX, or CSV files, monitor batch/job status, preview extracted
content, download source files, and retry failed jobs. Administrative navigation
uses backend-issued `Super Admin`, `Data Manager`, and `Reviewer` roles. FastAPI
enforces upload/review permissions independently of the frontend:
`Super Admin` and `Data Manager` can upload; `Reviewer` can inspect and retry;
`Viewer` cannot upload or retry. React controls mirror the same role matrix.

Data Managers and Super Admins can cancel queued or active extraction jobs,
abort an in-progress browser upload, and permanently delete uploaded files.
Deletion also removes extracted content and is blocked while a file is linked
to source evidence or candidate claims. If a browser upload is cancelled after
the API has already accepted it, refresh upload history and delete the resulting
batch file if needed.

Compose mounts the persistent `uploads_data` volume at `/app/storage` for the
non-root API and worker. It is not a frontend/static mount. `STORAGE_BACKEND=local`
is the default. R2 is optional; configure its endpoint, bucket, and credentials
only when using a private R2 bucket. Local storage and upload APIs work without
cloud credentials.

### Optional iLoveAPI PDF processing

The admin document workspace can explicitly send a single stored PDF to
[iLoveAPI](https://www.iloveapi.com/docs/api-reference) for standard OCR. Its
[API free plan](https://www.iloveapi.com/pricing) currently includes 2,500 monthly credits for
non-AI tools; standard OCR costs 5 credits/page. The app estimates pages and
credits before queueing each job, applies an app-side monthly credit ceiling
(`GEOINTEL_ILOVEPDF_MONTHLY_CREDIT_LIMIT`, default 2,500), and checks the
provider's remaining balance before uploading a PDF. This counter covers jobs
submitted through this app; provider usage elsewhere on the same account is
accounted for only by the live remaining-credit check.

AI Summarize costs 30 credits/page and is **not included** in the free plan. It
is implemented but disabled by default; only set
`GEOINTEL_ILOVEPDF_AI_ENABLED=true` after confirming paid AI credits are
available. OCR is also disabled by default; enable it with
`GEOINTEL_ILOVEPDF_OCR_ENABLED=true`. Both settings are read by the Compose API
and Celery worker. For a directly run backend, set `ILOVEPDF_OCR_ENABLED`,
`ILOVEPDF_AI_ENABLED`, and `ILOVEPDF_MONTHLY_CREDIT_LIMIT` in `backend\.env`.

The server sends the iLoveAPI secret in the `X-Api-Key` header; the key is never
sent to the browser. The public key is not needed for this server-side
authentication mode. Do not put either key in a `VITE_` variable. OCR outputs
are saved as private files beside the original in configured local storage or
private R2, with page-level OCR evidence shown in the admin workspace. AI
summaries use Markdown output for on-screen reading and download. Both are
drafts: iLovePDF Summarize does not return schema-validated district indicator
JSON, and this integration does not auto-publish values into the zilla map.
Admins can search/filter extracted evidence by its text, content type, and page;
verify facts and provenance before using the existing review/publication flow.
The current iLovePDF Summarize API language list does not include Bengali, so
the gated summary workflow requests English output; standard OCR is configured
for Bengali (with English included by the provider).
The admin can export the currently filtered extraction/OCR evidence as JSON;
it includes source filename, page/cell position, content type, quotation text,
and an `unreviewed` status rather than inventing district facts or values.

Original uploads, extraction results, and iLoveAPI output files stay private
until an authorized admin deletes the source file; deletion removes its
associated provider outputs too. Temporary upload staging files are removed
after ingestion. The worker asks iLoveAPI to delete each remote task after
processing/download; if that cleanup request fails, the UI shows a warning and
iLoveAPI documents automatic task-file expiry after a short tier-dependent
period (up to two hours). Provider failures, unsupported PDFs, rate limits, and
insufficient credits remain visible as failed job statuses; the app does not
silently fall back to another OCR provider.

Backend tests can be run with:

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q
```

## Project map

- `src/main.jsx` mounts the React application and loads global styles.
- `src/App.jsx` owns dashboard and full-screen District Map view state.
- `src/components/DistrictMap.jsx` renders and controls the separate boundary map.
- `src/data/upazilas/README.md` documents the upazila source, status, validation, and regeneration process.
- `src/components/MapView.jsx` renders the dashboard's interactive district-center map.
- `src/data/bangladeshDistrictBoundaries.json` contains the 64-district polygon geometry used by the map.
- `src/lib/districtMap.js` provides division colors, filtering, name normalization, and basemap definitions.
- `src/data/sources.json` records map source status and known limitations.
- `scripts/validate-source-registry.mjs` checks registry structure and verification claims.
- `index.html`, `vite.config.js`, `tailwind.config.js`, and `postcss.config.js` configure the page and build.

Architecture and source-use notes are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md). Current phase status is tracked in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

The main dashboard retains the existing profile, comparison, chat, and local data-editor panels. The separate full-screen District Map view intentionally displays only the map, its boundary filters, and controls. District geometries are bundled locally from the DRIP MapViewer boundary script and are not refreshed automatically. The source does not state a license; see [`docs/DATA_SOURCES.md`](docs/DATA_SOURCES.md) before redistributing or using the data outside this requested map reproduction. Raster basemaps are fetched from their providers at runtime and require an internet connection.

## Google Maps preview

The dashboard's existing Leaflet map and district-data controls are unchanged. Use **Google Map** in the dashboard toolbar to open the separate Google Maps preview. It starts at `23.68, 90.35`, zoom 7, and uses approximate Bangladesh viewport bounds configured in `src/lib/googleMapsConfig.js`. The map loads the Maps JavaScript API once per page and pins its channel to `quarterly`.

To enable the preview:

1. In Google Cloud, enable **Maps JavaScript API** and attach billing to the project.
2. Create a browser API key, restrict it to the app's HTTP referrers, and restrict API access to **Maps JavaScript API**. The browser key is necessarily visible to visitors; referrer restrictions and API restrictions are required.
3. Create a JavaScript Map ID in Map Management and configure its cloud styling as needed. Advanced Markers require a Map ID.
4. Copy `.env.example` to `.env.local` and set `VITE_GOOGLE_MAPS_API_KEY` and `VITE_GOOGLE_MAPS_MAP_ID`. Vite exposes `VITE_` values to the browser, so do not put server-side secrets in them. When the local Map ID is blank, development uses Google's `DEMO_MAP_ID`; production requires a real Map ID.
5. Restart Vite after changing environment variables. If the key, referrer/API restrictions, network, or Maps setup prevents loading, the preview displays an error and retry action.

Google Cloud has **no default spending cap**. Configure API quotas, monitor usage, and set billing budget alerts before sharing a deployment. The Bangladesh restriction is approximate and limits the viewport rather than map tile access; verify the extent and any geographic/compliance requirements before release.