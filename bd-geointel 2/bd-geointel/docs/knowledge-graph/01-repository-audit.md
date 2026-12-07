# Phase 0 Repository Audit

## Status

This document completes repository discovery for the knowledge graph initiative. Application source code, dependencies, and routes were not changed.

## Repository and runtime

- Frontend: React 18, JavaScript, Vite, Tailwind CSS 3
- Existing graph-adjacent libraries: Recharts, Leaflet, React Leaflet, lucide-react
- Tests: Vitest
- Backend: FastAPI, SQLAlchemy 2, PostgreSQL/PostGIS, Redis, and Celery
- Project root for implementation: `bd-geointel 2/bd-geointel/`
- Resource constraint: optimize for a Windows 11 computer with 8 GB RAM

## Architecture discrepancy

`src/App.jsx` imports `./features/district-map/DistrictMap` and assigns it the local name `ZillaKnowledgeMap`.

The implementation at `src/features/district-map/DistrictMap.jsx` is a Leaflet choropleth district map. It provides:

- district selection
- metric choropleth rendering
- district search and comparison
- language and theme preferences
- URL state
- district detail, events, sources, conflicts, and offline boundary caching

There is no implemented knowledge graph at the 0-byte placeholder `src/components/ZillaKnowledgeMap.jsx`.

The existing name is misleading and must not be changed or reused by silently repurposing the choropleth map.

## Existing data sources

### Canonical district data

`data/zilla/core/zillas.json` contains the canonical district records.

`data/zilla/aliases.json` contains supported district aliases.

Stable public district identifiers are BBS codes under `bbs_code`.

### District attributes and events

- `data/zilla/attributes/definitions.json`
- `data/zilla/attributes/values/*.json`
- `data/zilla/events/*.json`
- `data/zilla/reports/conflicts.json`
- `data/zilla/sources.json`
- `data/zilla/geo/zilla.web.geojson`

### Existing loader

`src/features/district-map/data.js` loads and merges:

- canonical districts
- aliases
- source registry
- attribute definitions
- verified values
- events
- published backend observations
- published backend content
- conflicting data reports
- GeoJSON boundaries

The loader also handles partial backend failure and retains bundled fallback data.

### Backend public contract

`GET /api/v1/intelligence/map-data` publishes:

- published district content
- published observations
- source metadata
- evidence quotations
- district codes
- attribute and unit metadata
- temporal periods

Only statuses that the backend has already marked published are serialized for public consumption.

## Relevant backend model

The existing intelligence workflow already provides evidence and verification primitives:

- `Source`
- `SourceEvidence`
- `CandidateClaim`
- `ClaimEvidence`
- `PublishedObservation`
- `ObservationEvidence`
- `DistrictContentDraft`
- `DistrictContentCitation`
- `District`
- `GeographicAlias`
- `AttributeDefinition`
- `AuditLog`

The published map endpoint is derived data. No graph-specific entity or relationship persistence exists.

The backend has published/superseded/withdrawn observations and published/superseded/withdrawn content, plus audit actions. These can support the MVP's provenance and temporal distinction but are not a complete graph ontology.

## File-level dependency map

### Application routing

- `src/App.jsx`
  - selects the active view
  - parses high-level URL view state
  - lazy-loads the named `ZillaKnowledgeMap` symbol
  - currently resolves that symbol to `DistrictMap`
- `src/components/Navbar.jsx`
  - exposes district map and zilla navigation

### Existing map feature

- `src/features/district-map/DistrictMap.jsx`
- `src/features/district-map/data.js`
- `src/features/district-map/mapUtils.js`
- `src/features/district-map/searchUtils.js`
- `src/features/district-map/ControlPanel.jsx`
- `src/features/district-map/DistrictPanel.jsx`
- `src/features/district-map/Timeline.jsx`
- `src/features/district-map/SourceBadge.jsx`
- `src/features/district-map/ConflictPopover.jsx`
- `src/features/district-map/district-map.css`

Reusable behavior:

- district alias resolution
- English/Bangla search normalization
- URL-state conventions
- source presentation
- conflict presentation
- verified attribute lookup
- responsive detail-panel behavior

### Backend integration

- `backend/app/api/v1/intelligence.py`
- `backend/app/models/intelligence.py`
- `backend/app/schemas/intelligence.py`
- `backend/app/services/district_content.py`

### Tests

- `src/features/district-map/*.test.js`
- `scripts/validate-source-registry.test.js`

No existing graph component or graph test suite was found.

## Existing reusable capabilities

- canonical 64-district registry
- alias resolution
- source registry
- evidence quotations
- published observation workflow
- published content workflow
- district search and URL state
- Leaflet district geographic integration
- dark/light and English/Bangla preferences
- loading, partial failure, and source presentation patterns

## Missing capabilities

- graph-specific normalized entity and relationship contract
- graph-specific backend persistence or published graph endpoint
- general entity type registry
- relationship registry and allowed endpoint validation
- graph rendering
- graph search separate from map search
- relationship evidence inspector
- graph filtering
- pathfinding
- graph analytics
- graph import/export
- graph annotations
- graph-specific URL state

## Architecture decision

### Recommended: Option A — Independent knowledge graph feature

Create a separate `src/features/knowledge-graph/` workspace and replace only the misleading `ZillaKnowledgeMap` lazy import after implementation. Preserve `src/features/district-map/DistrictMap.jsx` as the existing Leaflet district map.

Rationale:

- separation of concerns: choropleth geography and graph topology have different interactions and layouts
- lower regression risk to existing map behavior
- independent state, loading, filtering, and test surfaces
- straightforward future integration from district map and graph back to geographic context
- no graph database or additional rendering dependency is required for the MVP

This option is preferred over integrating graph behavior into `DistrictMap.jsx`, which would mix Leaflet geometry, metric rendering, and graph topology into a large stateful component.

The graph workspace should reuse the existing district loader and public map data contract for MVP entities. It should not invent unverified entities or inferred relationships.

## Proposed MVP feature boundary

The first implementation should derive only supported relationships from published district data:

- district → attribute observation
- district → event/content
- district → source through evidence
- source → evidence where already serialized

No people, organizations, infrastructure, external knowledge, collaboration, import, or graph analytics should be claimed as complete until corresponding canonical backend entities exist.

MVP capabilities:

- district-centered workspace
- canonical district node
- verified observation nodes
- event/content nodes
- source nodes
- relationship selection and inspector
- entity detail inspector
- category filtering
- graph search
- loading, empty, error, and no-result states
- accessible structured node/edge representation
- responsive desktop and mobile layout

## Data and integration constraints

- do not duplicate canonical district records
- use BBS code as the canonical district identifier
- use stable UUIDs from the backend for backend observations and content
- source references must come from existing published evidence
- unpublished, superseded, or withdrawn records must not enter the public graph
- publication date must not be treated as event date
- no relationship may be inferred solely from shared district, category, or source
- external URLs must use safe protocols

## Graph library decision

No graph library should be installed in Phase 0.

For the MVP, a small SVG or Canvas implementation may be preferable if the data remains neighborhood-sized. The MVP must use only one primary rendering strategy. Cytoscape.js, D3, Sigma.js, and a custom SVG approach are to be compared in Phase 4 after an implementation data-shape and size budget is known.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Existing "ZillaKnowledgeMap" name is misassigned | Graph and map requirements may be implemented in the wrong component | Keep the geographic map unchanged and introduce a correctly named graph feature |
| Existing public map endpoint has no general relationships | Graph can expose false connections if inferred | MVP edges require explicit content/observation-to-district/source records |
| Evidence is partially duplicated across endpoints | Inconsistent source references | Use one normalizer and preserve source IDs |
| Local and backend data may differ | Stale or conflicting graph states | Preserve status, period, source, and publication metadata |
| Graph growth exceeds lightweight rendering | Poor responsiveness on 8 GB RAM | Neighborhood loading, depth limits, and node/edge caps |
| Distinguishing district name strings | Duplicate or ambiguous entities | Resolve aliases only through canonical BBS code or stable UUID |

## Approval needed to proceed

Before Phase 1, confirm or change:

1. Independent graph workspace (recommended) versus alternate architecture
2. MVP relationship scope (district-to-published observation/content/source)
3. Whether the existing `zilla-map` route should become the graph workspace while the Leaflet view remains separate
