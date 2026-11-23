import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('loadGoogleMapsLibraries', () => {
  it('shares one browser API load across callers and imports maps and marker libraries', async () => {
    const script = {
      async: false,
      onerror: null,
      remove: vi.fn(),
      src: ''
    };
    const nativeImportLibrary = vi.fn(async (name) => ({ name }));
    const browserWindow = {
      google: { maps: {} },
      setTimeout,
      clearTimeout
    };
    const browserDocument = {
      createElement: vi.fn(() => script),
      head: {
        appendChild: vi.fn((addedScript) => {
          const callbackName = new URL(addedScript.src).searchParams.get('callback').split('.').pop();
          browserWindow.google.maps.importLibrary = nativeImportLibrary;
          browserWindow.google.maps[callbackName]();
        })
      }
    };
    vi.stubGlobal('window', browserWindow);
    vi.stubGlobal('document', browserDocument);

    const { loadGoogleMapsLibraries, onGoogleMapsAuthFailure } = await import('./googleMapsLoader');
    const env = {
      VITE_GOOGLE_MAPS_API_KEY: 'test-key',
      VITE_GOOGLE_MAPS_MAP_ID: 'test-map-id',
      DEV: true
    };
    const firstLoad = loadGoogleMapsLibraries(env);
    const secondLoad = loadGoogleMapsLibraries(env);
    const result = await firstLoad;

    expect(secondLoad).toBe(firstLoad);
    expect(browserDocument.head.appendChild).toHaveBeenCalledOnce();
    expect(nativeImportLibrary.mock.calls.map(([name]) => name)).toEqual(['maps', 'marker']);
    expect(result.mapId).toBe('test-map-id');

    const authFailure = vi.fn();
    onGoogleMapsAuthFailure(authFailure);
    browserWindow.gm_authFailure();
    expect(authFailure).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('rejected the API key')
    }));
  });

  it('rejects server-side calls without touching browser globals', async () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    const { loadGoogleMapsLibraries } = await import('./googleMapsLoader');

    await expect(loadGoogleMapsLibraries({ VITE_GOOGLE_MAPS_API_KEY: 'test', DEV: true }))
      .rejects.toThrow('only be loaded in a browser');
  });

  it('clears a failed bootstrap so a later retry can load the API', async () => {
    const scripts = [];
    const browserWindow = {
      google: { maps: {} },
      setTimeout,
      clearTimeout
    };
    const browserDocument = {
      createElement: () => ({
        remove: vi.fn(),
        src: '',
        onerror: null
      }),
      head: {
        appendChild: (script) => {
          scripts.push(script);
          if (scripts.length === 1) {
            script.onerror();
            return;
          }

          const callbackName = new URL(script.src).searchParams.get('callback').split('.').pop();
          browserWindow.google.maps.importLibrary = async (name) => ({ name });
          browserWindow.google.maps[callbackName]();
        }
      }
    };
    vi.stubGlobal('window', browserWindow);
    vi.stubGlobal('document', browserDocument);

    const { loadGoogleMapsLibraries } = await import('./googleMapsLoader');
    const env = {
      VITE_GOOGLE_MAPS_API_KEY: 'test-key',
      VITE_GOOGLE_MAPS_MAP_ID: 'test-map-id',
      DEV: true
    };
    await expect(loadGoogleMapsLibraries(env)).rejects.toThrow('failed to load');
    await expect(loadGoogleMapsLibraries(env)).resolves.toMatchObject({
      mapId: 'test-map-id'
    });
    expect(scripts).toHaveLength(2);
  });
});
