import zillas from '../../../data/zilla/core/zillas.json';
import aliases from '../../../data/zilla/aliases.json';
import sources from '../../../data/zilla/sources.json';
import definitions from '../../../data/zilla/attributes/definitions.json';
import conflicts from '../../../data/zilla/reports/conflicts.json';
import geoJsonUrl from '../../../data/zilla/geo/zilla.web.geojson?url';
import { API_BASE_URL } from '../../lib/locationGroupsApi';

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

function groupByCode(records) {
  return records.reduce((groups, record) => {
    const code = String(record.district_code || '');
    if (!groups[code]) groups[code] = [];
    groups[code].push(record);
    return groups;
  }, {});
}

function normalizePublicSource(source) {
  return {
    id: source.id,
    name: source.title,
    tier: source.source_tier,
    source_tier: source.source_tier,
    organization: source.organization,
    verification_status: source.verification_status,
    license: source.license_name || 'License not supplied',
    attribution: source.organization || source.title,
    base_url: source.url
  };
}

export function normalizePublishedObservation(observation) {
  const attributeKey = observation.attribute_key === 'population'
    ? 'population_total'
    : observation.attribute_key;
  const citation = observation.citations?.[0];
  return {
    ...observation,
    attribute_key: attributeKey,
    year: observation.period_start?.slice(0, 4) || null,
    valid_from: observation.period_start,
    verified_at: observation.published_at,
    citation: citation
      ? [
          citation.quote,
          citation.page_number ? `page ${citation.page_number}` : null,
          citation.sheet_name,
          citation.cell_coordinate
        ].filter(Boolean).join(' · ')
      : null
  };
}

async function fetchPublishedMapData() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${API_BASE_URL}/intelligence/map-data`, {
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Public district data request failed (${response.status}).`);
    return await response.json();
  } finally {
    window.clearTimeout(timeoutId);
  }
}

function mergePublishedData(publicData) {
  const valuesByCode = recordsByCode(valueFiles);
  const eventsByCode = recordsByCode(eventFiles);
  const contentByCode = groupByCode(publicData.content || []);
  const publishedEvents = [];
  const publishedSources = (publicData.sources || []).map(normalizePublicSource);
  const sourcesById = new Map(publishedSources.map((source) => [source.id, source]));

  for (const records of Object.values(contentByCode)) {
    for (const record of records) {
      const citation = record.citations?.[0];
      if (record.content_type === 'event') {
        publishedEvents.push({
          ...record,
          type: 'other',
          summary: record.body,
          event_date: record.event_date,
          source_id: citation?.source?.id || null,
          source_url: citation?.source?.url || null,
          status: 'verified'
        });
      } else {
        record.source_ids = (record.citations || []).map(({ source }) => source.id);
      }
    }
  }
  for (const observation of publicData.observations || []) {
    const metric = normalizePublishedObservation(observation);
    valuesByCode[observation.district_code] = [
      ...(valuesByCode[observation.district_code] || []),
      metric
    ];
  }
  for (const event of publishedEvents) {
    eventsByCode[event.district_code] = [
      ...(eventsByCode[event.district_code] || []),
      event
    ];
  }
  const normalizedContentByCode = Object.fromEntries(
    Object.entries(contentByCode).map(([code, records]) => [code, records.map((record) => ({
      ...record,
      citations: (record.citations || []).map((citation) => ({
        ...citation,
        source_id: citation.source.id,
        source_url: citation.source.url,
        source: sourcesById.get(citation.source.id)
      }))
    }))])
  );
  return {
    valuesByCode,
    eventsByCode,
    contentByCode: normalizedContentByCode,
    sources: [...sources.filter((source) => !sourcesById.has(source.id)), ...publishedSources]
  };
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
    dataPromise = Promise.all([
      fetchBoundaryGeoJson(),
      fetchPublishedMapData().then((publicData) => ({ publicData, backendError: null }))
        .catch((error) => ({ publicData: null, backendError: error.message }))
    ])
      .then(([geoJson, { publicData, backendError }]) => {
        if (geoJson?.type !== 'FeatureCollection' || !Array.isArray(geoJson.features)) {
          throw new Error('District boundary data is not a GeoJSON FeatureCollection.');
        }
        const merged = publicData
          ? mergePublishedData(publicData)
          : {
            valuesByCode: recordsByCode(valueFiles),
            eventsByCode: recordsByCode(eventFiles),
            contentByCode: {},
            sources
          };
        return {
          zillas,
          aliases,
          sources: merged.sources,
          definitions,
          conflicts,
          valuesByCode: merged.valuesByCode,
          eventsByCode: merged.eventsByCode,
          contentByCode: merged.contentByCode,
          backendAvailable: Boolean(publicData),
          backendError,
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

export function getZillaSources(code, valuesByCode, eventRecordsByCode, sourceRecords, contentRecords = []) {
  const sourceIds = new Set([
    ...(valuesByCode[code] || [])
      .filter((value) => value.status === 'verified')
      .map((value) => value.source_id),
    ...(eventRecordsByCode[code] || [])
      .filter((event) => event.status === 'verified')
      .map((event) => event.source_id),
    ...contentRecords.flatMap((record) => record.citations || [])
      .map((citation) => citation.source_id)
  ]);
  return sourceRecords.filter((source) => sourceIds.has(source.id));
}
