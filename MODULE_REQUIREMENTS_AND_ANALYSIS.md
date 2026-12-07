# BD GeoIntel — Verified System Audit & Module-by-Module Requirements Specification

> **Document Purpose:** Comprehensive, code-verified analysis of the entire **BD GeoIntel** platform (`bd-geointel 2/bd-geointel`), including validation against current functional behavior, and newly invented **Business Objectives**, **Functional Requirements**, **Implementation Designs**, **Data Specifications**, and **Feasibility Assessments** for every module.
>
> **Verification Date:** 2026-11-30  
> **Codebase Root:** `bd-geointel 2/bd-geointel`

---

## 1. Executive Verification & Validation Summary

Before defining new requirements, every earlier architectural claim was **verified and validated directly against the codebase and live automated test suites**:

| Check / Claim | Earlier Assumption | Verified Reality (Observed) | Status |
| :--- | :--- | :--- | :--- |
| **Frontend Test Suite** | "No testing — no test files found" | `npm test` (`vitest run`): **19 test files, 124 tests passed** | ✅ Verified Passing |
| **Backend Test Suite** | "Minimal pytest tests" | `pytest backend/tests -q`: **91 tests passed** (41.54s) | ✅ Verified Passing |
| **Frontend Linting** | Not checked | `npm run lint` (`eslint .`): **0 errors** | ✅ Verified Passing |
| **Production Build** | Not checked | `npm run build` (`vite build`): **Built in 8.03s** | ✅ Verified Passing |
| **Source Registry Check** | Not checked | `npm run validate:sources`: **5 entries valid** | ✅ Verified Passing |
| **ZillaKnowledgeMap** | "Empty file — biggest missing feature" | `src/components/ZillaKnowledgeMap.jsx` is an unused 0-byte file, **but** `App.jsx:26` lazy-loads `./features/district-map/DistrictMap` as `ZillaKnowledgeMap` (601 lines, full choropleth/compare/i18n/offline-cache feature). | ⚠️ Corrected |
| **Backend Stack** | "Flask + SQLite" | **FastAPI + SQLAlchemy 2 + PostgreSQL 16 / PostGIS 3.5 + Redis 7 + Celery + Alembic** (`0001`–`0007` migrations). | ⚠️ Corrected |
| **AdminDashboard Stat Card** | "User management not connected" | `AdminDashboard.jsx:66` hardcodes `'Not connected'` on the stat card, even though `AdminUserManagement.jsx` **is** wired to `/api/v1/auth/users`. | 🐛 Real UI Bug Confirmed |
| **District Dataset Coverage** | "64 districts everywhere" | `bangladeshDistrictBoundaries.json` & `data/zilla/core/zillas.json` have **64 districts** (`public/data/upazilas/` has 568 upazila features), while `src/data/districtsData.js` has **10 sample districts**. | ✅ Confirmed |
| **AI Capabilities** | "No AI anywhere" | `AiChatPanel.jsx` uses local regex/keyword matching (`intentMatcher.js`), **while** `backend/app/services/district_content.py` implements an OpenAI-compatible AI draft generator (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`). | ⚠️ Nuanced |

---

## 2. System Architecture Overview

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Frontend (React 18 + Vite + Tailwind)               │
│  PresentationPortal ─┬─ MapView (10-district explorer + live GPS)          │
│                      ├─ DistrictMap (64-district + 568-upazila boundaries) │
│                      ├─ features/district-map (Zilla Knowledge Choropleth) │
│                      ├─ GoogleMapView (Google Maps JS API basemaps)        │
│                      └─ AdminDashboard (Docs, Content, Claims, Users, Rpts)│
└──────────────────────────────────┬─────────────────────────────────────────┘
                                   │ REST + WebSocket (/api/v1/*)
┌──────────────────────────────────▼─────────────────────────────────────────┐
│                     Backend (FastAPI + Uvicorn + Pydantic)                 │
│  /auth  │  /location-groups (+WS)  │  /uploads  │  /intelligence  │ /health│
└────┬───────────────────┬─────────────────────────────┬─────────────────────┘
     │                   │                             │
┌────▼─────────┐  ┌──────▼──────────┐          ┌───────▼──────────────┐
│ PostgreSQL16 │  │ Redis 7         │          │ Celery Worker + Beat │
│ + PostGIS3.5 │  │ (Pub/Sub+Broker)│          │ (PDF/DOCX/XLSX/CSV + │
│ (SRID 4326)  │  │                 │          │  Tesseract OCR ben+en│
└──────────────┘  └─────────────────┘          └──────────────────────┘
```

---

## 3. Module-by-Module Analysis & New Requirements

---

### Module 1: Application Shell, Routing & Presentation Portal
**Files:** `src/App.jsx`, `src/main.jsx`, `src/components/PresentationPortal.jsx`, `src/components/Navbar.jsx`

#### Verified Current Behavior
- `App.jsx` manages global view state (`activeView`: `presentation`, `dashboard`, `district-map`, `zilla-map`, `google-map`, `admin`) via React state and partial URL query parameter inspection (`zillaMap`, `boundary`, `district`, `upazila`).
- `PrototypeLogin` provides email/password login, guest viewer access, and dev-only `ADMIN_TEST_MODE` bypass.
- `PresentationPortal` renders a light-themed workspace shell with overview KPIs, a Recharts population bar chart, quick-launch cards, and a 6-row district directory preview, whereas the map and admin views use a dark slate theme.

#### Business Objectives
- **BO-M1-01:** Unify user navigation and deep-linking so analysts and stakeholders can bookmark, share, and audit any view, district, or filter state.
- **BO-M1-02:** Establish a cohesive brand experience (consistent theming, role-aware navigation, and zero dead/orphan files) suitable for executive briefings and field operations.

#### Invented Functional Requirements
- **FR-M1-01 (Declarative URL Routing):** Replace conditional `activeView` rendering with `react-router-dom` routes (`/`, `/explorer`, `/boundaries`, `/zilla`, `/google-map`, `/admin/*`) supporting browser history, deep links, and role-guarded route wrappers.
- **FR-M1-02 (Unified Theme Engine):** Introduce a persistent Light/Dark/System theme context across `PresentationPortal`, `Navbar`, `MapView`, and `AdminDashboard` so switching views never causes jarring light-to-dark flashes.
- **FR-M1-03 (Real-Time Notification Center):** Replace the static notification bell in `PresentationPortal.jsx` with a live feed subscribed to backend review events (e.g., draft approved, claim rejected, extraction completed).
- **FR-M1-04 (Interactive Briefing Builder):** Extend `PresentationPortal` with a custom slide-deck builder allowing users to pin specific map states, district profiles, and charts into a reorderable, PDF-exportable briefing.
- **FR-M1-05 (Global Command Palette):** Add `Ctrl+K` / `Cmd+K` quick-search in `Navbar.jsx` to jump to any of the 64 districts, 568 upazilas, admin tools, or intelligence reports.

#### Implementation & Data
- **Implementation:** Introduce React Router v6 + Zustand (or React Context + Reducer) for session, theme, and notification state; remove unused `src/components/ZillaKnowledgeMap.jsx`; add React Error Boundaries around lazy-loaded map views.
- **Data:** Persist user preferences (`theme`, `language`, `defaultView`) in `localStorage` and optionally sync to a new `user_preferences` JSONB column on `users`.

#### Feasibility
- **Technical:** High — standard React ecosystem upgrades (`react-router-dom`, ErrorBoundary) with low regression risk.
- **Operational:** Low effort; immediately improves usability and eliminates theme inconsistency.

---

### Module 2: Dashboard District Explorer & Comparison
**Files:** `src/components/MapView.jsx`, `src/components/DistrictProfile.jsx`, `src/components/ComparisonModal.jsx`, `src/data/districtsData.js`, `src/lib/mapMetrics.js`, `src/lib/mapUtils.js`

#### Verified Current Behavior
- `MapView.jsx` renders Leaflet `CircleMarker` points for the 10 sample districts in `DISTRICTS_DATA`, color-coded across 4 layers (`standard`, `population`, `literacy`, `forest`).
- `App.jsx` fetches `/api/v1/intelligence/observations` on mount to overlay published backend observations onto matching districts.
- `DistrictProfile.jsx` displays 4 KPI cards, a hardcoded national average (`74.6%`) Recharts bar chart, rivers, tourist spots, and agriculture tags.
- `ComparisonModal.jsx` compares 2 districts side-by-side with a 4-metric bar chart and full keyboard focus trapping.

#### Business Objectives
- **BO-M2-01:** Transition from a 10-district prototype explorer to full 64-district national coverage backed by verified, time-stamped statistical observations.
- **BO-M2-02:** Enable multi-district benchmarking for policy planners, NGOs, and disaster-response coordinators.

#### Invented Functional Requirements
- **FR-M2-01 (64-District Parity):** Automatically hydrate `MapView` from the backend `/api/v1/intelligence/districts` + `/observations` endpoints for all 64 districts, falling back gracefully to bundled data only when offline.
- **FR-M2-02 (Multi-District & Temporal Comparison):** Upgrade `ComparisonModal.jsx` to compare up to **4 districts simultaneously** across selectable metrics and multiple census/observation years (e.g., 2011 vs. 2022), including a Radar chart and CSV/PNG export.
- **FR-M2-03 (Dynamic National Benchmarks):** Compute national/divisional averages dynamically from the active dataset instead of hardcoding `74.6%` in `DistrictProfile.jsx`.
- **FR-M2-04 (Marker Clustering & Spatial Overlays):** Add `leaflet.markercluster` for dense point-of-interest/event markers and optional polygon boundary outlines inside `MapView.jsx` so users don't have to switch views to see district borders.

#### Implementation & Data
- **Implementation:** Refactor `MapView.jsx` to consume unified district records (`id`, `code`, `coords`, `metricsByYear`); extract chart configs in `ComparisonModal.jsx` to support `RadarChart` and `LineChart` (Recharts).
- **Data:** Standardize metric schema `{ attribute_key, value, unit, period_year, source_id, confidence }` across all 64 districts; eliminate unverified free-text `source` strings.

#### Feasibility
- **Technical:** High — Recharts already supports Radar/Line charts, and the backend already stores all 64 districts.
- **Data:** Medium — requires completing data acquisition/verification (D1–D4 phases in `IMPLEMENTATION_STATUS.md`) for the remaining 54 districts.

---

### Module 3: Administrative Boundary Explorer (District & Upazila GIS)
**Files:** `src/components/DistrictMap.jsx` (1,408 lines), `src/components/AdminBoundaryLayer.jsx`, `src/lib/adminBoundaryMap.js`, `src/lib/districtMap.js`, `src/data/bangladeshDistrictBoundaries.json`, `public/data/upazilas/*`

#### Verified Current Behavior
- Renders 64 district polygons and lazy-loads 568 upazila polygons (gzipped per-district JSON shards) using a 3-layer (`fill`, `casing`, `outline`) Leaflet/Canvas architecture with keyboard accessibility (`Enter`/`Space`, ARIA labels).
- Supports division/district filtering, text search, label de-overlap, OSM/ESRI basemaps, and URL query persistence.
- `DistrictMap.jsx` is a 1,408-line monolith with 30+ local state variables and no statistical data overlay.

#### Business Objectives
- **BO-M3-01:** Deliver sub-district (Upazila) spatial drill-down with fast client performance and verifiable legal/survey provenance.
- **BO-M3-02:** Equip field analysts with standard GIS measurement, annotation, and printable map-export tools.

#### Invented Functional Requirements
- **FR-M3-01 (Upazila-Level Statistical Choropleth):** Allow choropleth shading and metric inspection at the Upazila level (568 units) when drilled down into a district.
- **FR-M3-02 (GIS Measurement & Spatial Query Tools):** Add interactive distance (km/miles) and polygon area ($\text{km}^2$) measurement tools, plus radius/bounding-box selection to list all districts/upazilas within a user-drawn zone.
- **FR-M3-03 (Map Print & Vector/Image Export):** Add high-resolution PNG/PDF map export (with legend, north arrow, scale bar, and source attribution) and GeoJSON export for filtered selections.
- **FR-M3-04 (Component Decomposition):** Split `src/components/DistrictMap.jsx` into focused sub-modules (`BoundaryFilterBar`, `BoundaryLabelLayer`, `UpazilaLoaderHook`, `BasemapSwitcher`) to reduce file size below 300 lines per component.

#### Implementation & Data
- **Implementation:** Use `@turf/turf` (area/distance/within) or lightweight geodesic helpers for measurements; use `html-to-image` / Leaflet `leaflet-image` for canvas/SVG snapshot export; move upazila loading into a custom `useUpazilaBoundaries` hook.
- **Data:** Resolve DRIP boundary license (`drip-bangladesh-district-boundaries` & `upazila`) or replace with verified BBS/Survey of Bangladesh geometries; add Bangla upazila names (`bn_name`) currently missing from `upaz.js`.

#### Feasibility
- **Technical:** High — Canvas rendering is already implemented for upazilas.
- **Legal/Licensing:** Critical dependency — DRIP boundaries are currently marked `UNVERIFIED` with no stated redistribution license in `src/data/sources.json`.

---

### Module 4: Zilla Knowledge & Choropleth Map
**Files:** `src/features/district-map/DistrictMap.jsx`, `data.js`, `DistrictPanel.jsx`, `CompareView.jsx`, `ControlPanel.jsx`, `BottomSheet.jsx`, `ConflictPopover.jsx`, `Legend.jsx`, `MetricSelector.jsx`, `SearchBox.jsx`, `SourceBadge.jsx`, `Timeline.jsx`, `strings.js`, `zillaMap.js`, `data/zilla/*`

#### Verified Current Behavior
- **Actually powers the `zilla-map` route** via lazy-load in `App.jsx`.
- Loads bundled `data/zilla/` JSONs (`zillas.json`, `aliases.json`, `sources.json`, `definitions.json`, `conflicts.json`, `zilla.web.geojson`) with Browser Cache API offline support and merges live backend data from `/api/v1/intelligence/map-data`.
- Includes quantile choropleth scaling, source conflict popovers (`ConflictPopover.jsx`), bilingual English/Bangla UI (`strings.js`), mobile `BottomSheet`, and `CompareView`.

#### Business Objectives
- **BO-M4-01:** Serve as the authoritative, citation-backed Geospatial Knowledge Graph & Intelligence Map for Bangladesh's 64 zillas.
- **BO-M4-02:** Surface data provenance, source conflicts, and temporal trends transparently so decision-makers know *why* a metric is trusted or disputed.

#### Invented Functional Requirements
- **FR-M4-01 (Interactive Knowledge Graph View):** Add a toggleable node-link Knowledge Graph mode (e.g., `vis-network` or `d3-force`) visualizing relationships between Zillas, Rivers, Infrastructure Projects, Events, and Verified Sources.
- **FR-M4-02 (Conflict Resolution Workflow):** Upgrade `ConflictPopover.jsx` so Reviewers/Super Admins can resolve conflicting source values directly from the map popover (posting a review decision to `/api/v1/intelligence/claims`).
- **FR-M4-03 (Animated Temporal Playback):** Enhance `Timeline.jsx` with play/pause animation across years, delta-change mode (showing % growth/decline between two years), and event pins plotted on the timeline.
- **FR-M4-04 (Custom Composite Index Builder):** Allow analysts to combine 2–4 normalized metrics with custom weights (e.g., `0.5 * Literacy + 0.5 * Electrification`) to render a live composite choropleth index.
- **FR-M4-05 (Merge with `DistrictMap`):** Consolidate `src/components/DistrictMap.jsx` and `src/features/district-map/DistrictMap.jsx` into a single unified map engine with toggleable "Boundaries Only" and "Intelligence Choropleth" modes, eliminating duplicate Leaflet map code.

#### Implementation & Data
- **Implementation:** Expose a `useZillaKnowledgeStore` hook; connect `ConflictPopover` to authenticated `intelligenceApi`; compute composite indices client-side via `createQuantileScale` in `mapUtils.js`.
- **Data:** Expand `data/zilla/attributes/values/*.json` and `events/*.json` from backend `map-data` snapshots; enforce JSON Schema validation (`data/zilla/schema/*.schema.json`) in CI.

#### Feasibility
- **Technical:** High — `features/district-map/` is already cleanly modularized and well-tested.
- **UX:** Consolidating the two district maps removes user confusion between "District Map" and "Zilla Data".

---

### Module 5: Google Maps Integration
**Files:** `src/components/GoogleMapView.jsx`, `src/lib/googleMapController.js`, `src/lib/googleMapsLoader.js`, `src/lib/googleMapsConfig.js`

#### Verified Current Behavior
- Loads Google Maps JS API dynamically when `VITE_GOOGLE_MAPS_API_KEY` is configured, offering 4 basemaps (`roadmap`, `satellite`, `terrain`, `hybrid`), reset-to-Bangladesh bounds, auth error recovery, and a live-location button.
- Currently displays no district boundaries, no markers, and no data overlays (Street View is disabled).

#### Business Objectives
- **BO-M5-01:** Provide high-resolution satellite/terrain inspection and Places/Geocoding context for field verification when an authorized Google Maps Platform key is provisioned.

#### Invented Functional Requirements
- **FR-M5-01 (GeoJSON Boundary & Marker Parity):** Render the 64 district boundaries via Google Maps `Data` layer (`map.data.addGeoJson`) and plot live location-sharing members and district centroids.
- **FR-M5-02 (Places & Address Geocoding Search):** Integrate Google Places Autocomplete for landmark/infrastructure lookup (hospitals, bridges, cyclone shelters) within a selected district.
- **FR-M5-03 (API Quota & Graceful Fallback):** Add a key-health check and automatic fallback banner redirecting users to OSM/ESRI Leaflet views if the API key is missing, expired, or over quota.

#### Implementation & Data
- **Implementation:** Extend `createGoogleMapController` in `googleMapController.js` with `loadGeoJsonBoundaries`, `syncLocationMarkers`, and `attachPlacesSearch`.
- **Data:** No new database tables; requires billing-enabled `VITE_GOOGLE_MAPS_API_KEY` with HTTP referrer restrictions.

#### Feasibility
- **Cost/Operational:** Medium — Google Maps Platform incurs per-load/API usage costs; should remain an optional enterprise layer behind feature flags.

---

### Module 6: Geo-Copilot / AI Intelligence Chat
**Files:** `src/components/AiChatPanel.jsx`, `src/lib/intentMatcher.js`, `backend/app/services/district_content.py`

#### Verified Current Behavior
- `AiChatPanel.jsx` is a local prototype using regex/keyword matching (`intentMatcher.js`) over the 10 bundled `DISTRICTS_DATA` records with a simulated 700ms delay. It highlights districts on `MapView` and opens `DistrictProfile`.
- Meanwhile, the backend (`district_content.py`) already has an OpenAI-compatible LLM integration (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`) for admin content drafting.

#### Business Objectives
- **BO-M6-01:** Transform the prototype chatbot into a grounded, citation-enforced **Retrieval-Augmented Generation (RAG) Geospatial Assistant** covering all 64 districts, uploaded documents, and published intelligence.

#### Invented Functional Requirements
- **FR-M6-01 (Backend RAG Query Endpoint):** Add `POST /api/v1/intelligence/chat` that retrieves relevant `PublishedObservation`, `DistrictContentDraft` (published), and `ExtractedContent` chunks from PostgreSQL, sends them to the configured LLM, and streams grounded answers via SSE.
- **FR-M6-02 (Strict Citation & Zero-Hallucination Guardrails):** Every numeric claim in an AI chat response must include a clickable citation badge linking to the source URL, document page, or spreadsheet cell; if no verified data exists, the assistant must state `"No verified record found"`.
- **FR-M6-03 (Bilingual Natural Language Queries):** Support English and Bangla (`bn`) questions and responses seamlessly.
- **FR-M6-04 (Map & Chart Action Execution):** Allow the assistant to return structured UI directives (`highlight_districts`, `open_compare`, `switch_metric`) to drive the map directly from natural language.
- **FR-M6-05 (Offline Intent-Matcher Fallback):** Retain `intentMatcher.js` as a zero-latency offline/unauthenticated fallback when the backend AI provider is unavailable.

#### Implementation & Data
- **Implementation:** Add `pgvector` extension to PostGIS/PostgreSQL for semantic search over `extracted_contents` and `source_evidences`; stream responses with `StreamingResponse` (`text/event-stream`).
- **Data:** New `chat_sessions` and `chat_messages` tables (optional persistence) + `embedding vector(1536)` column on `extracted_contents`.

#### Feasibility
- **Technical:** High — backend already uses `httpx` + `AI_BASE_URL`/`AI_API_KEY` in `district_content.py`.
- **Cost:** Depends on LLM API token usage; mitigable via rate limiting and caching common district queries in Redis.

---

### Module 7: Live Geolocation & Group Location Sharing
**Files:** `src/hooks/useGeolocationTracking.js`, `src/lib/geolocationTracker.js`, `src/components/LocationControls.jsx`, `src/components/LocationSharingPanel.jsx`, `src/lib/locationGroupsApi.js`, `src/lib/latestOnlyQueue.js`, `backend/app/api/v1/location_groups.py`, `backend/app/core/location_events.py`, `backend/app/models/location.py`

#### Verified Current Behavior
- Opt-in browser GPS tracking (`watchPosition`), accuracy circle, stale/live/error status, and recenter control.
- Authenticated location-sharing groups with 5-member cap, 2-hour group expiry, 30-minute revocable/hashed invite codes, `latestOnlyQueue` publishing, **WebSockets backed by Redis Pub/Sub**, monotonic group revisions, and 30-second HTTP reconciliation.
- `App.jsx:117-138` automatically stops sharing when the user leaves the `dashboard` view.

#### Business Objectives
- **BO-M7-01:** Support coordinated field-survey teams and emergency-response units with reliable, privacy-preserving real-time location tracking across all map views.

#### Invented Functional Requirements
- **FR-M7-01 (Cross-View Persistent Sharing):** Allow location sharing to remain active when switching between `MapView`, `DistrictMap`, and `ZillaKnowledgeMap` (replacing the auto-stop on leaving `dashboard` with an explicit persistent status pill).
- **FR-M7-02 (Geofencing & District Boundary Alerts):** Use PostGIS `ST_Contains` on the backend to detect when a field member enters/exits a district or custom polygon geofence and broadcast alerts over the group WebSocket.
- **FR-M7-03 (Offline GPS Buffering & Breadcrumb Replay):** Buffer GPS fixes in `IndexedDB` when field devices lose cellular connectivity, sync on reconnect, and allow authorized group leads to replay a member's 2-hour breadcrumb trail.
- **FR-M7-04 (Emergency SOS Broadcast):** Add a one-tap SOS trigger in `LocationControls.jsx` that pins a high-priority alert marker with coordinates, accuracy, and timestamp to all group members.
- **FR-M7-05 (Configurable Group Limits & Battery Modes):** Allow admins to configure group TTL (1h–24h) and member caps (up to 25) and offer "High Accuracy" vs. "Battery Saver" (30s interval) tracking presets.

#### Implementation & Data
- **Implementation:** Add `location_breadcrumbs` table (auto-purged on group expiry via Celery Beat); integrate PostGIS `ST_Contains(districts.geometry, ST_SetSRID(ST_MakePoint(lng, lat), 4326))` in `location_groups.py`.
- **Data:** Strict privacy retention — purge all GPS coordinates and breadcrumbs automatically when `expires_at` passes.

#### Feasibility
- **Technical:** High — PostGIS 3.5.2 and Redis Pub/Sub + Celery Beat are already running in `docker-compose.yml`.
- **Operational:** Requires HTTPS in production for browser `navigator.geolocation`.

---

### Module 8: Authentication, RBAC & User Management
**Files:** `src/components/AdminUserManagement.jsx`, `src/lib/authAdminApi.js`, `backend/app/api/v1/auth.py`, `backend/app/api/dependencies.py`, `backend/app/core/security.py`, `backend/app/models/user.py`

#### Verified Current Behavior
- Full JWT (`HS256`, 30-min access token) auth with bcrypt/passlib password hashing, `/register`, `/token`, `/me`, `/test-admin` (dev-only), and 4 RBAC roles (`Super Admin`, `Data Manager`, `Reviewer`, `Viewer`).
- `AdminUserManagement.jsx` allows Super Admins to view users and toggle roles (enforcing at least one Super Admin remains).
- `AdminDashboard.jsx:66` erroneously displays `'Not connected'` on the User Management stat card.

#### Business Objectives
- **BO-M8-01:** Harden identity and access management for multi-agency production deployment with full accountability and session hygiene.

#### Invented Functional Requirements
- **FR-M8-01 (Fix Stat Card & Live Counts):** Update `AdminDashboard.jsx` to display live user, document, and pending-review counts from backend summary endpoints.
- **FR-M8-02 (Refresh Tokens & Token Revocation):** Implement short-lived access tokens (15 min) paired with HttpOnly refresh tokens stored/revoked in Redis to support forced sign-out and session invalidation.
- **FR-M8-03 (Account Lifecycle & Invite-Only Registration):** Add `is_active` suspension/deactivation, password reset flow, and an admin toggle to switch public `/register` between "Open (Viewer)" and "Invite-Only".
- **FR-M8-04 (Rate Limiting & Brute-Force Protection):** Add Redis-backed rate limiting on `/auth/token` and `/auth/register` (e.g., 10 attempts / 15 min per IP/email).
- **FR-M8-05 (Role Change Confirmation & Audit View):** Add confirmation dialogs before modifying Super Admin roles and display role-assignment audit history in `AdminUserManagement.jsx`.

#### Implementation & Data
- **Implementation:** Add `slowapi` or custom Redis rate-limiter middleware; add `is_active` and `last_login_at` columns to `users`; add `refresh_tokens` table/Redis keyset.
- **Data:** Alembic migration `0008_auth_hardening` adding `users.is_active` (default `true`) and `users.last_login_at`.

#### Feasibility
- **Technical:** High — Redis is already available for rate limiting and token blacklisting.

---

### Module 9: Document Upload, Storage & OCR Extraction Pipeline
**Files:** `src/components/AdminDocumentWorkspace.jsx`, `src/lib/uploadApi.js`, `backend/app/api/v1/uploads.py`, `backend/app/tasks.py`, `backend/app/worker.py`, `backend/app/services/storage.py`, `backend/app/services/upload_validation.py`, `backend/app/services/parsers/*`

#### Verified Current Behavior
- Supports uploading 1–10 files per batch (25 MiB default limit) for `.pdf`, `.docx`, `.xlsx`, `.csv` with MIME/magic-byte/archive validation, SHA-256 deduplication, staged writes with rollback cleanup, and local or S3-compatible R2 storage adapters.
- Celery worker + beat processes extraction jobs (up to 3 attempts, reclaims stale deliveries), preserving page/block/table/sheet/row/cell coordinates and supporting opt-in Tesseract OCR (`ben+eng`) via Poppler.

#### Business Objectives
- **BO-M9-01:** Automate high-accuracy ingestion of bilingual (Bangla + English) government gazettes, BBS census PDFs, and statistical spreadsheets into structured, citable evidence.

#### Invented Functional Requirements
- **FR-M9-01 (Real-Time Upload Progress & WebSocket Job Status):** Replace fixed 3-second polling in `AdminDocumentWorkspace.jsx` with `XMLHttpRequest`/Fetch upload progress bars and WebSocket/SSE job-completion notifications.
- **FR-M9-02 (Search, Pagination & Filtering for Batches):** Add server-side pagination, filename/hash search, and status filtering (`queued`, `processing`, `completed`, `failed`) to `GET /api/v1/uploads/batches`.
- **FR-M9-03 (Structured Table Extraction & Preview):** Enhance `pdf_parser.py` to detect and preserve tabular structures (rows/columns) from BBS statistical PDFs and render an interactive table preview in `AdminDocumentWorkspace.jsx`.
- **FR-M9-04 (Bangla OCR Quality Benchmark & Verification):** Add an automated Bangla OCR confidence score per extracted page and flag low-confidence (`< 70%`) scanned pages for manual reviewer verification.
- **FR-M9-05 (Live R2 Storage Verification & Virus Scanning):** Add optional ClamAV pre-storage scanning hook and automated health check for Cloudflare R2 credentials when `STORAGE_BACKEND=r2`.

#### Implementation & Data
- **Implementation:** Add `confidence_score` and `table_json` fields to `ExtractedContent`; use `pdfplumber` or `pypdf` table heuristics for structured table extraction; paginate `/uploads/batches` with `limit`/`offset`.
- **Data:** `extracted_contents` gains optional `confidence_score (Float)` and `structured_data (JSONB)`.

#### Feasibility
- **Technical:** High — Celery, Poppler, and Tesseract (`ben+eng`) are already containerized in `backend/Dockerfile`.
- **Operational:** Live R2 testing requires provisioning Cloudflare R2 bucket credentials.

---

### Module 10: Source Ingestion, AI Content Lifecycle & Numeric Claims Governance
**Files:** `src/components/AdminDashboard.jsx`, `src/components/AdminModal.jsx`, `src/components/DistrictContentWorkspace.jsx`, `src/components/AdminWorkflowReports.jsx`, `src/lib/intelligenceApi.js`, `backend/app/api/v1/intelligence.py`, `backend/app/services/district_content.py`

#### Verified Current Behavior
- Full governance pipeline: URL ingestion (with SSRF protection blocking private/local IPs) or uploaded-file source indexing → AI-drafted district content (`overview`, `statistics_narrative`, `event`, EN/BN) with mandatory evidence citations → independent review (`approve`, `request_changes`, `reject`) → revision & versioning (`supersedes_content_id`) → withdrawal.
- Numeric claims lifecycle (`AdminModal.jsx`): Data Manager submits claim with source URL, quotation, and page/cell → Reviewer approves/rejects (self-review blocked) → published to `PublishedObservation` → withdrawable with reason.
- `AdminWorkflowReports.jsx` provides 6 filterable summary tables, coverage metrics, audit logs, and CSV export.

#### Business Objectives
- **BO-M10-01:** Guarantee 100% editorial accountability, zero self-approval, and full auditability from raw source to public map publication.

#### Invented Functional Requirements
- **FR-M10-01 (Side-by-Side Diff & Inline Draft Editor):** Add a rich markdown/text diff viewer in `DistrictContentWorkspace.jsx` comparing `previous_version_id` vs. revised drafts, plus inline editing for Data Managers before resubmission.
- **FR-M10-02 (Bulk Claim Import from Extracted XLSX/CSV):** Allow Data Managers to map columns from an extracted `UploadedFile` directly into batch `CandidateClaim` submissions (e.g., importing 64 district literacy rows in one action) instead of one-by-one modal entry.
- **FR-M10-03 (Pagination & Interactive Charts in Workflow Reports):** Upgrade `AdminWorkflowReports.jsx` with paginated tables (removing the 100-row cap) and Recharts trend visualizations (submissions vs. approvals over time, district coverage heatmap).
- **FR-M10-04 (Automated Source Freshness & Link-Rot Monitor):** Schedule a weekly Celery Beat task to check `sources.url` HTTP status codes and flag broken/stale sources in `AdminWorkflowReports`.

#### Implementation & Data
- **Implementation:** Add `POST /api/v1/intelligence/claims/bulk` endpoint; add `source_health_status` and `last_checked_at` to `sources`; add `diff` utility on frontend for draft revisions.
- **Data:** `sources` table gains `last_checked_at` and `http_status`.

#### Feasibility
- **Technical:** High — leverages existing Celery Beat scheduler and `intelligence.py` patterns.

---

### Module 11: Data Governance, Schemas & PostGIS Persistence
**Files:** `src/data/sources.json`, `scripts/validate-source-registry.mjs`, `data/zilla/schema/*.schema.json`, `backend/app/models/intelligence.py`, `backend/app/seed_geography.py`, `backend/alembic/versions/*`

#### Verified Current Behavior
- `sources.json` tracks 5 data sources with explicit `status` (`VERIFIED_FREE_NO_KEY` for OSM; `UNVERIFIED` for inline sample, DRIP boundaries, DRIP upazilas, ESRI tiles), validated via `npm run validate:sources`.
- `data/zilla/schema/` defines 5 JSON Schemas (`zilla`, `attribute-definition`, `source`, `event`, `value`).
- PostGIS 3.5.2 stores 8 divisions, 64 districts, 72 canonical aliases, and SRID-4326 `MULTIPOLYGON` geometries.

#### Business Objectives
- **BO-M11-01:** Complete the D1–D6 data acquisition roadmap so every statistic and boundary shown to users carries verified license and provenance metadata.

#### Invented Functional Requirements
- **FR-M11-01 (D1–D4 Official Source Acquisition Pipeline):** Build automated, license-compliant connectors for verified public datasets (e.g., BBS Census 2022 tables, World Bank Open Data API, HDX Bangladesh administrative boundaries).
- **FR-M11-02 (Unified Schema Validation in CI):** Enforce validation of all `data/zilla/**/*.json` files against `data/zilla/schema/*.schema.json` using `ajv` in `package.json` scripts and GitHub Actions.
- **FR-M11-03 (Upazila PostGIS Table & Seed):** Add an `upazilas` PostGIS table (`district_id` FK, `code`, `name`, `bn_name`, `geometry` SRID 4326) seeded from validated boundary data to enable server-side spatial queries at sub-district granularity.

#### Implementation & Data
- **Implementation:** Add `ajv-cli` devDependency for JSON Schema checks; create Alembic migration `0008_upazila_postgis` and extend `seed_geography.py`.
- **Data:** `upazilas` table with GIST spatial index and `geometry_status` provenance column.

#### Feasibility
- **Technical:** High.
- **Legal/Data:** Requires completing D1/D2 source verification before enabling automated ingestion.

---

### Module 12: Infrastructure, DevOps & Quality Assurance
**Files:** `docker-compose.yml`, `backend/Dockerfile`, `package.json`, `vitest`, `pytest`, `eslint.config.js`

#### Verified Current Behavior
- `docker-compose.yml` orchestrates `postgres` (`postgis/postgis:16-3.5`), `redis` (`7-alpine`), `api` (FastAPI), and `worker` (Celery + Beat) with health checks on postgres, redis, and api.
- Frontend is currently run separately via Vite (`npm run dev` / `npm run build`); no `frontend` or `nginx` service is in `docker-compose.yml`.
- Automated tests pass: **124 frontend Vitest tests** and **91 backend Pytest tests**, plus ESLint and Vite build.

#### Business Objectives
- **BO-M12-01:** Achieve single-command production-ready deployment, automated CI/CD quality gates, and observable runtime reliability.

#### Invented Functional Requirements
- **FR-M12-01 (Production Frontend & Reverse Proxy Container):** Add a multi-stage `frontend` (Nginx) service to `docker-compose.yml` (or `docker-compose.prod.yml`) serving the built Vite static bundle and proxying `/api/v1/*` and WebSockets with TLS termination support.
- **FR-M12-02 (CI/CD Pipeline):** Add `.github/workflows/ci.yml` running `npm test`, `npm run lint`, `npm run build`, `npm run validate:sources`, and `pytest backend/tests` (with a PostGIS service container for live `alembic upgrade head` verification).
- **FR-M12-03 (Structured Logging & Metrics):** Add JSON structured logging (`structlog`), request-ID correlation across FastAPI & Celery, and a `/api/v1/health/ready` readiness probe checking Postgres, Redis, and Storage connectivity.
- **FR-M12-04 (End-to-End Browser Suite):** Add Playwright E2E tests covering login, district search, Zilla choropleth switching, admin upload, and simulated GPS sharing.

#### Implementation & Data
- **Implementation:** Create `frontend/Dockerfile` + `nginx.conf`; add GitHub Actions workflow; configure `alembic upgrade head` against PostGIS in CI (solving the SQLite `CREATE EXTENSION postgis` limitation noted in `IMPLEMENTATION_STATUS.md`).
- **Data:** No schema changes; operational logs and Prometheus/OpenTelemetry metrics only.

#### Feasibility
- **Technical:** High — all underlying services already have working health checks and clean test suites.

---

## 4. Prioritized Implementation Roadmap

| Phase | Target Modules | Key Deliverables | Priority |
| :--- | :--- | :--- | :--- |
| **Phase 1: Cleanup & Quick Fixes** | M1, M8 | Fix `AdminDashboard.jsx` stat card (`Not connected` bug); delete empty `src/components/ZillaKnowledgeMap.jsx`; add CI workflow (`vitest`, `pytest`, `eslint`, `alembic` on PostGIS). | **P0 (Immediate)** |
| **Phase 2: Map Consolidation & Routing** | M1, M3, M4 | Add `react-router-dom` + unified theme; decompose `components/DistrictMap.jsx` and unify with `features/district-map`; add 64-district parity to `MapView.jsx`. | **P1 (High)** |
| **Phase 3: AI RAG & Bulk Ingestion** | M6, M9, M10 | Wire `AiChatPanel.jsx` to backend RAG (`/api/v1/intelligence/chat`) with `pgvector` + citations; add bulk XLSX/CSV claim import and WebSocket job progress. | **P1 (High)** |
| **Phase 4: Field Ops & Data D1–D4** | M7, M11 | PostGIS geofencing, offline GPS breadcrumbs, SOS alerts; verified D1–D4 data acquisition pipelines & Upazila PostGIS seeding. | **P2 (Medium)** |
| **Phase 5: Production Hardening** | M5, M12 | Refresh tokens + Redis rate limiting, Nginx TLS reverse proxy in Compose, R2 live verification, Playwright E2E suite. | **P2 (Medium)** |
