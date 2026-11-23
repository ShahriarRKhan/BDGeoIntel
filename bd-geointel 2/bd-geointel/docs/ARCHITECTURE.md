# Architecture

## Current System

The application is a browser-only React 18/Vite district intelligence dashboard. `src/main.jsx` mounts `src/App.jsx`, which renders the original dashboard and offers the full-screen `DistrictMap` as a separate view. Filter and selection state is held in the browser; there is no application API, database, authentication service, or persistence layer.

```mermaid
flowchart LR
  User --> App[Dashboard and view selector]
  App --> AnalyticsMap[Existing district-center map]
  App --> Profile[District profile]
  App --> Compare[Comparison view]
  App --> Chat[Local keyword matcher]
  App --> Editor[Session-only data editor]
  App --> BoundaryMap[Separate District Map view]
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

## Confirmed Constraints

- The district boundary source does not state a license, publication date, or update schedule; geometry is not independently surveyed or verified by this application.
- Raster basemaps are external services. OSM attribution is rendered by Leaflet; its public raster service is best-effort, has no SLA, and prohibits bulk/offline prefetching.
- District labels use the source-provided center coordinates. The separate District Map does not include upazila, roads, markets, railway, rivers, or disaster-risk overlays.
- No production deployment configuration or backend was found in the inspected project package.