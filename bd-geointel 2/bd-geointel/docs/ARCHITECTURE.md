# Architecture

## Current System

The React 18/Vite dashboard still renders its district profiles and indicators from local sample data. A separate FastAPI development backend now provides account-backed location sharing and a PostgreSQL/PostGIS intelligence schema. The dashboard's sample indicators have not yet been migrated to or replaced by published backend observations.

```mermaid
flowchart LR
  User --> App[Dashboard and view selector]
  App --> AnalyticsMap[Existing district-center map]
  App --> Profile[District profile]
  App --> Compare[Comparison view]
  App --> Chat[Local keyword matcher]
  App --> Editor[Session-only data editor]
  App --> BoundaryMap[Separate District Map view]
  App --> Sharing[Location-sharing panel]
  Sharing --> API[FastAPI /api/v1]
  API --> Postgres[PostgreSQL and PostGIS]
  API --> Redis[Redis Pub/Sub]
  Worker[Celery worker and Beat] --> Postgres
  Worker --> Redis
  App --> ZillaMap[File-based Zilla intelligence map]
  ZillaMap --> ZillaFiles[data/zilla JSON and GeoJSON]
  BoundaryMap --> Filters[Division, district, and text filters]
  BoundaryMap --> Geometry[src/data/bangladeshDistrictBoundaries.json]
  BoundaryMap --> Tiles[Open Street or ESRI raster tiles]
```

## Data and Interaction Flow

- The main dashboard retains its profile, comparison, local chat, and editor features using the sample records from `src/data/districtsData.js`.
- The dashboard data is a JavaScript ES module bundled into the browser, not a SQL or NoSQL database. The main sample contains ten district records; runtime edits exist in React memory only and are not saved across reloads.
- Each district record contains identity and location fields (`id`, `name`, Bengali name, division, aliases, coordinates), core demographics (`population`, `densityKm2`, `literacyRate`, `areaKm2`, `upazilasCount`), topic lists (rivers, attractions, agriculture, and notable features), narrative fields, and a `stats` array of `{ name, value, nationalAvg }` indicator records.
- Add further numeric indicators as entries in the district's `stats` array. Indicator queries recognize added stat labels; optional `unit`, `year`, and `source` properties preserve units and provenance. Add new categorical or narrative attributes as clearly named record fields, then wire them into the profile, search, or intent matcher as appropriate. Record and verify a source for each added fact; the existing `source` strings are dataset labels, not independently verified citations.
- The local chat can query existing forest-cover, urbanization, agriculture-GDP, and literacy indicators, rank districts for highest/lowest requests, and include requested indicators in comparisons. Results remain limited to the ten records present in the sample.
- The full-screen District Map imports all 64 district polygon and multipolygon features from `src/data/bangladeshDistrictBoundaries.json`.
- Compose seeds the same 8-division/64-district reference catalog into PostGIS, including polygon geometries and English canonical aliases. The geometry and coordinates are marked unverified; no district statistics are seeded or published.
- Backend models now cover dynamic attributes, units, upload batches/files, extraction jobs/content, sources, candidate claims/evidence, observations/evidence, roles, review actions, and audit logs. Private upload, storage, owner-authorized download, and document extraction workflows are implemented; AI extraction, review, and publication workflows are not.
- Location sharing uses account-authenticated API routes and revisioned WebSocket updates; session tokens are stored in browser session storage.
- The Phase 3 upload API stores files through interchangeable local filesystem and S3-compatible R2 adapters. Compose provides a private persistent volume shared by the API and worker at `/app/storage`; local storage is the default, and private R2 configuration is optional.
- Admins can explicitly queue per-PDF iLoveAPI standard OCR jobs; paid AI Summarize jobs are disabled unless an operator enables them. Provider status, credit estimates, page evidence/Markdown output, and cleanup warnings are persisted and owner-authorized. The provider result is a draft and is not automatically published to the file-based zilla map.
- Uploaders can only list, inspect, download, or requeue jobs for their own batches. Storage keys stay server-side; downloads are streamed through an authenticated endpoint with `no-store` and `nosniff` headers. Extracted segments are also owner-scoped.
- Celery processes PDF, DOCX, XLSX, and CSV jobs asynchronously, persists page/paragraph/table/sheet/row/cell positions, and exposes job status and errors through batch details. OCR is opt-in (`GEOINTEL_OCR_ENABLED=false` by default); the Compose image includes Tesseract Bengali/English data and Poppler for scanned PDFs.
- Extraction attempts are capped at three total runs. Parser failures remain visible and retryable; uploads are not processed inside HTTP requests.
- Division, district, and name filters run against those features in browser memory.
- District selection fits the map to the selected polygon; the map can reset to the Bangladesh extent.
- Basemaps are Open Street, ESRI imagery, ESRI topographic, or no raster layer. Tile attribution is supplied to Leaflet.
- District geometry source status and limitations are recorded in `src/data/sources.json`.

## Main Modules

| Path | Responsibility |
|---|---|
| `src/App.jsx` | Dashboard state, view switching, and component composition. |
| `src/components/MapView.jsx` | Existing district-center dashboard map with local sample metrics and location controls. |
| `src/components/DistrictMap.jsx` | District polygon rendering, filters, basemap selection, labels, and map navigation. |
| `src/features/district-map/` | Separate interactive zilla choropleth, alias search, URL state, verified fact detail panels, comparisons, and mobile sheet. |
| `data/zilla/` | Versioned zilla records, aliases, attributes, events, sources, schemas, and boundary GeoJSON used by the file-based client adapter. |
| `src/lib/districtMap.js` | Boundary filtering, district display names, division colors, and basemap definitions. |
| `src/lib/mapUtils.js` | Bangladesh extent and shared map helpers. |
| `src/data/districtsData.js` | Ten existing district records for dashboard profiles, comparisons, and chat. |
| `src/data/bangladeshDistrictBoundaries.json` | 64 district boundary features published by the referenced DRIP MapViewer. |
| `src/data/sources.json` | Source status, attribution, limitations, and verification evidence. |
| `scripts/validate-source-registry.mjs` | Registry structure and verification-claim validation. |
| `backend/app/models/intelligence.py` | PostGIS geography, source, ingestion, claim, observation, role, review, and audit models. |
| `backend/app/seed_geography.py` | Idempotent import of the existing district FeatureCollection with unverified provenance. |
| `backend/alembic/versions/` | Versioned schema migrations for the API and intelligence catalog. |

## Confirmed Constraints

- The district boundary source does not state a license, publication date, or update schedule; geometry is not independently surveyed or verified by this application.
- Raster basemaps are external services. OSM attribution is rendered by Leaflet; its public raster service is best-effort, has no SLA, and prohibits bulk/offline prefetching.
- District labels use the source-provided center coordinates. The separate District Map does not include upazila, roads, markets, railway, rivers, or disaster-risk overlays.
- The Compose API, PostGIS database, Redis, and Celery worker are local-development services; production deployment and backup configuration are not implemented.