import { useEffect, useRef, useState } from 'react';
import { createGeolocationTracker } from '../lib/geolocationTracker';

export function useGeolocationTracking() {
  const [position, setPosition] = useState(null);
  const [status, setStatus] = useState('idle');
  const [isTracking, setIsTracking] = useState(false);
  const [error, setError] = useState(null);
  const trackerRef = useRef(null);
  const isSupported = typeof navigator !== 'undefined' && Boolean(navigator.geolocation?.watchPosition);

  const startTracking = () => {
    if (trackerRef.current?.isActive()) return;
    if (!isSupported) {
      setError('Location is not supported by this browser or device.');
      setStatus('error');
      return;
    }

    const tracker = createGeolocationTracker(navigator.geolocation, {
      onPosition: setPosition,
      onStatus: (nextStatus, tracking) => {
        setStatus(nextStatus);
        setIsTracking(tracking);
      },
      onError: setError
    });
    trackerRef.current = tracker;
    tracker.start();
  };

  const stopTracking = () => {
    trackerRef.current?.stop({ notify: false });
    trackerRef.current = null;
    setIsTracking(false);
    setStatus('idle');
    setError(null);
  };

  useEffect(() => () => {
    trackerRef.current?.stop({ notify: false });
    trackerRef.current = null;
  }, []);

  return { position, status, isTracking, error, isSupported, startTracking, stopTracking };
}