function isPointInRing(point, ring) {
  let isInside = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current, current += 1) {
    const [x, y] = ring[current];
    const [previousX, previousY] = ring[previous];
    const crosses = (y > point[1]) !== (previousY > point[1]) &&
      point[0] < ((previousX - x) * (point[1] - y)) / (previousY - y) + x;
    if (crosses) isInside = !isInside;
  }
  return isInside;
}

function isPointInPolygon(point, rings) {
  return isPointInRing(point, rings[0]) &&
    !rings.slice(1).some((hole) => isPointInRing(point, hole));
}

function containsPoint(feature, point) {
  const polygons = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature.geometry.coordinates;
  return polygons.some((polygon) => isPointInPolygon(point, polygon));
}

const boundsCache = new WeakMap();

function getFeatureBounds(feature) {
  const cached = boundsCache.get(feature);
  if (cached) return cached;

  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const visit = (coordinates) => {
    if (
      Array.isArray(coordinates) &&
      coordinates.length >= 2 &&
      Number.isFinite(coordinates[0]) &&
      Number.isFinite(coordinates[1])
    ) {
      bounds[0] = Math.min(bounds[0], coordinates[0]);
      bounds[1] = Math.min(bounds[1], coordinates[1]);
      bounds[2] = Math.max(bounds[2], coordinates[0]);
      bounds[3] = Math.max(bounds[3], coordinates[1]);
      return;
    }
    if (Array.isArray(coordinates)) coordinates.forEach(visit);
  };
  visit(feature.geometry.coordinates);
  boundsCache.set(feature, bounds);
  return bounds;
}

export function findZillaByPoint(lat, lng, geoJson) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !geoJson?.features) return null;
  const point = [lng, lat];
  return geoJson.features.find((feature) => {
    if (!feature.geometry || !['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) return false;
    const bounds = feature.properties?.bbox || getFeatureBounds(feature);
    if (
      lng < bounds[0] || lat < bounds[1] || lng > bounds[2] || lat > bounds[3]
    ) return false;
    return containsPoint(feature, point);
  }) || null;
}
