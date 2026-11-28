# BD GeoIntel

## Local administrator login

Use this account only for the local development stack:

- Email: `admin@geointel.local`
- Password: `Admin123!Secure`

The account is assigned `Super Admin` by `GEOINTEL_INITIAL_SUPER_ADMIN_EMAILS`.
Change or remove this account and credential before deployment.

BD GeoIntel is a front-end prototype for exploring Bangladesh district data through an interactive map, district profiles, comparisons, a rule-based chat panel, and a local data editor. The dashboard uses the existing ten-record sample dataset. The full-screen District Map is available as a separate view and supports District and Upazila boundaries.

The dashboard's ten sample district indicator records remain bundled in `src/data/districtsData.js`; edits are temporary browser state and the indicators are not yet connected to the backend. The backend now has a PostGIS geographic catalog seeded with 8 divisions and 64 districts. The boundary source remains explicitly unverified, and no sample indicators are published as authoritative data. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

The app opens with a presentation login and overview. **Continue as a guest** enters a non-account demo view and does not receive a backend role or protected API access. Registered backend accounts authenticate with email/password and receive role assignments from `/auth/me`. Super Admin, Data Manager, and Reviewer accounts can open the admin workspace; Viewer accounts cannot. The overview provides links to the existing district explorer, boundary map, zilla intelligence map, and optional Google Maps preview.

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

Authenticated users can upload 1–10 PDF, DOCX, XLSX, or CSV files per batch at
`POST /api/v1/uploads/batches`; each file is limited to 25 MiB by default
(`GEOINTEL_MAX_UPLOAD_FILE_BYTES`). The API validates file type and content,
rejects duplicate SHA-256 hashes, stores bytes under a random private key, and
creates extraction jobs without exposing storage keys. Batch and job status is
available from the batch list/detail routes. Users can download their own files
through an authorized no-store API response and read extracted segments at
`GET /api/v1/uploads/files/{file_id}/content`. Failed jobs can be retried up to
three total processing attempts.

Celery processes PDF, DOCX, XLSX, and CSV files asynchronously. Extraction
retains page, paragraph, table, workbook, sheet, row, column, and cell-position
metadata, including Bangla text. Scanned-PDF OCR is optional and disabled by
default; enable it with `GEOINTEL_OCR_ENABLED=true` and set
`GEOINTEL_OCR_LANGUAGES` (default `ben+eng`). The Compose image includes
Poppler, Tesseract, and Bengali/English language data.

The React admin workspace exposes document upload through this backend: select
1–10 PDF, DOCX, XLSX, or CSV files, monitor batch/job status, preview extracted
content, download source files, and retry failed jobs. Administrative navigation
uses backend-issued `Super Admin`, `Data Manager`, and `Reviewer` roles. FastAPI
enforces upload/review permissions independently of the frontend:
`Super Admin` and `Data Manager` can upload; `Reviewer` can inspect and retry;
`Viewer` cannot upload or retry. React controls mirror the same role matrix.

Compose mounts the persistent `uploads_data` volume at `/app/storage` for the
non-root API and worker. It is not a frontend/static mount. `STORAGE_BACKEND=local`
is the default. R2 is optional; configure its endpoint, bucket, and credentials
only when using a private R2 bucket. Local storage and upload APIs work without
cloud credentials.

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