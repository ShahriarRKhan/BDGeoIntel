import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGeolocationTracker,
  getDistanceMeters,
  getGeolocationErrorMessage,
  shouldPublishLocation
} from './geolocationTracker';

function createMockGeolocation() {
  const geolocation = {
    watchPosition: vi.fn(),
    clearWatch: vi.fn()
  };
  let successHandler;
  let errorHandler;
  geolocation.watchPosition.mockImplementation((onSuccess, onError) => {
    successHandler = onSuccess;
    errorHandler = onError;
    return 17;
  });

  return {
    geolocation,
    sendPosition: (latitude = 23.8, longitude = 90.4, accuracy = 12) =>
      successHandler({ coords: { latitude, longitude, accuracy } }),
    sendError: (code) => errorHandler({ code })
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('createGeolocationTracker', () => {
  it('starts only when requested and does not create duplicate watchers', () => {
    const { geolocation } = createMockGeolocation();
    const onStatus = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onStatus });

    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expect(tracker.start()).toBe(true);
    expect(tracker.start()).toBe(false);
    expect(geolocation.watchPosition).toHaveBeenCalledTimes(1);
    expect(geolocation.watchPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
      maximumAge: 5000
    });
    expect(onStatus).toHaveBeenCalledWith('requesting', true);
  });

  it('publishes a valid position with accuracy and a timestamp', () => {
    vi.useFakeTimers();
    const { geolocation, sendPosition } = createMockGeolocation();
    const onPosition = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onPosition });

    tracker.start();
    sendPosition(24.1, 91.2, 8.4);

    expect(onPosition).toHaveBeenCalledWith({
      latitude: 24.1,
      longitude: 91.2,
      accuracy: 8.4,
      lastUpdatedAt: Date.now()
    });
    tracker.stop();
  });

  it('throttles small rapid updates but accepts meaningful movement', () => {
    const first = { latitude: 23.8, longitude: 90.4, lastUpdatedAt: 1000 };
    const nearby = { latitude: 23.800001, longitude: 90.400001, lastUpdatedAt: 1500 };
    const moved = { latitude: 23.801, longitude: 90.401, lastUpdatedAt: 1500 };

    expect(shouldPublishLocation(null, first)).toBe(true);
    expect(getDistanceMeters(first, nearby)).toBeLessThan(5);
    expect(shouldPublishLocation(first, nearby)).toBe(false);
    expect(shouldPublishLocation(first, moved)).toBe(true);
    expect(shouldPublishLocation(first, { ...nearby, lastUpdatedAt: 3000 })).toBe(true);
  });

  it('clears the watcher on stop and ignores any later callback', () => {
    const { geolocation, sendPosition } = createMockGeolocation();
    const onPosition = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onPosition });

    tracker.start();
    tracker.stop();
    sendPosition();

    expect(geolocation.clearWatch).toHaveBeenCalledWith(17);
    expect(tracker.isActive()).toBe(false);
    expect(onPosition).not.toHaveBeenCalled();
  });

  it('clears the watcher and reports permission denial', () => {
    const { geolocation, sendError } = createMockGeolocation();
    const onError = vi.fn();
    const onStatus = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onError, onStatus });

    tracker.start();
    sendError(1);

    expect(geolocation.clearWatch).toHaveBeenCalledWith(17);
    expect(tracker.isActive()).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('permission was denied'));
    expect(onStatus).toHaveBeenLastCalledWith('error', false);
  });

  it('reports a transient timeout and resumes tracking when a later fix arrives', () => {
    const { geolocation, sendError, sendPosition } = createMockGeolocation();
    const onStatus = vi.fn();
    const onPosition = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onStatus, onPosition });

    tracker.start();
    sendError(3);
    expect(tracker.isActive()).toBe(true);
    sendPosition();

    expect(onPosition).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenLastCalledWith('tracking', true);
    tracker.stop();
  });

  it('marks an old fix stale and clears its timer on stop', () => {
    vi.useFakeTimers();
    const { geolocation, sendPosition } = createMockGeolocation();
    const onStatus = vi.fn();
    const tracker = createGeolocationTracker(geolocation, { onStatus });

    tracker.start();
    sendPosition();
    vi.advanceTimersByTime(30000);

    expect(onStatus).toHaveBeenCalledWith('stale', true);
    tracker.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reports unsupported geolocation without starting a watcher', () => {
    const onError = vi.fn();
    const onStatus = vi.fn();
    const tracker = createGeolocationTracker(null, { onError, onStatus });

    expect(tracker.start()).toBe(false);
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('not supported'));
    expect(onStatus).toHaveBeenLastCalledWith('error', false);
  });

  it('handles a watchPosition exception without leaving tracking active', () => {
    const onError = vi.fn();
    const geolocation = { watchPosition: vi.fn(() => { throw new Error('blocked'); }) };
    const tracker = createGeolocationTracker(geolocation, { onError });

    expect(tracker.start()).toBe(false);
    expect(tracker.isActive()).toBe(false);
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining('cannot provide'));
  });
});

describe('getGeolocationErrorMessage', () => {
  it.each([
    [1, 'permission was denied'],
    [2, 'location is unavailable'],
    [3, 'timed out']
  ])('maps browser error code %i to an actionable message', (code, expectedText) => {
    expect(getGeolocationErrorMessage({ code })).toContain(expectedText);
  });
});