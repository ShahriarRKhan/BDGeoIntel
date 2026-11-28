# Data Sources and Provenance

`src/data/sources.json` is the machine-readable source registry. Run `npm run validate:sources` to validate its required fields, status vocabulary, URLs, duplicate identifiers, and evidence requirements for verified entries.

## Status Rules

- Use the status vocabulary from the project specification. Unknown licensing, access, or provenance remains explicitly unknown.
- A source marked verified must include a verification date and evidence URLs.
- A source label embedded in a record is not sufficient proof of dataset identity, license, year, or accuracy.
- Do not integrate an `UNVERIFIED` dataset as authoritative. Do not expose API credentials through Vite `VITE_*` variables.

## Current Registry

| Source | Status | Current use | Important limits |
|---|---|---|---|
| OpenStreetMap Standard raster tiles | `VERIFIED_FREE_NO_KEY` under documented policy conditions | Interactive basemap | OSM data is ODbL 1.0, but the shared tile service is not an unlimited tile API. Visible attribution, valid browser Referer, and cache compliance are required; bulk prefetch/offline use is prohibited; service is best-effort without an SLA. |
| BD GeoIntel inline district sample | `UNVERIFIED` | Ten bundled point records and attributes retained for the inactive prototype panels | Text source labels are not linked citations; values, licenses, years, and completeness are not independently verified. |
| DRIP MapViewer district boundaries | `UNVERIFIED` | 64 local polygon/multipolygon features for the separate District Map view and the development PostGIS geographic seed | Data is served by the referenced MapViewer but no license or redistribution permission is stated; geometry and coordinate reference have not been independently validated. The database preserves this unverified status. |
| DRIP MapViewer upazila boundaries | `UNVERIFIED` | 568 compressed polygon features loaded by district in Upazila Map mode | Source script is HTTP-only; license/redistribution terms are unstated; one source code is duplicated; not authoritative or verified BBS data. |
| Esri World Imagery and World Topographic Map | `UNVERIFIED` | Optional raster backgrounds | Official service metadata supplies copyright text and links to Esri terms; application-specific service limits and terms have not been reviewed. |

## Evidence

- [OSMF Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/), checked 2026-10-21: standard endpoint, visible attribution, browser Referer/cache requirements, restrictions on bulk/offline use, and no SLA.
- [OpenStreetMap copyright and license](https://www.openstreetmap.org/copyright), checked 2026-10-21: OSM data is licensed under ODbL 1.0 and requires attribution. Tile-service policy is separate from the data license.
- `src/data/districtsData.js`: establishes that the current sample is embedded locally and contains text source fields only; this is repository evidence, not external data verification.
- [DRIP MapViewer](http://drip.plancomm.gov.bd/BasicMap/MapViewer), inspected 2026-10-21: exposes the district map and its district filter.
- [DRIP district feature collection](http://drip.plancomm.gov.bd/js/maps/map_data/dist.js), retrieved 2026-10-21: contains 64 features, eight division names, and polygon/multipolygon geometry. The script does not include a license statement or CRS declaration.
- [DRIP upazila feature collection](http://drip.plancomm.gov.bd/js/maps/map_data/upaz.js), retrieved 2026-10-23: 568 polygon features and 64 district codes. All district-code joins succeeded and district names matched after join normalization. The source contains one duplicated upazila code (`302918`, used by Boalmari and Faridpur Sadar), has no Bangla name field, and does not include a license, CRS declaration, publication date, or update schedule.
- [Esri World Imagery REST metadata](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer?f=pjson) and [World Topographic Map REST metadata](https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer?f=pjson), checked 2026-10-21: publish service copyright text and link to terms of use. Attribution is taken from these copyright fields.

## Acquisition Policy

Prefer documented APIs, official bulk downloads, and documented geospatial services. Do not scrape by default, bypass controls, evade rate limits, or use a browser scraper to work around CORS. Before any acquisition, verify publisher, exact dataset, access method, terms/license, attribution, geographic/temporal coverage, format/CRS, size, and limitations. Use allowlisted HTTPS sources, bounded timeouts/retries and response sizes, validate content before replacing data, and keep raw files separate from processed outputs.

The district and upazila geometry was integrated at the user's explicit request to reproduce the referenced MapViewer, not as a general-purpose authoritative dataset. Both sources remain `UNVERIFIED`; the upazila source has an HTTP-only endpoint and missing redistribution terms. Do not treat these polygons as legal boundaries, describe them as verified BBS data, or redistribute them without confirming permission.

`npm run boundaries:upazila` refreshes the upazila assets from the single DRIP script endpoint. This user-approved exception is bounded by a 25-second timeout and a 12 MiB response limit, but it cannot make the HTTP source transport secure or establish redistribution permission. It validates district joins and emits a simplified geometry for low zoom plus a full-detail version for high zoom. Assets are gzip-compressed and split by district. The other D1–D6 source-expansion phases remain gated and were not undertaken.