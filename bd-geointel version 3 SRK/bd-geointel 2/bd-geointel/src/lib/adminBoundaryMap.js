import {
  DISTRICT_FILL_MODES,
  DISTRICT_MAP_MAX_ZOOM,
  DIVISION_COLORS,
  DIVISION_OUTLINE_COLORS,
  getDistrictStyle
} from './districtMap';

export const ADMIN_BOUNDARY_MODES = ['district', 'upazila'];
export const BOUNDARY_MODE_STORAGE_KEY = 'bd-geointel:district-map-boundary';
export const UPAZILA_FULL_DETAIL_ZOOM = 10;

const SEARCH_ALIASES = new Map([
  ['bogra', 'bogura'],
  ['comilla', 'cumilla'],
  ['chittagong', 'chattogram'],
  ['coxsbazar', 'coxsbazar']
]);

export function normalizeBoundaryName(value) {
  const normalized = String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[\s.'’_-]+/g, '');
  return SEARCH_ALIASES.get(normalized) ?? normalized;
}

export function readBoundaryMode(storage) {
  try {
    const savedMode = storage.getItem(BOUNDARY_MODE_STORAGE_KEY);
    return {
      mode: ADMIN_BOUNDARY_MODES.includes(savedMode) ? savedMode : 'district',
      error: null
    };
  } catch (error) {
    return { mode: 'district', error };
  }
}

export function writeBoundaryMode(storage, mode) {
  try {
    storage.setItem(BOUNDARY_MODE_STORAGE_KEY, mode);
    return null;
  } catch (error) {
    return error;
  }
}

export function getBoundaryId(feature, level) {
  return level === 'upazila'
    ? String(feature?.properties?.feature_id ?? '')
    : String(feature?.properties?.dist_code ?? '');
}

export function getBoundaryName(feature, level) {
  return level === 'upazila'
    ? String(feature?.properties?.name_en ?? feature?.properties?.upaz_name ?? '')
    : String(feature?.properties?.dist_name ?? '');
}

export function getBoundaryDivision(feature, level) {
  return String(level === 'upazila'
    ? feature?.properties?.division_name ?? ''
    : feature?.properties?.div_name ?? '');
}

export function filterUpazilaFeatures(features = [], {
  districtCode = 'all',
  query = ''
} = {}) {
  const normalizedQuery = normalizeBoundaryName(query.trim());
  return features.filter(({ properties = {} }) => {
    if (districtCode !== 'all' && String(properties.district_code) !== districtCode) return false;
    return !normalizedQuery || [
      properties.name_en,
      properties.name_bn,
      properties.upazila_code,
      properties.district_name,
      properties.division_name
    ].some((value) => normalizeBoundaryName(value).includes(normalizedQuery));
  });
}

export function parseBoundaryUrlState(search) {
  const params = new URLSearchParams(search);
  const boundary = ADMIN_BOUNDARY_MODES.includes(params.get('boundary'))
    ? params.get('boundary')
    : 'district';
  return {
    boundary,
    district: params.get('district') || 'all',
    upazila: params.get('upazila') || ''
  };
}

export function serializeBoundaryUrlState(search, state) {
  const params = new URLSearchParams(search);
  params.set('boundary', ADMIN_BOUNDARY_MODES.includes(state.boundary) ? state.boundary : 'district');

  if (state.district && state.district !== 'all') params.set('district', state.district);
  else params.delete('district');

  if (state.upazila) params.set('upazila', state.upazila);
  else params.delete('upazila');

  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function fetchGzipJson(url, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Boundary data request failed (${response.status}).`);
  if (response.headers.get('content-encoding')?.toLocaleLowerCase().includes('gzip')) {
    return response.json();
  }
  if (!response.body) throw new Error('Boundary data response did not include a body.');
  if (typeof DecompressionStream !== 'function') {
    throw new Error('This browser does not support gzip-compressed boundary data.');
  }

  try {
    const decompressed = response.body.pipeThrough(new DecompressionStream('gzip'));
    return await new Response(decompressed).json();
  } catch (error) {
    throw new Error(`Boundary data could not be decompressed: ${error.message}`, { cause: error });
  }
}

function isFeatureCollection(value) {
  return value?.type === 'FeatureCollection' &&
    Array.isArray(value.features) &&
    value.features.every((feature) =>
      ['Polygon', 'MultiPolygon'].includes(feature?.geometry?.type) &&
      feature?.properties?.feature_id
    );
}

export function createUpazilaDataLoader(
  fetchImpl = globalThis.fetch,
  assetBase = `${import.meta.env.BASE_URL}data/upazilas/`
) {
  let manifestRequest;
  const shardRequests = new Map();

  const getManifest = () => {
    if (!manifestRequest) {
      manifestRequest = fetchGzipJson(`${assetBase}manifest.json.gz`, fetchImpl)
        .then((manifest) => {
          if (!Array.isArray(manifest?.districts) || !Number.isInteger(manifest.featureCount)) {
            throw new Error('Upazila manifest has an invalid format.');
          }
          return manifest;
        })
        .catch((error) => {
          manifestRequest = null;
          throw error;
        });
    }
    return manifestRequest;
  };

  const getDistrict = (districtCode, detail = 'simplified') => {
    if (!['simplified', 'full'].includes(detail)) {
      return Promise.reject(new Error(`Unsupported upazila detail level: ${detail}.`));
    }
    const key = `${districtCode}:${detail}`;
    if (!shardRequests.has(key)) {
      const request = fetchGzipJson(
        `${assetBase}${encodeURIComponent(districtCode)}.${detail}.json.gz`,
        fetchImpl
      ).then((collection) => {
        if (!isFeatureCollection(collection)) {
          throw new Error(`Upazila shard for district ${districtCode} is invalid.`);
        }
        return collection.features;
      }).catch((error) => {
        shardRequests.delete(key);
        throw error;
      });
      shardRequests.set(key, request);
    }
    return shardRequests.get(key);
  };

  const getAll = async (manifest, detail = 'simplified') => {
    const features = [];
    const districts = manifest?.districts;
    if (!Array.isArray(districts)) throw new Error('Upazila manifest is not available.');
    for (let offset = 0; offset < districts.length; offset += 8) {
      const batch = districts.slice(offset, offset + 8);
      const batchFeatures = await Promise.all(batch.map(({ district_code }) =>
        getDistrict(String(district_code), detail)
      ));
      features.push(...batchFeatures.flat());
    }
    return features;
  };

  return { getManifest, getDistrict, getAll };
}

function mixHexColor(color, tint, amount) {
  const parse = (value) => value.match(/[a-f\d]{2}/gi).map((part) => parseInt(part, 16));
  const [red, green, blue] = parse(color);
  const [tintRed, tintGreen, tintBlue] = parse(tint);
  const mix = (channel, tintChannel) =>
    Math.round(channel * (1 - amount) + tintChannel * amount).toString(16).padStart(2, '0');
  return `#${mix(red, tintRed)}${mix(green, tintGreen)}${mix(blue, tintBlue)}`;
}

function getFeatureTint(feature) {
  const id = getBoundaryId(feature, 'upazila');
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return [0.02, 0.12, 0.22, 0.08][Math.abs(hash) % 4];
}

export function getAdminBoundaryStyle(feature, level, state = {}) {
  const division = getBoundaryDivision(feature, level);
  const base = getDistrictStyle(state.zoom ?? 7, {
    ...state,
    division,
    fillMode: DISTRICT_FILL_MODES.includes(state.fillMode) ? state.fillMode : 'auto'
  });
  if (level !== 'upazila') return base;

  return {
    ...base,
    color: state.backgroundContrast === 'dark'
      ? '#ffffff'
      : DIVISION_OUTLINE_COLORS[division] ?? '#0f172a',
    weight: state.isSelected
      ? 2.75
      : state.isHovered
        ? 2
        : Math.max(1, Math.min(1.35, base.weight * 0.7)),
    fillColor: mixHexColor(
      DIVISION_COLORS[division] ?? '#64748b',
      '#ffffff',
      getFeatureTint(feature)
    )
  };
}

function signedRingArea(ring) {
  let area = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    area += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
  }
  return area / 2;
}

function pointInRing(point, ring) {
  let inside = false;
  const [x, y] = point;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const [xi, yi] = ring[index];
    const [xj, yj] = ring[previous];
    const crosses = (yi > y) !== (yj > y) &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function isPointOnFeatureSurface(point, feature) {
  const polygons = feature?.geometry?.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature?.geometry?.type === 'MultiPolygon'
      ? feature.geometry.coordinates
      : [];
  return polygons.some((rings) =>
    pointInRing(point, rings[0]) &&
    !rings.slice(1).some((hole) => pointInRing(point, hole))
  );
}

export function getPointOnFeature(feature) {
  const polygons = feature?.geometry?.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature?.geometry?.type === 'MultiPolygon'
      ? feature.geometry.coordinates
      : [];
  for (const rings of polygons) {
    const outer = rings[0];
    if (!Array.isArray(outer) || outer.length < 4) continue;
    const area = signedRingArea(outer);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of outer) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const offsetBase = Math.max((maxX - minX + maxY - minY) * 0.0001, 1e-8);

    for (let index = 0; index < outer.length - 1; index += 1) {
      const [startX, startY] = outer[index];
      const [endX, endY] = outer[index + 1];
      const deltaX = endX - startX;
      const deltaY = endY - startY;
      const length = Math.hypot(deltaX, deltaY);
      if (length === 0) continue;
      const orientation = area >= 0 ? 1 : -1;
      const normalX = (-deltaY / length) * orientation;
      const normalY = (deltaX / length) * orientation;
      const offset = Math.min(offsetBase, length * 0.1);

      for (let attempt = 0; attempt < 8; attempt += 1) {
        const distance = offset / (2 ** attempt);
        const candidate = [
          (startX + endX) / 2 + normalX * distance,
          (startY + endY) / 2 + normalY * distance
        ];
        if (isPointOnFeatureSurface(candidate, feature)) return candidate;
      }
    }

    const center = [(minX + maxX) / 2, (minY + maxY) / 2];
    if (isPointOnFeatureSurface(center, feature)) return center;
    if (isPointOnFeatureSurface(outer[0], feature)) return outer[0];
  }
  return null;
}

export function isFullDetailZoom(zoom) {
  return zoom >= UPAZILA_FULL_DETAIL_ZOOM && zoom <= DISTRICT_MAP_MAX_ZOOM;
}
