export const GEOLOCATION_OPTIONS = Object.freeze({
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 15000
});

export const LOCATION_TRACKER_SETTINGS = Object.freeze({
  staleAfterMs: 30000,
  staleCheckIntervalMs: 5000,
  minimumUpdateIntervalMs: 2000,
  minimumMovementMeters: 5
});

const EARTH_RADIUS_METERS = 6371000;

export function getGeolocationErrorMessage(error) {
  if (error?.code === 1) return 'Location permission was denied. Allow location access to start tracking.';
  if (error?.code === 2) return 'Your current location is unavailable. Check device location services and try again.';
  if (error?.code === 3) return 'Getting your location timed out. Keep tracking on to retry or try again.';
  return 'This browser cannot provide your location.';
}

export function getDistanceMeters(first, second) {
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(second.latitude - first.latitude);
  const longitudeDelta = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine = Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDelta / 2) ** 2;

  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function shouldPublishLocation(previous, next, settings = LOCATION_TRACKER_SETTINGS) {
  if (!previous) return true;

  const elapsed = next.lastUpdatedAt - previous.lastUpdatedAt;
  const moved = getDistanceMeters(previous, next);
  return elapsed >= settings.minimumUpdateIntervalMs || moved >= settings.minimumMovementMeters;
}

function isValidCoordinate(value, minimum, maximum) {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

export function createGeolocationTracker(geolocation, callbacks = {}, settings = {}) {
  const configuration = { ...LOCATION_TRACKER_SETTINGS, ...settings };
  const watchOptions = { ...GEOLOCATION_OPTIONS, ...(settings.watchOptions || {}) };
  let active = false;
  let watchId = null;
  let hasWatchId = false;
  let staleTimer = null;
  let latestPosition = null;
  let currentStatus = 'idle';

  const notifyStatus = (status, tracking = active) => {
    currentStatus = status;
    callbacks.onStatus?.(status, tracking);
  };

  const clearResources = () => {
    if (staleTimer !== null) {
      clearInterval(staleTimer);
      staleTimer = null;
    }
    if (hasWatchId) {
      geolocation.clearWatch?.(watchId);
      watchId = null;
      hasWatchId = false;
    }
  };

  const handlePosition = (browserPosition) => {
    if (!active) return;

    const { latitude, longitude, accuracy } = browserPosition?.coords || {};
    if (!isValidCoordinate(latitude, -90, 90) || !isValidCoordinate(longitude, -180, 180)) {
      callbacks.onError?.('The device returned invalid coordinates. Waiting for a valid GPS fix.');
      return;
    }

    const nextPosition = {
      latitude,
      longitude,
      accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
      lastUpdatedAt: Date.now()
    };

    if (!shouldPublishLocation(latestPosition, nextPosition, configuration)) return;

    latestPosition = nextPosition;
    callbacks.onPosition?.(nextPosition);
    callbacks.onError?.(null);
    notifyStatus('tracking', true);
  };

  const handleError = (error) => {
    if (!active) return;

    callbacks.onError?.(getGeolocationErrorMessage(error));
    if (error?.code === 1) {
      active = false;
      clearResources();
      notifyStatus('error', false);
      return;
    }

    notifyStatus('error', true);
  };

  const start = () => {
    if (active) return false;
    if (typeof geolocation?.watchPosition !== 'function') {
      callbacks.onError?.('Location is not supported by this browser or device.');
      notifyStatus('error', false);
      return false;
    }

    active = true;
    callbacks.onError?.(null);
    notifyStatus('requesting', true);

    let newWatchId;
    try {
      newWatchId = geolocation.watchPosition(handlePosition, handleError, watchOptions);
    } catch {
      active = false;
      callbacks.onError?.(getGeolocationErrorMessage());
      notifyStatus('error', false);
      return false;
    }

    if (!active) {
      if (newWatchId !== null && newWatchId !== undefined) geolocation.clearWatch?.(newWatchId);
      return false;
    }

    if (newWatchId !== null && newWatchId !== undefined) {
      watchId = newWatchId;
      hasWatchId = true;
    }

    staleTimer = setInterval(() => {
      if (active && latestPosition && Date.now() - latestPosition.lastUpdatedAt >= configuration.staleAfterMs && currentStatus !== 'stale') {
        notifyStatus('stale', true);
      }
    }, configuration.staleCheckIntervalMs);

    return true;
  };

  const stop = ({ notify = true } = {}) => {
    const wasActive = active;
    active = false;
    clearResources();
    if (notify && (wasActive || currentStatus !== 'idle')) notifyStatus('idle', false);
  };

  return {
    start,
    stop,
    isActive: () => active
  };
}