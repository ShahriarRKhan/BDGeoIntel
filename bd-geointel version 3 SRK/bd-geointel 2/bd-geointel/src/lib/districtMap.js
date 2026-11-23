export const DISTRICT_DIVISIONS = [
  'Barishal',
  'Chattogram',
  'Dhaka',
  'Khulna',
  'Mymensingh',
  'Rajshahi',
  'Rangpur',
  'Sylhet'
];

export const DIVISION_COLORS = {
  Barishal: '#64748b',
  Chattogram: '#b45309',
  Dhaka: '#dc2626',
  Khulna: '#15803d',
  Mymensingh: '#0f766e',
  Rajshahi: '#ea580c',
  Rangpur: '#2563eb',
  Sylhet: '#7e22ce'
};

export const DIVISION_OUTLINE_COLORS = {
  Barishal: '#334155',
  Chattogram: '#78350f',
  Dhaka: '#7f1d1d',
  Khulna: '#14532d',
  Mymensingh: '#134e4a',
  Rajshahi: '#7c2d12',
  Rangpur: '#1e3a8a',
  Sylhet: '#581c87'
};

export const DISTRICT_MAP_MAX_ZOOM = 16;

export const districtStyleByZoom = [
  { zoom: 7, fillOpacity: 0.55, weight: 1.5 },
  { zoom: 8, fillOpacity: 0.45, weight: 1.5 },
  { zoom: 9, fillOpacity: 0.3, weight: 1.5 },
  { zoom: 10, fillOpacity: 0.15, weight: 1.5 },
  { zoom: 11, fillOpacity: 0.05, weight: 1.5 },
  { zoom: 12, fillOpacity: 0, weight: 2 }
];

export const DISTRICT_FILL_MODES = ['off', 'low', 'auto'];
export const DISTRICT_FILL_STORAGE_KEY = 'bd-geointel:district-map-fill';

export function readDistrictFillMode(storage) {
  try {
    const savedMode = storage.getItem(DISTRICT_FILL_STORAGE_KEY);
    return {
      mode: DISTRICT_FILL_MODES.includes(savedMode) ? savedMode : 'auto',
      error: null
    };
  } catch (error) {
    return { mode: 'auto', error };
  }
}

export function writeDistrictFillMode(storage, mode) {
  try {
    storage.setItem(DISTRICT_FILL_STORAGE_KEY, mode);
    return null;
  } catch (error) {
    return error;
  }
}

export function getDistrictStyle(zoom, state = {}) {
  const zoomStep = districtStyleByZoom.findIndex((step) => zoom <= step.zoom);
  const upperIndex = zoomStep < 0 ? districtStyleByZoom.length - 1 : zoomStep;
  const lowerStep = districtStyleByZoom[Math.max(0, upperIndex - 1)];
  const upperStep = districtStyleByZoom[upperIndex];
  const progress = lowerStep === upperStep
    ? 0
    : Math.max(0, Math.min(1, (zoom - lowerStep.zoom) / (upperStep.zoom - lowerStep.zoom)));
  const autoFillOpacity = Number((
    lowerStep.fillOpacity + (upperStep.fillOpacity - lowerStep.fillOpacity) * progress
  ).toFixed(3));
  const autoWeight = lowerStep.weight + (upperStep.weight - lowerStep.weight) * progress;
  const division = state.division;
  const isImagery = state.backgroundContrast === 'dark';
  const baseFillOpacity = state.fillMode === 'off' || (
    state.fillMode === 'low' && zoom >= districtStyleByZoom.at(-1).zoom
  )
    ? 0
    : state.fillMode === 'low'
      ? 0.12
      : autoFillOpacity;
  let fillOpacity = baseFillOpacity;

  if (state.fillMode !== 'off' && state.isSelected) {
    fillOpacity = Math.min(baseFillOpacity * 0.5, 0.12);
  }
  if (state.isHovered && state.fillMode !== 'off') fillOpacity = 0.25;

  return {
    color: state.isSelected
      ? (isImagery ? '#ffffff' : '#0f172a')
      : isImagery
        ? '#ffffff'
        : DIVISION_OUTLINE_COLORS[division] ?? '#0f172a',
    weight: state.isSelected ? 3 : state.isHovered ? 2.5 : Math.max(1.5, autoWeight),
    opacity: 1,
    fillColor: DIVISION_COLORS[division] ?? '#64748b',
    fillOpacity
  };
}

const DISTRICT_NAME_OVERRIDES = {
  'Brahamanbaria': 'Brahmanbaria',
  "Cox'S Bazar": "Cox's Bazar",
  'Ch. Nawabganj': 'Chapai Nawabganj',
  Maulvibazar: 'Moulvibazar'
};

const DISTRICT_SEARCH_ALIASES = {
  Bogura: ['Bogra'],
  'Chapai Nawabganj': ['Ch. Nawabganj'],
  Chattogram: ['Chittagong'],
  "Cox's Bazar": ["Cox'S Bazar", 'Coxs Bazar'],
  Moulvibazar: ['Maulvibazar']
};

const normalizeSearchText = (value) =>
  value.normalize('NFKC').toLocaleLowerCase('en').replace(/[\s.'’_-]+/g, '');

export function getDistrictName(feature) {
  const sourceName = feature?.properties?.dist_name ?? '';
  return DISTRICT_NAME_OVERRIDES[sourceName] ?? sourceName;
}

export function filterDistrictFeatures({
  features = [],
  division = 'All Divisions',
  districtCode = 'all',
  query = ''
} = {}) {
  const normalizedQuery = normalizeSearchText(query.trim());

  return features.filter((feature) => {
    const properties = feature.properties;
    if (division !== 'All Divisions' && properties.div_name !== division) return false;
    if (districtCode !== 'all' && properties.dist_code !== districtCode) return false;
    if (!normalizedQuery) return true;

    const displayName = getDistrictName(feature);
    const aliases = DISTRICT_SEARCH_ALIASES[displayName] ?? [];
    return [displayName, properties.dist_name, ...aliases]
      .some((name) => normalizeSearchText(name).includes(normalizedQuery));
  });
}

export function isValidDistrictBoundaryCollection(collection) {
  if (
    collection?.type !== 'FeatureCollection' ||
    !Array.isArray(collection.features) ||
    collection.features.length !== 64
  ) {
    return false;
  }

  const districtCodes = new Set();
  return collection.features.every((feature) => {
    const properties = feature?.properties;
    const geometry = feature?.geometry;
    const center = [properties?.CNT_LAT, properties?.CNT_LONG];
    if (
      !properties?.dist_code ||
      typeof properties.dist_name !== 'string' ||
      properties.dist_name.trim() === '' ||
      districtCodes.has(properties.dist_code) ||
      !DISTRICT_DIVISIONS.includes(properties.div_name) ||
      !['Polygon', 'MultiPolygon'].includes(geometry?.type) ||
      !Array.isArray(geometry.coordinates) ||
      geometry.coordinates.length === 0 ||
      center.some((coordinate) => !Number.isFinite(coordinate)) ||
      center[0] < -90 || center[0] > 90 ||
      center[1] < -180 || center[1] > 180
    ) {
      return false;
    }

    districtCodes.add(properties.dist_code);
    return true;
  });
}

export const MAP_BACKGROUNDS = [
  {
    id: 'open-street',
    label: 'Open Street',
    outlineContrast: 'light',
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  },
  {
    id: 'esri-imagery',
    label: 'ESRI Imagery',
    outlineContrast: 'dark',
    tileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    labelsTileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    labelsAttribution: 'Labels &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community',
    attribution: 'Tiles &copy; Esri | Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community'
  },
  {
    id: 'esri-topographic',
    label: 'ESRI Topographic',
    outlineContrast: 'light',
    tileUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri | Sources: Esri, HERE, Garmin, Intermap, increment P Corp., GEBCO, USGS, FAO, NPS, NRCAN, GeoBase, IGN, Kadaster NL, Ordnance Survey, Esri Japan, METI, Esri China (Hong Kong), &copy; OpenStreetMap contributors, and the GIS User Community'
  },
  {
    id: 'none',
    label: 'None',
    outlineContrast: 'light',
    tileUrl: null,
    attribution: null
  }
];
