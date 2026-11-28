export const CHOROPLETH_COLORS = [
  '#440154',
  '#414487',
  '#2a788e',
  '#22a884',
  '#7ad151',
  '#fde725'
];

export function getMetricValue(attributes, metricKey) {
  const record = attributes.find((attribute) => attribute.attribute_key === metricKey);
  return typeof record?.value === 'number' && Number.isFinite(record.value)
    ? record.value
    : null;
}

export function toggleSelection(codes, code, limit = 3) {
  if (codes.includes(code)) return codes.filter((current) => current !== code);
  return codes.length < limit ? [...codes, code] : codes;
}

export function calculateRank(records, id) {
  const sorted = records
    .filter((record) =>
      record.value !== null &&
      record.value !== undefined &&
      Number.isFinite(Number(record.value))
    )
    .sort((first, second) => Number(second.value) - Number(first.value));
  const index = sorted.findIndex((record) => record.id === id);
  return index < 0 ? null : { rank: index + 1, total: sorted.length };
}

export function findConflict(conflicts, code, attributeKey) {
  return conflicts.find((conflict) =>
    conflict.bbs_code === code && conflict.attribute_key === attributeKey
  ) || null;
}

export function createQuantileScale(values, classCount = 5) {
  const sortedValues = values.filter(Number.isFinite).sort((first, second) => first - second);
  if (sortedValues.length === 0) {
    return { breaks: [], colors: CHOROPLETH_COLORS.slice(0, classCount), count: 0 };
  }

  const colors = CHOROPLETH_COLORS.slice(0, classCount);
  const breaks = colors.slice(0, -1).map((_, index) => {
    const quantileIndex = Math.ceil(((index + 1) * sortedValues.length) / colors.length) - 1;
    return sortedValues[Math.max(0, Math.min(quantileIndex, sortedValues.length - 1))];
  });

  return { breaks, colors, count: sortedValues.length };
}

export function getQuantileColor(value, scale) {
  if (!Number.isFinite(value) || scale.count === 0) return '#64748b';
  const colorIndex = scale.breaks.findIndex((upperBound) => value <= upperBound);
  return scale.colors[colorIndex < 0 ? scale.colors.length - 1 : colorIndex];
}

export function getDistrictLayerStyle({
  isSelected,
  hasSelection,
  isDimmed,
  value,
  scale
}) {
  const outline = isSelected || hasSelection ? '#111827' : '#1f2937';
  return {
    color: outline,
    weight: isSelected ? 2.5 : 1.25,
    fillColor: hasSelection
      ? '#9ca3af'
      : Number.isFinite(value)
        ? getQuantileColor(value, scale)
        : '#9ca3af',
    fillOpacity: isSelected
      ? 0
      : hasSelection
        ? (isDimmed ? 0.35 : 0.62)
        : isDimmed
          ? 0.16
          : value == null
            ? 0.55
            : 0.78,
    opacity: isDimmed && !hasSelection ? 0.42 : 0.95
  };
}

export function getMapTileFailureMessage(tileLoadFailed) {
  if (!tileLoadFailed) return '';
  return 'OpenStreetMap tiles failed to load. District boundaries remain visible over the gray map background; check network access to tile.openstreetmap.org.';
}

export function formatMetricValue(value, definition) {
  if (!Number.isFinite(value)) return 'Data not available';
  const formatted = new Intl.NumberFormat('en', {
    maximumFractionDigits: definition?.data_type === 'integer' ? 0 : 2
  }).format(value);
  return definition?.unit ? `${formatted} ${definition.unit}` : formatted;
}

export function parseZillaMapUrl(search) {
  const params = new URLSearchParams(search);
  return {
    selectedCode: params.get('zilla') || '',
    metricKey: params.get('metric') || '',
    language: params.get('lang') === 'bn' ? 'bn' : 'en',
    compareCodes: (params.get('compare') || '').split(',').filter(Boolean).slice(0, 3),
    isZillaMap: params.has('zillaMap') || params.has('zilla')
  };
}

export function writeZillaMapUrl({
  selectedCode = '',
  metricKey = '',
  language = 'en',
  compareCodes = [],
  history = window.history,
  location = window.location,
  replace = false
}) {
  const params = new URLSearchParams(location.search);
  params.set('zillaMap', '1');
  if (selectedCode) params.set('zilla', selectedCode);
  else params.delete('zilla');
  if (metricKey) params.set('metric', metricKey);
  else params.delete('metric');
  if (compareCodes.length > 0) params.set('compare', compareCodes.slice(0, 3).join(','));
  else params.delete('compare');
  params.set('lang', language === 'bn' ? 'bn' : 'en');
  const nextUrl = `${location.pathname}?${params.toString()}${location.hash || ''}`;
  history[replace ? 'replaceState' : 'pushState']({ zillaMap: true }, '', nextUrl);
  return nextUrl;
}
