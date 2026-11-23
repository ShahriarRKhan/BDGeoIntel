# BD GeoIntel

BD GeoIntel is a front-end prototype for exploring Bangladesh district data through an interactive map, district profiles, comparisons, a rule-based chat panel, and a local data editor. The dashboard uses the existing ten-record sample dataset. The full-screen District Map is available as a separate view and supports District and Upazila boundaries.

The dashboard does not currently use a database server: its ten sample district records are bundled in `src/data/districtsData.js` and edits are temporary browser state. The record shape and guidance for adding queryable, sourced district indicators are documented in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

The app opens with a presentation login and overview. Use **Continue as a guest** to enter as a viewer, or submit any valid email and non-empty password; authentication is simulated in browser memory only. The login also exposes an explicitly labelled admin prototype entry, which opens the separate admin workspace and local district editor. The overview provides links to the existing district explorer, boundary map, zilla intelligence map, and optional Google Maps preview. This presentation flow does not create accounts, validate credentials with a server, or change the underlying sample data.

The admin/viewer split is a frontend concern only at this stage. Viewer sessions do not render the admin workspace or editor controls; admin prototype sessions can open the dedicated admin workspace. The role is not a security boundary until the planned backend authentication, role middleware, and API are implemented.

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