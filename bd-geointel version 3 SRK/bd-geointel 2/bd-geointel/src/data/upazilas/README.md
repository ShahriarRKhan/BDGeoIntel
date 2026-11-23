# Upazila Boundary Data

This map dataset is derived from the Bangladesh Planning Commission DRIP Basic Map
Viewer's upazila GeoJSON script:

- Viewer: <http://drip.plancomm.gov.bd/BasicMap/MapViewer>
- Data endpoint: <http://drip.plancomm.gov.bd/js/maps/map_data/upaz.js>
- Retrieved: 2026-10-23
- Source-reported license: none found; redistribution permission is unknown.
- Authority: unverified. These geometries are for the requested map reproduction,
  not legal or authoritative boundary evidence.
- Source feature count at retrieval: 568. The source did not provide Bangla names.
- The publisher reuses upazila code `302918` for Boalmari and Faridpur Sadar.
  The source code remains unchanged; an internal compound feature ID keeps both
  geometries independently selectable.

Regenerate normalized, simplified and full-detail district shards from the source
with:

```sh
npm run boundaries:upazila
```

The script checks each upazila district code against
`src/data/bangladeshDistrictBoundaries.json`, reports orphan codes and district
name variants/mismatches, and fails rather than writing invalid joins. The
retrieved source had zero orphan districts and zero name mismatches. It uses
Mapshaper's topology-aware default simplifier (`10%`, `keep-shapes`), preserves
the complete geometry for high zoom, and writes separate gzip-compressed
simplified and full-detail per-district assets under `public/data/upazilas/`.
The app downloads only the selected district's simplified shard initially and
requests its full-detail shard only at higher zoom. The whole set is requested
only through the explicit all-upazilas action.

The source is served over HTTP and does not state a license, CRS, publication
date, or update schedule. Generated files retain the source properties and
include normalized English names and district/division join fields. Do not
describe this dataset as BBS data, a surveyed legal boundary, or redistributable
without first confirming the publisher's terms.
