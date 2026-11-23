# BD GeoIntel Implementation Status

Last updated: 2026-10-21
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
| Live location Phase 1 | Implemented and verified with simulated GPS | Added an explicit opt-in browser geolocation tracker, stale/error status, accuracy and last-fix display, GPS marker/accuracy circle, recenter, and stop/cleanup. Tracker unit tests and browser-injected GPS checks passed; physical device GPS was not available in the browser tool. |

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
| P1.7 or later implementation tasks | Not started | Awaiting review and explicit approval. |
| D1 Source inventory/discovery | Not started | Broad candidate-source inventory and ranked data-gap review remain pending. |
| D2 Source verification/registry | Not started | A Section 5 registry baseline exists, but the D2 phase remains gated on completing and reviewing D1. No district-statistics source has been verified. |
| D3 Acquisition plan | Not started | Depends on D1 and D2 review. |
| D4 Pilot acquisition pipeline | Not started | Depends on approved D3 selection and source permissions. |
| D5 Map dataset integration | Partially implemented | The explicitly requested DRIP district geometry is bundled for map reproduction with `UNVERIFIED` provenance; broader verified dataset integration remains gated. |
| D6 Expansion/monitoring | Not started | Depends on the sequential earlier D phases. |

## Latest Validation

Run from `bd-geointel 2/bd-geointel`:

- `npm test`: 6 test files passed, 49 tests passed.
- `npm run build`: passed; boundary geometry is emitted as a separate JSON asset rather than included in the application JavaScript bundle.
- `npm run lint`: passed.
- `npm run validate:sources`: passed; 4 registry entries valid.
- Browser: restored dashboard renders its navbar, 10-record map, AI panel, and original controls; navigation to the 64-district map and back to dashboard was checked. The boundary map was also tested with division/district/search filters, ESRI imagery, reset/full extent, and a 375px mobile layout at `http://127.0.0.1:3000/`.

## Live Location Phase 1

- `npm test`: 5 test files passed, 45 tests passed.
- Browser-injected geolocation: no watcher before explicit start; watcher starts once; accuracy and marker render; map indicator layer changes preserve the active watcher and marker; stop and permission denial clear the watcher.
- Browser layout check: 375x812 and 1440x900; no horizontal overflow.
- The browser tool cannot grant real OS geolocation permission, so this was an injected browser test double, not a physical GPS/device test. Run on HTTPS (or localhost) on a real device to verify actual permission prompts and sensor readings.
- No location-sharing backend, group service, or traffic layer was added. The optional ESRI imagery background is a map basemap, not a location-sharing feature.
- The profile, editor, comparison, and local chat components remain mounted in the restored dashboard. The full-screen District Map has a return-to-dashboard control.

The workspace does not contain a Git repository, so no Git diff/status or commit was available. Dependency audit was not completed.
