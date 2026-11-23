import { GOOGLE_MAPS_CONFIG, getGoogleMapsCredentials } from './googleMapsConfig';

let librariesPromise;
let bootstrapSequence = 0;
let authenticationError = null;
let previousAuthFailureHandler = null;
const authFailureListeners = new Set();

function handleAuthFailure() {
  authenticationError = new Error(
    'Google Maps rejected the API key. Verify that the key is active, billing is enabled, and this site is allowed by its HTTP referrer and API restrictions.'
  );
  authFailureListeners.forEach((listener) => listener(authenticationError));
  previousAuthFailureHandler?.();
}

export function onGoogleMapsAuthFailure(listener) {
  if (authenticationError) {
    listener(authenticationError);
    return () => {};
  }
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

function loadGoogleMapsLibraries(environment) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Google Maps can only be loaded in a browser.'));
  }

  let credentials;
  try {
    credentials = getGoogleMapsCredentials(environment);
  } catch (error) {
    return Promise.reject(error);
  }

  if (authenticationError) return Promise.reject(authenticationError);
  if (librariesPromise) return librariesPromise;

  const maps = (window.google ||= {}).maps ||= {};
  if (maps.importLibrary) {
    return Promise.reject(new Error(
      'Google Maps was initialized outside BD GeoIntel. Remove the other Maps loader to avoid conflicting configuration.'
    ));
  }

  const sequence = ++bootstrapSequence;
  const callbackName = `__bdGeoIntelMapsReady${sequence}`;
  const script = document.createElement('script');
  const params = new URLSearchParams({
    key: credentials.apiKey,
    v: GOOGLE_MAPS_CONFIG.channel,
    region: GOOGLE_MAPS_CONFIG.region,
    language: GOOGLE_MAPS_CONFIG.language,
    loading: 'async',
    callback: `google.maps.${callbackName}`
  });
  let timeoutId;
  if (!window.gm_authFailure || window.gm_authFailure === handleAuthFailure) {
    window.gm_authFailure = handleAuthFailure;
  } else {
    previousAuthFailureHandler = window.gm_authFailure;
    window.gm_authFailure = handleAuthFailure;
  }

  const bootstrapPromise = new Promise((resolve, reject) => {
    maps[callbackName] = () => {
      window.clearTimeout(timeoutId);
      resolve();
    };
    maps.importLibrary = (library, ...args) => {
      return bootstrapPromise.then(() => maps.importLibrary(library, ...args));
    };
    script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.onerror = () => reject(new Error(
      'Google Maps failed to load. Check the API key, API restrictions, network connection, and content blockers.'
    ));
    timeoutId = window.setTimeout(() => reject(new Error(
      'Google Maps did not respond in time. Check your connection or try loading the map again.'
    )), GOOGLE_MAPS_CONFIG.loadTimeoutMs);
    document.head.appendChild(script);
  });

  librariesPromise = Promise.all([
    maps.importLibrary('maps'),
    maps.importLibrary('marker')
  ]).then(([mapsLibrary, markerLibrary]) => ({
    maps: mapsLibrary,
    marker: markerLibrary,
    mapId: credentials.mapId
  })).then((libraries) => {
    if (authenticationError) throw authenticationError;
    return libraries;
  }).catch((error) => {
    librariesPromise = null;
    window.clearTimeout(timeoutId);
    script.remove();
    delete maps[callbackName];
    if (maps.importLibrary) delete maps.importLibrary;
    throw error;
  });

  return librariesPromise;
}

export { loadGoogleMapsLibraries };
