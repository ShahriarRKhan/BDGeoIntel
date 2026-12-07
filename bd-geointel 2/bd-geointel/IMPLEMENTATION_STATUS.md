# BD GeoIntel Implementation Status

Last updated: 2026-11-28
Application root: `bd-geointel 2/bd-geointel`

Status values reflect inspected code and checks actually run. This file is a progress record, not a claim that the application is production-ready.

## Completed

| Task | Status | Evidence |
|---|---|---|
| MapViewer-style district boundary view | Implemented and verified | `src/components/DistrictMap.jsx` renders the 64 DRIP district polygons, division/district/search filters, optional labels, Open Street/ESRI imagery/topographic/None basemaps, and Bangladesh extent/reset controls. It is a separate full-screen view; the original dashboard remains available. 49 tests, build, lint, source validation, and desktop/mobile browser checks passed. Boundary source license and independent accuracy remain unverified. |
| P0.1 Repository hygiene | Implemented and verified | `.gitignore`, `README.md`, ESLint flat config, unused dependency/import removal, and Leaflet CSS bundling. `npm run build` and `npm run lint` pass. |
| P1.1 Chat intent matching | Implemented and verified | `src/lib/intentMatcher.js` uses bounded entity matching and current district records. Sample prompts, profile prompt, riverside, beach, and research boundaries are tested. |
| P1.2 Chat lifecycle | Implemented and verified | Chat stays mounted across tabs/sidebar visibility; prompts have request IDs and are consumed once. Browser check repeated tab switching five times and found one prompt/answer. |
| P1.3 Modal behavior | Implemented and verified | Hook order fixed; admin form follows its selected district; comparison selectors prevent duplicate districts; both dialogs support Escape, focus trapping/restoration, dialog semantics, and accessible labels. Browser checks passed. |
| P1.4 Search | Implemented and verified | NFC-normalized 150 ms debounce, English/Bangla names, aliases, division, rivers, agriculture, attractions; no-match and selected-but-filtered states. Browser checks covered Chittagong, চট্টগ্রাম, Cox, Buriganga, and no match. |
| P1.5 Responsive/accessibility | Implemented and verified | Mobile search, bottom-sheet sidebar, click/keyboard layer menu, named icon controls, `no-scrollbar` and `animate-fade-in` definitions. Browser checks at 375x812 and 1440x900 showed no horizontal overflow. |
| P1.6 Map correctness/reliability | Implemented and verified | Configurable keyless OSM default and matching attribution; validated coordinates; single-point navigation; multi-point fitBounds; Bangladesh reset; forest no-data styling; tile failure warning/retry. 29 tests, production build, lint, and browser checks passed. |
| Sections 1–5.9 source-governance baseline | Partially implemented | Added architecture/source-use documentation, a source registry, and a validator. OSM is recorded with official policy evidence; the prototype sample and DRIP boundary geometry remain `UNVERIFIED`. No acquisition pipeline was started. |
| Live location Phase 1 | Implemented and verified with simulated GPS | Added an explicit opt-in browser geolocation tracker, stale/error status, accuracy and last-fix display, GPS marker/accuracy circle, recenter, and stop/cleanup. Tracker unit tests and browser-injected GPS checks passed; physical device GPS was not available in the browser tool. Sharing cleanup now stops the device tracker when sharing is disabled or the group/session ends. |
| Backend foundation | Implemented and verified | Added FastAPI, settings, SQLAlchemy session management, Alembic, PostGIS, Redis/Celery configuration, Docker Compose, and a versioned health endpoint. Local Docker stack started; PostGIS 3.5.2 is available and migration `0001_auth_location_groups` applied. |
| Authenticated location groups | Implemented and verified | Added password registration/login, signed bearer tokens, server-side membership checks, hashed expiring/revocable invitations, five-member limit, explicit opt-in publishing, stale status, stop-sharing clearing, leave/end actions, and minute-based expiry cleanup. The dashboard uses authenticated WebSockets backed by Redis Pub/Sub, monotonic group revisions, exponential reconnect, and 30-second HTTP reconciliation. The local Compose stack has migration `0002_location_group_revision` applied. |
| Phase 2 — database models, migrations, and geography seed | Implemented and verified | Added divisions, districts, aliases, PostGIS geometries, attribute definitions/categories/units, upload and extraction records, sources, candidate claims/evidence, observations/evidence, roles, review actions, and audit logs. Idempotently seeded 8 divisions, 64 districts, and 72 canonical English aliases from the existing project FeatureCollection. All 64 geometries have SRID 4326 and retain `unverified` status; no statistical observations were created. Migrations `0003_intelligence_data_models` and `0004_extracted_content` are applied. |
| Phase 3 — private storage and secure uploads | Implemented and verified (local; R2 mocked) | Added local filesystem and S3-compatible R2 adapters, private random object keys, authenticated uploader-scoped batch/list/download routes, 1–10 files per batch, configurable 25 MiB per-file default, MIME/signature/archive checks, SHA-256 deduplication, staged writes with rollback cleanup, DB metadata, queued extraction-job records, and bounded retry state. Compose API upload/list/download was exercised against PostgreSQL and the shared local volume; test account, batch, and object were removed afterward. Live R2 behavior remains unverified. |
| Phase 4 — parsers, OCR, and extraction workers | Implemented and verified (local and Compose) | Added PDF, DOCX, XLSX, and CSV parsers that preserve document IDs, text, page/block/table/sheet/row/cell positions, and Bangla content. Celery dispatches persisted jobs; the worker tracks processing/completion/failure, reclaims worker-lost deliveries, stores extracted segments, and caps processing at three attempts. Owner-scoped status and extracted-content routes are available. OCR is opt-in and defaults to `ben+eng`; Compose includes Poppler and Tesseract Bengali/English data. Live Compose Bangla CSV processing and real English scanned-PDF OCR passed; Bangla OCR itself was not live-tested. |
| Frontend admin document workspace | Implemented and verified | Added a role-gated React admin workspace with backend login and server-issued role assignments. FastAPI enforces `Super Admin`, `Data Manager`, `Reviewer`, and `Viewer` permissions; React hides upload/retry controls where the role is insufficient. Live PostgreSQL verification passed for default Viewer rejection and Data Manager upload/extraction. |
| Admin source-to-district publication lifecycle | Implemented in code; provider/deployment validation pending | Source URL and extracted-document evidence can feed server-side AI drafts with citations. Added reviewer/submitter separation, required numeric evidence/source/year/unit checks, review comments, changes-requested revisions, version history, publication supersession/withdrawal, and public filtering to current published content. Public statistics preserve citation excerpts. Admin reports show upload/file/extraction/content/claim/source status, AI model and citation/review provenance, district coverage, audited actions, date/district/submitter/file-type/state filters, and CSV export. Upload and extraction transitions create audit records. AI credentials remain backend-only and must be configured; drafts never publish automatically. |

## Current Map Limitations

- The District Map view has all 64 district polygons. The dashboard's district profile dataset still has only 10 attribute records.
- DRIP publishes the geometry used here, but its license, update date, CRS declaration, and legal-boundary accuracy are not stated; do not treat it as authoritative or redistribute it until permission is confirmed.
- The confirmed scope does not include upazila, roads, markets, railway, rivers, or disaster-risk overlays.
- Google Hybrid/Satellite/Streets/Terrain options from the reference are not included because the app has no authorized Google Maps Platform integration or key. Open Street, ESRI Imagery, ESRI Topographic, and None are available.
- Esri service metadata was checked for attribution, but Esri's usage terms have not been reviewed for this deployment; confirm those terms before production use.
- OpenStreetMap standard tiles are a best-effort community service with usage rules and no SLA. Do not bulk-prefetch or use for offline downloads. Attribution is shown; production suitability and traffic load must be reviewed before deployment.

## Not Started

| Phase/task | Status | Notes |
|---|---|---|
| AI source discovery, full extraction-to-review operations, and broader GeoIntel APIs | Partially implemented | Source ingestion, cited AI drafts, independent approval, numeric evidence review, versioned publication/withdrawal, and basic workflow/coverage reports are implemented. Provider configuration and live PostgreSQL migration/deployment validation remain outstanding. Broader GeoIntel APIs and source discovery are not started. |
| D1 Source inventory/discovery | Not started | Broad candidate-source inventory and ranked data-gap review remain pending. |
| D2 Source verification/registry | Not started | A Section 5 registry baseline exists, but the D2 phase remains gated on completing and reviewing D1. No district-statistics source has been verified. |
| D3 Acquisition plan | Not started | Depends on D1 and D2 review. |
| D4 Pilot acquisition pipeline | Not started | Depends on approved D3 selection and source permissions. |
| D5 Map dataset integration | Partially implemented | The explicitly requested DRIP district geometry is bundled for map reproduction with `UNVERIFIED` provenance; broader verified dataset integration remains gated. |
| D6 Expansion/monitoring | Not started | Depends on the sequential earlier D phases. |

## Latest Validation

P1.1 source verification and freshness:

- Added migration `0008_source_governance` with reviewer identity/timestamps, verification notes, license metadata, HTTP status, health state, and last-check timestamp.
- Live Compose migration is at `0008_source_governance`; `alembic check` reports no model drift.
- Source verification is reviewer-controlled and audited.
- Unverified or rejected sources cannot generate district drafts or publish numeric claims.
- Added a weekly Celery Beat source health-check task with bounded public-URL validation.
- Existing source lifecycle, claim, and review tests were updated for explicit source verification.

P1.2 grounded RAG chat:

- Added public `POST /api/v1/intelligence/chat` retrieval from published observations and published district content.
- Retrieval includes only citations whose source is verified.
- District-code filtering and district-name matching are supported.
- The endpoint refuses when no verified evidence is available.
- Configured chat-completions providers are validated server-side against supplied citation IDs.
- The React chat now calls the grounded endpoint and renders source/page/sheet/cell citations.
- Offline prototype responses are explicitly labeled and never presented as verified evidence.

P1.3 bulk imports and conflict resolution:

- Added `POST /api/v1/intelligence/claims/bulk` with a 500-row maximum.
- Bulk submission uses the same source, unit, evidence, and role validation as single claim creation.
- Duplicate rows within one bulk submission are rejected transactionally.
- Existing pending or published claims in the same district, attribute, and year are marked with conflict ambiguity.
- The admin numeric-data workspace exposes a JSON bulk-import form and incoming/existing conflict summaries.

P0.3 prototype/published data separation:

- Added a pure merge boundary that keeps bundled district records separate from published observations.
- Backend publication refreshes only published attributes and no longer mutates the bundled data array.
- Browser-session district edits cannot overwrite fields marked as published.
- District profiles identify mixed and prototype-only data, and newly added merge tests cover English/Bangla matching and withdrawn observations.

P0.2 live migration validation completed:

- `alembic heads`: `0007_review_lifecycle` is the single head.
- The live Compose PostGIS database reports migration `0007_review_lifecycle`.
- PostGIS 3.5.2 on PostgreSQL 16 is installed and operational.
- `alembic check` reports no model drift.
- The migration chain is also covered in GitHub Actions using a fresh `postgis/postgis:16-3.5` database, with upgrade, downgrade-to-base, reupgrade, `alembic check`, backend tests, frontend tests, lint, build, and source validation.

Run from `bd-geointel 2/bd-geointel`:

- Current lifecycle validation: backend `pytest backend/tests -q` — 49 passed; frontend `npm test -- --run` — 19 files and 123 tests passed; `npm run build`, `npm run lint`, backend `compileall`, `git diff --check`, and `alembic heads` passed. Alembic reports `0007_review_lifecycle` as head.
- The attempted temporary SQLite `alembic upgrade head` cannot run from the repository's migration base: migration `0001_auth_location_groups` executes PostgreSQL-only `CREATE EXTENSION postgis`. The lifecycle migration was therefore not applied to a database in this run; verify it against the configured PostGIS deployment before release. A live AI provider was not configured or tested.
- `npm test`: 16 test files passed, 113 tests passed, including authenticated WebSocket setup and stale-revision filtering.
- `npm run build`: passed; existing large-chunk warning remains.
- `npm run lint`: passed.
- Backend `pytest backend/tests -q`: 40 passed, including WebSocket, geography, upload validation, four document parsers, Bangla content and OCR-path fixtures, Celery state transitions/redelivery, owner-only content/download, retries, storage rollback, and mocked R2.
- Backend `compileall`, `git diff --check`, and Docker Compose config validation passed.
- Compose API and worker both verified write/read access to the shared `/app/storage` volume as uid 100, and the storage preflight file was removed afterward. After rebuilding, API and worker started successfully, the API health check reported healthy, and Alembic remained at `0004_extracted_content`.
- Live Compose upload, batch listing, and authorized download passed against PostgreSQL and the persistent local storage volume; uploaded/downloaded SHA-256 digests matched, then the isolated test account, batch, and stored object were removed.
- Live Compose Celery extraction processed an uploaded Bangla CSV into persisted segments and updated its batch/job to `review`/`completed`; the isolated account, batch, and object were removed. The worker image's real Tesseract/Poppler path extracted English text from a generated scanned PDF using `ben+eng`.
- Alembic offline SQL generation and `alembic check`: passed; migrations through `0004_extracted_content` applied to the Compose database with no model drift.
- Docker Compose: API, worker, Postgres, Redis started; Postgres and Redis report healthy. API health, account registration/login, group creation, authorized location retrieval, opt-in, stop-sharing clearing, and group cleanup were exercised against PostgreSQL.
- Live WebSocket check against the Compose stack: authenticated initial snapshot and Redis-published sharing update received with revisions `1 -> 2`.
- PostGIS seed query: 8 divisions, 64 districts, 72 aliases, 64 SRID-4326 geometries, one unverified geometry source, and zero published observations.
- `PostGIS_Full_Version()`: returned PostGIS 3.5.2; Alembic reports revision `0004_extracted_content`.

## Live Location Phase 1

- `npm test`: 5 test files passed, 45 tests passed.
- Browser-injected geolocation: no watcher before explicit start; watcher starts once; accuracy and marker render; map indicator layer changes preserve the active watcher and marker; stop and permission denial clear the watcher.
- Browser layout check: 375x812 and 1440x900; no horizontal overflow.
- The browser tool cannot grant real OS geolocation permission, so this was an injected browser test double, not a physical GPS/device test. Run on HTTPS (or localhost) on a real device to verify actual permission prompts and sensor readings.
- The group UI uses backend accounts, authenticated WebSockets, Redis Pub/Sub, and 30-second HTTP reconciliation; no traffic layer is implemented. The optional ESRI imagery background is a map basemap, not a location-sharing feature.
- The profile, editor, comparison, and local chat components remain mounted in the restored dashboard. The full-screen District Map has a return-to-dashboard control.

Dependency audit was not completed. Production hardening still requires deployment secrets, TLS, rate limiting, and a review of the public registration policy.
