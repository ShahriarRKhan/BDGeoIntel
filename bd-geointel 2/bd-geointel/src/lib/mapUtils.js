export const DEFAULT_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const DEFAULT_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
export const BANGLADESH_BOUNDS = [[20.5, 88.0], [26.7, 92.8]];

export function resolveBasemapConfig(tileUrl, tileAttribution) {
  return {
    tileUrl: typeof tileUrl === 'string' && tileUrl.trim() ? tileUrl.trim() : DEFAULT_TILE_URL,
    tileAttribution: typeof tileAttribution === 'string' && tileAttribution.trim()
      ? tileAttribution.trim()
      : DEFAULT_TILE_ATTRIBUTION,
  };
}

export function getDistrictCoordinates(district) {
  const coordinates = district?.coords;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;

  const [latitude, longitude] = coordinates;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;

  return coordinates;
}

export function getMapNavigationTarget(selectedDistrict, highlightedDistricts = []) {
  const highlightedCoordinates = highlightedDistricts
    .map(getDistrictCoordinates)
    .filter(Boolean);

  if (highlightedCoordinates.length > 1) {
    return { type: 'bounds', coordinates: highlightedCoordinates };
  }
  if (highlightedCoordinates.length === 1) {
    return { type: 'point', coordinates: highlightedCoordinates[0], zoom: 8 };
  }

  const selectedCoordinates = getDistrictCoordinates(selectedDistrict);
  return selectedCoordinates
    ? { type: 'point', coordinates: selectedCoordinates, zoom: 9 }
    : null;
}