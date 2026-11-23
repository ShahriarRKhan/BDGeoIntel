import zillas from '../../../data/zilla/core/zillas.json';
import aliases from '../../../data/zilla/aliases.json';
import sources from '../../../data/zilla/sources.json';
import definitions from '../../../data/zilla/attributes/definitions.json';
import conflicts from '../../../data/zilla/reports/conflicts.json';
import geoJsonUrl from '../../../data/zilla/geo/zilla.web.geojson?url';

const valueFiles = import.meta.glob('../../../data/zilla/attributes/values/*.json', {
  eager: true,
  import: 'default'
});
const eventFiles = import.meta.glob('../../../data/zilla/events/*.json', {
  eager: true,
  import: 'default'
});

const normalize = (value) => value
  .normalize('NFKC')
  .toLocaleLowerCase()
  .replace(/[\s.'’_-]+/g, '');

let dataPromise;

async function fetchBoundaryGeoJson() {
  let cache;
  const request = new Request(geoJsonUrl);

  if ('caches' in window) {
    try {
      cache = await window.caches.open('bd-geointel-zilla-map-v1');
      const cached = await cache.match(request);
      if (cached) return cached.json();
    } catch (error) {
      console.warn('District map cache could not be read; loading the bundled file directly.', error);
    }
  }

  const response = await fetch(request);
  if (!response.ok) throw new Error(`District boundary request failed (${response.status}).`);
  if (cache) {
    try {
      await cache.put(request, response.clone());
    } catch (error) {
      console.warn('District map data loaded but could not be cached for offline use.', error);
    }
  }
  return response.json();
}

function recordsByCode(files) {
  return Object.fromEntries(Object.entries(files).map(([path, records]) => {
    const match = path.match(/\/(\d+)\.json$/);
    return [match?.[1] || '', Array.isArray(records) ? records : []];
  }));
}

export function resolveZilla(codeOrName, zillaRecords = zillas, aliasRecords = aliases) {
  if (codeOrName == null) return null;
  const value = String(codeOrName).trim();
  const byCode = zillaRecords.find((zilla) => zilla.bbs_code === value);
  if (byCode) return byCode;

  const normalized = normalize(value);
  const alias = aliasRecords.find((item) => normalize(item.alias) === normalized);
  return zillaRecords.find((zilla) =>
    zilla.bbs_code === alias?.bbs_code ||
    normalize(zilla.name_en) === normalized ||
    normalize(zilla.name_bn) === normalized
  ) || null;
}

export async function loadZillaData({ forceReload = false } = {}) {
  if (forceReload) dataPromise = null;
  if (!dataPromise) {
    dataPromise = fetchBoundaryGeoJson()
      .then((geoJson) => {
        if (geoJson?.type !== 'FeatureCollection' || !Array.isArray(geoJson.features)) {
          throw new Error('District boundary data is not a GeoJSON FeatureCollection.');
        }
        return {
          zillas,
          aliases,
          sources,
          definitions,
          conflicts,
          valuesByCode: recordsByCode(valueFiles),
          eventsByCode: recordsByCode(eventFiles),
          geoJson
        };
      })
      .catch((error) => {
        dataPromise = null;
        throw error;
      });
  }
  return dataPromise;
}

export function getVerifiedAttributes(code, valuesByCode) {
  return (valuesByCode[code] || []).filter((value) => value.status === 'verified');
}

export function getEvents(code, eventsByCode) {
  return [...(eventsByCode[code] || [])]
    .filter((event) => event.status === 'verified')
    .sort((first, second) => String(second.event_date).localeCompare(String(first.event_date)));
}

export function getZillaSources(code, valuesByCode, eventRecordsByCode, sourceRecords) {
  const sourceIds = new Set([
    ...(valuesByCode[code] || [])
      .filter((value) => value.status === 'verified')
      .map((value) => value.source_id),
    ...(eventRecordsByCode[code] || [])
      .filter((event) => event.status === 'verified')
      .map((event) => event.source_id)
  ]);
  return sourceRecords.filter((source) => sourceIds.has(source.id));
}
