import { describe, expect, it } from 'vitest';
import { getGoogleMapsCredentials, GOOGLE_MAPS_CONFIG } from './googleMapsConfig';

describe('Google Maps configuration', () => {
  it('keeps the Bangladesh defaults and stable quarterly channel in one config', () => {
    expect(GOOGLE_MAPS_CONFIG.center).toEqual({ lat: 23.68, lng: 90.35 });
    expect(GOOGLE_MAPS_CONFIG.zoom).toBe(7);
    expect(GOOGLE_MAPS_CONFIG.channel).toBe('quarterly');
    expect(GOOGLE_MAPS_CONFIG.restriction.strictBounds).toBe(false);
  });

  it('requires a browser API key', () => {
    expect(() => getGoogleMapsCredentials({ VITE_GOOGLE_MAPS_API_KEY: '', DEV: true }))
      .toThrow('VITE_GOOGLE_MAPS_API_KEY');
  });

  it('uses the demo Map ID only in development', () => {
    expect(getGoogleMapsCredentials({
      VITE_GOOGLE_MAPS_API_KEY: 'browser-key',
      VITE_GOOGLE_MAPS_MAP_ID: '',
      DEV: true
    })).toEqual({ apiKey: 'browser-key', mapId: 'DEMO_MAP_ID' });

    expect(() => getGoogleMapsCredentials({
      VITE_GOOGLE_MAPS_API_KEY: 'browser-key',
      VITE_GOOGLE_MAPS_MAP_ID: '',
      DEV: false
    })).toThrow('production Google Map ID');
  });
});
