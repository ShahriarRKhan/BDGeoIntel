# BD GeoIntel: Copilot Workload Pack

How to use:
1. Copy **Part A** into `.github/copilot-instructions.md` (Copilot reads it on every request).
2. Run the **Part B** prompts one at a time, in Copilot Chat (Agent mode). Commit after each one.
3. After every task run `npm run build` and `npm run lint`. Do not move on while either fails.

---

## PART A: `.github/copilot-instructions.md`

```markdown
# Project context
BD GeoIntel is a GIS + AI district intelligence platform for Bangladesh
(8 divisions, 64 districts). Today it is a front-end-only prototype:
React 18, Vite, Tailwind 3, react-leaflet 4, Recharts, lucide-react.
All data lives in src/data/districtsData.js (10 districts, hand-written).
The "AI" in src/components/AiChatPanel.jsx is a keyword if/else simulation.
Requirement IDs (FR-xx, AIR-xx) come from the SE-331 SRS. Keep them in comments.

# Non-negotiable rules
1. Never invent statistics. Every numeric field needs { value, year, source, url }.
   If a value is unknown, set it to null and show "Data unavailable". Never guess.
2. No API keys in client code. LLM and embedding calls go through a server only.
3. Never claim a feature exists in the UI (RAG, auth, verified source, 64 districts)
   unless it is really implemented. UI text must match reality.
4. Follow the Rules of Hooks. No hooks after an early return.
5. One task per change. Small diffs. Do not refactor unrelated files.
6. Keep the dark slate/emerald/indigo design language and existing Tailwind tokens.
7. Accessibility: keyboard reachable, aria-labels on icon buttons, no hover-only menus.
8. Naming: use "Chattogram" everywhere in display text; keep a `aliases` array
   (["Chittagong", "Chittagong"]) for search. Division id: "chattogram".
9. Bangladesh specifics: 8 divisions (Barishal, Chattogram, Dhaka, Khulna,
   Mymensingh, Rajshahi, Rangpur, Sylhet), BBS Census 2022 is the demographic
   baseline, coordinates are [lat, lng], CRS is EPSG:4326.
10. After each change: run build and lint, list files changed, list what was NOT done.

# Definition of done
Builds clean, lint clean, no console errors, feature works at 375px and 1440px,
tests added for logic, data changes carry a source. Opened, operational and maintained efficiently in the current device widows 11.Must make sure Databases, tools,API's, and other technologies are free and highly efficient and robust.
```

---

## PART B: Task prompts (run in order)

### Phase 0: Hygiene (30 min)

**P0.1 Repo cleanup**
```text
Task: project hygiene for bd-geointel.
1. Add .gitignore (node_modules, dist, .env*, .DS_Store, __MACOSX).
2. Add README.md: purpose, stack, setup (npm i, npm run dev), scripts, folder map.
3. Remove unused deps (clsx, tailwind-merge, @types/leaflet) only if no file imports them.
4. In MapView.jsx remove unused imports (L, MapPin, TrendingUp).
5. Import 'leaflet/dist/leaflet.css' in main.jsx and delete the unpkg <link> from index.html.
6. Add ESLint (flat config) with eslint-plugin-react-hooks and react-refresh.
Acceptance: npm run build and npm run lint pass. Show me the lint output.
```

### Phase 1: Fix confirmed bugs

**P1.1 Chat intent matching bugs**
```text
File: src/components/AiChatPanel.jsx
Bugs to fix:
(a) qLower.includes('river') matches "riverside" and every profile prompt, so
    it always returns the Sylhet answer.
(b) "Show tourism spots in Rajshahi and Bogura" returns the mango answer.
(c) 'sea' matches words like "research".
Do: extract the matcher into src/lib/intentMatcher.js as a pure function
  matchIntent(query, districts) -> { intent, districtIds, text, sources }.
Detect district entities first (name, bnName, aliases, id) using word-boundary
matching; then detect intent (rivers, tourism, agriculture, compare, demographics).
Answer from the district data, not hardcoded strings.
Add Vitest tests covering the 6 SAMPLE_AI_QUERIES plus the profile button prompt.
Acceptance: each test returns the right districts and intent. No behavior change in the UI.
```

**P1.2 Chat lifecycle bug**
```text
File: src/App.jsx and AiChatPanel.jsx
Bug: aiPromptToTrigger is never cleared and AiChatPanel unmounts on tab switch, so
history is lost and the old prompt re-sends on every return to the AI tab.
Fix: lift `messages` state into App (or a useChat hook/context); keep both panels mounted
and hide with CSS, or persist messages; add onPromptConsumed callback that clears
aiPromptToTrigger; use a request id so the same prompt can fire twice.
Acceptance: switch tabs 5 times, history persists, no duplicate sends.
```

**P1.3 Hooks violations and modals**
```text
Files: ComparisonModal.jsx, AdminModal.jsx
Move `if (!isOpen) return null` below all hooks, or conditionally render the modal
in App.jsx. Reset form state with useEffect when selectedDistrictId or isOpen changes.
AdminModal formData must initialize from the SELECTED district, not districts[0].
Also: prevent choosing the same district in both comparison selectors; add Esc-to-close
and focus trap with role="dialog" aria-modal="true".
```

**P1.4 Search**
```text
File: App.jsx filteredDistricts and districtsData.js
Make "Chittagong", "Chattogram", "চট্টগ্রাম" and "Cox" all work. Add `aliases` to each
district; also search division, majorRivers, agriculture. Normalize with
toLowerCase + NFC; debounce 150 ms. Show "No districts match" in the map badge.
If the selected district is filtered out, keep it selected but show a notice.
```

**P1.5 Mobile and touch**
```text
Navbar.jsx: layer menu is hover-only and search is hidden under md.
Replace the hover menu with a click-toggle popover (Escape and outside-click close).
Add a mobile search row. Make the sidebar a bottom sheet under md, not w-full over the map.
Remove or define the undefined classes `animate-fade-in` and `no-scrollbar`.
```

**P1.6 Map correctness**
You are a senior GIS web developer working on a React + Vite GIS application for Bangladesh (districts/divisions choropleth, highlighted districts, forest-cover layer). Stack: React, Leaflet/react-leaflet (open to MapLibre GL if justified), GeoJSON data.

GOAL
Fix MapView.jsx AND find free, robust, efficient tools/data sources that improve the app. Prefer open-source, no-API-key, no-credit-card, production-safe options.

PART 1: REQUIRED CODE CHANGES (MapView.jsx)
1. Tile layer
   - Replace the Stadia tile URL with a provider that works in production without a key.
   - Read the URL from import.meta.env.VITE_TILE_URL, with a safe default and a matching VITE_TILE_ATTRIBUTION.
   - Fix the attribution to match the chosen provider's license requirements.
   - Candidates to evaluate: OpenStreetMap standard, CARTO Dark/Positron, OpenFreeMap (MapLibre vector), Protomaps PMTiles (self-hosted).
2. MapController
   - Fly to highlighted districts even when a district is already selected.
   - When several districts are highlighted, use fitBounds with padding and a maxZoom.
   - Add a "Reset view" button that returns to the full Bangladesh bounds.
   - Handle empty highlights and cleanup of listeners.
3. Forest layer
   - Remove the `|| 5` fallback that hides missing data.
   - Use an explicit grey "No data" color, and add it to the legend.
   - Treat null/undefined/NaN as missing, but keep a legitimate 0 as a real value.

PART 2: RESEARCH (use web search; verify everything against current official docs and terms, today is 21 Oct 2026)
Find and compare free options in each category. For each, give: license, key/signup needed (Y/N), free-tier limits, production suitability, bundle size/performance, and the exact install or URL.
a) Basemap tiles: usage-policy limits (OSM tile policy, CARTO terms), plus self-hosted options (PMTiles/Protomaps, OpenFreeMap, MapLibre).
b) Bangladesh boundary data: geoBoundaries, HDX/OCHA COD-AB, GADM, Natural Earth, OSM/Geofabrik extract, BBS. Include admin levels (division, district, upazila), CRS, license, and data quality.
c) Forest/land-cover data: Global Forest Watch/Hansen, ESA WorldCover, Copernicus, Bangladesh Forest Department. Include resolution, update year, and format.
d) Performance tooling: mapshaper (simplify), tippecanoe, geojson-vt, supercluster, Turf.js, TopoJSON, DuckDB-WASM spatial, Web Workers.
e) Visualization/UX libraries: MapLibre GL JS vs Leaflet, deck.gl, d3-scale-chromatic or chroma.js for accessible color scales, leaflet-geosearch or Nominatim policy for search.
f) Hosting/CDN for static tiles and GeoJSON: GitHub Pages, Cloudflare Pages/R2 free tier, Netlify, and their limits.

PART 3: DECISION AND IMPLEMENTATION
- Recommend ONE primary stack and one fallback, with reasons (cost, reliability, licensing, performance on low-bandwidth connections in Bangladesh).
- Flag anything that violates a provider's terms for production use.
- Implement Part 1 using the recommended tile source; make it switchable via env vars.
- Propose (do not yet apply) data-optimization steps: simplify the GeoJSON to a target file size, convert to TopoJSON or PMTiles, and lazy-load heavy layers.

OUTPUT FORMAT
1. Short comparison table per category (max 5 rows each).
2. Final recommendation with justification.
3. Full updated MapView.jsx (and .env.example) with comments only where non-obvious.
4. A verification checklist: attribution shown, no-key tiles load on a production build, the multi-district fitBounds works, reset works, and the no-data color renders.

CONSTRAINTS
- No paid services, no API keys committed to the repo.
- Cite sources (URLs) for license and usage-limit claims; if you can't verify a claim, say so.
- Keep the app working offline-tolerant where possible, and keep bundle size small.

### Phase 2: Data integrity (domain-critical)

**P2.1 Data schema and provenance**
```text
Create src/data/schema.js (Zod) and move data to src/data/districts.json.
Each metric becomes:
  { "value": 14734701, "year": 2022, "source": "BBS Population & Housing Census 2022",
    "url": "https://...", "confidence": "official|derived|unverified" }
Rules: density MUST be derived (population / areaKm2) at load, never stored.
Remove "Agri GDP %" (Bangladesh publishes no district GDP) or relabel it as an
unverified proxy such as "Agricultural land share %" with a real source.
Write a script scripts/validate-data.mjs that fails CI on missing source, year,
out-of-range values (literacy 0-100), or duplicate ids.
Do NOT fill in any value you cannot source: use null.
```

**P2.2 Scale to 64 districts**
```text
Add all 64 districts with the correct division mapping (Mymensingh division
has 4, Barishal 6, Chattogram 11, Dhaka 13, Khulna 10, Rajshahi 8, Rangpur 8, Sylhet 4).
Create the rows with id, name, bnName, aliases, division, coords and every other field null
where unsourced. I will fill the figures from BBS district reports. Add a
completeness dashboard script showing % of fields filled per district.
Replace the hardcoded "64 Administrative Districts" with data.length.
```

**P2.3 Real boundaries**
```text
Add public/geo/bd-districts.geojson (source: GADM 4.1 or HDX COD-AB, simplify with
mapshaper to <500 KB). Render with react-leaflet <GeoJSON>, join by an admin code
(add `adm2Code` to each district). Build a legend from a d3-scale quantile/threshold scale.
Keep centroid markers only as an optional "points" layer. Rename layers truthfully:
"Choropleth" only when polygons are used. Add hover highlight and click-to-select.
```

### Phase 3: Backend and real RAG

**P3.1 API**
```text
Create /server (Node + Fastify, or FastAPI if you prefer Python) with:
GET /api/districts, GET /api/districts/:id, GET /api/geo,
POST /api/chat, POST /api/admin/districts/:id, POST /api/admin/documents.
Use PostgreSQL + PostGIS; migrations with Drizzle/Prisma (or Alembic).
Add docker-compose.yml (postgres+postgis, pgvector, api). Env via .env.example.
Frontend gets a src/api client with React Query; keep the JSON as the fallback in dev.
```

**P3.2 RAG pipeline**
```text
Implement ingestion: document -> clean -> chunk (500-800 tokens, 80 overlap) ->
embed -> store in pgvector with metadata {districtId, source, url, year, chunkIdx}.
POST /api/chat: detect district entities, retrieve top-k (k=6) filtered by district when
present, rerank, call the LLM with a system prompt that REQUIRES answers only from
the context and returns JSON { answer, citations:[chunkId], districtIds, confidence }.
If no chunk passes the similarity threshold, answer "I don't have verified data for that"
(do not hallucinate). Stream the response. Keys stay server-side.
Add eval set evals/questions.json (30 Q&A pairs, include Bangla and out-of-scope
questions) and a script reporting citation accuracy and refusal accuracy.
```

**P3.3 Auth and admin**
```text
Add JWT auth (httpOnly cookie), roles viewer|admin, login page, route guard,
rate limiting, zod validation, and an audit_log table (who, what, old, new, when).
Admin UI: edit any metric WITH required source+year, upload text/PDF to the RAG index,
real re-index job with status polling. Remove the hardcoded isAuthenticated=true.
```

### Phase 4: Quality and polish

**P4.1 Tests and CI**
```text
Add Vitest + React Testing Library + Playwright. Cover intentMatcher, data validation,
filtering, comparison math, and one e2e: search -> select -> profile -> compare.
GitHub Actions: install, lint, test, build, validate-data.
```

**P4.2 TypeScript, i18n, accessibility**
```text
Migrate incrementally to TypeScript (allowJs first, then rename leaf files).
Add react-i18next with en and bn; use Hind Siliguri for Bangla. Run axe-core and fix
contrast, labels, focus order. Respect prefers-reduced-motion.
```

**P4.3 Feature backlog (after Phase 3)**
```text
Rank districts by metric; time-series (census 2001/2011/2022); flood/cyclone risk layer
(BWDB, FFWC); export report to PDF/CSV; shareable URL state (?district=&layer=);
upazila drill-down; offline cache via service worker.
```

---

## Review prompt (run after each phase)

```text
Act as a senior reviewer for a GIS web app. Review the diff for: Rules-of-Hooks
violations, unsourced numbers, UI claims not backed by code, secrets in client code,
accessibility regressions, performance (re-renders, bundle size), and missing tests.
Return a table: Severity | File:line | Issue | Fix. Do not edit files.
```

## Known facts Copilot must not "correct" wrongly
- 64 districts and 8 divisions is correct; Mymensingh became a division in 2015.
- "Chattogram" is the official spelling; "Chittagong" is the legacy alias.
- BBS Census 2022 national literacy is about 74.7% and urbanization about 31.5%.
- District-level GDP does not exist officially, so any such field must be flagged.
