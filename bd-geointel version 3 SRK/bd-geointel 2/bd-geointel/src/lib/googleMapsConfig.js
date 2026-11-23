export const GOOGLE_MAPS_CONFIG = Object.freeze({
  center: Object.freeze({ lat: 23.68, lng: 90.35 }),
  zoom: 7,
  minZoom: 6,
  restriction: Object.freeze({
    latLngBounds: Object.freeze({
      north: 26.7,
      south: 20.5,
      east: 92.8,
      west: 87.9
    }),
    strictBounds: false
  }),
  channel: 'quarterly',
  region: 'BD',
  language: 'en',
  loadTimeoutMs: 15000
});

export function getGoogleMapsCredentials(environment = import.meta.env) {
  const apiKey = environment.VITE_GOOGLE_MAPS_API_KEY?.trim();
  const configuredMapId = environment.VITE_GOOGLE_MAPS_MAP_ID?.trim();
  const mapId = configuredMapId || (environment.DEV ? 'DEMO_MAP_ID' : '');

  if (!apiKey) {
    throw new Error(
      'Google Maps is not configured. Add VITE_GOOGLE_MAPS_API_KEY to your local .env file.'
    );
  }
  if (!mapId) {
    throw new Error(
      'A production Google Map ID is required. Set VITE_GOOGLE_MAPS_MAP_ID in the deployment environment.'
    );
  }

  return { apiKey, mapId };
}
