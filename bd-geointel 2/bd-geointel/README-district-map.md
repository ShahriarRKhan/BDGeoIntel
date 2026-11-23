# District (Zilla) Map

## Run and capture a screenshot

From this project directory:

```sh
npm install
npm run dev
```

Open `http://localhost:3000/` and choose **Zilla Data**, or open `http://localhost:3000/?zillaMap=1`. To capture a particular district and metric, use a URL such as `http://localhost:3000/?zillaMap=1&zilla=2019&metric=population_total&lang=en`. The view can also be tested at mobile widths in browser developer tools; selecting a district opens the bottom sheet.

## Component tree

```text
App
└── features/district-map/DistrictMap
    ├── ControlPanel
    │   ├── SearchBox
    │   ├── MetricSelector
    │   └── Legend
    ├── Leaflet map + simplified GeoJSON
    ├── DistrictPanel
    │   ├── Overview and Statistics
    │   ├── Timeline
    │   ├── Sources
    │   └── ConflictPopover / SourceBadge
    ├── BottomSheet (mobile)
    └── CompareView
```

## Data and adding a metric

The map reads the versioned files in `data/zilla/` directly through the Vite client adapter in `src/features/district-map/data.js`. Boundary geometry is fetched as a separate asset and cached in the browser Cache API; all other district records and definitions are bundled from JSON files. No database is used.

To add a numeric metric without UI code:

1. Add its metadata (`key`, label, Bengali label if available, `data_type`, `unit`, optional `group`, `min`, and `max`) to `data/zilla/attributes/definitions.json`.
2. Add cited values to the matching `data/zilla/attributes/values/<bbs_code>.json` records. Only `status: "verified"` values are displayed. Include `source_id`, citation, source URL, and validity/year fields.
3. Ensure the source exists in `data/zilla/sources.json` and that the fact has passed the repository's verification workflow before setting it to verified.

The metric selector, choropleth, overview cards, statistics groups, comparison table, and source lists discover definitions and values from those files. If no verified values exist, the map shows a muted no-data fill and the detail view says “Data not available”; it does not use the separate ten-district demo records.

## Current repository constraints

- This app has no API server or `/zilla` routes in the current package. The feature uses a client-side file adapter over the checked-in files rather than requesting nonexistent endpoints. The adapter preserves public lookup semantics by filtering to verified values. Connect it to a same-origin API client when those routes are added.
- The checked-in per-district attribute and event arrays are currently empty. As a result, all choropleth values, event timelines, and fact citations correctly show unavailable until verified data are populated.
- No admin authentication service is configured. The map does not expose pending records or an `admin=1` view.
- District geometry is bundled and cached locally; OpenStreetMap tiles require network access and display their attribution.
- English and Bangla strings for the map controls and tabs live in `src/features/district-map/strings.js`. District names use `name_en` / `name_bn` from the files.

## Tests

Run the feature tests with:

```sh
npm test -- src/features/district-map
```

They cover URL state, quantile classes, missing-value formatting, alias matching, verified-only visibility, comparison limits, mobile snap transitions, and point-in-polygon lookup (including Savar within Dhaka).
