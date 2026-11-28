import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, LocateFixed, Layers, MapPin, RotateCcw } from 'lucide-react';
import { GOOGLE_MAPS_CONFIG } from '../lib/googleMapsConfig';
import { loadGoogleMapsLibraries, onGoogleMapsAuthFailure } from '../lib/googleMapsLoader';
import { createGoogleMapController } from '../lib/googleMapController';

const BASEMAP_OPTIONS = [
  { id: 'roadmap', label: 'Roadmap' },
  { id: 'satellite', label: 'Satellite' },
  { id: 'terrain', label: 'Terrain' },
  { id: 'hybrid', label: 'Hybrid' }
];

export default function GoogleMapView({ onBack, onControllerReady, onOpenLocation }) {
  const mapElementRef = useRef(null);
  const controllerRef = useRef(null);
  const onControllerReadyRef = useRef(onControllerReady);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [mapStatus, setMapStatus] = useState('loading');
  const [errorMessage, setErrorMessage] = useState('');
  const [activeBasemap, setActiveBasemap] = useState('roadmap');

  onControllerReadyRef.current = onControllerReady;

  useEffect(() => {
    let isCurrent = true;

    const unsubscribeAuthFailure = onGoogleMapsAuthFailure((error) => {
      if (!isCurrent) return;
      setErrorMessage(error.message);
      setMapStatus('error');
    });
    setMapStatus('loading');
    setErrorMessage('');
    loadGoogleMapsLibraries(import.meta.env)
      .then(({ maps, marker, mapId }) => {
        if (!isCurrent || !mapElementRef.current || controllerRef.current) return;

        const map = new maps.Map(mapElementRef.current, {
          center: GOOGLE_MAPS_CONFIG.center,
          zoom: GOOGLE_MAPS_CONFIG.zoom,
          minZoom: GOOGLE_MAPS_CONFIG.minZoom,
          restriction: GOOGLE_MAPS_CONFIG.restriction,
          mapId,
          mapTypeId: 'roadmap',
          disableDefaultUI: false,
          zoomControl: true,
          fullscreenControl: true,
          streetViewControl: false
        });
        const controller = createGoogleMapController({
          map,
          AdvancedMarkerElement: marker.AdvancedMarkerElement,
          InfoWindow: maps.InfoWindow,
          LatLngBounds: maps.LatLngBounds,
          mapsEvent: maps.event
        });
        controllerRef.current = controller;
        onControllerReadyRef.current?.(controller);
        setMapStatus('ready');
      })
      .catch((error) => {
        if (!isCurrent) return;
        setErrorMessage(error instanceof Error ? error.message : 'Google Maps could not be loaded.');
        setMapStatus('error');
      });

    return () => {
      isCurrent = false;
      unsubscribeAuthFailure();
      controllerRef.current?.destroy();
      controllerRef.current = null;
      onControllerReadyRef.current?.(null);
    };
  }, [loadAttempt]);

  const changeBasemap = (layer) => {
    try {
      controllerRef.current?.setLayer(layer);
      setActiveBasemap(layer);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The basemap could not be changed.');
    }
  };

  const resetMap = () => {
    try {
      controllerRef.current?.fitBounds(GOOGLE_MAPS_CONFIG.restriction.latLngBounds, 32);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The map view could not be reset.');
    }
  };

  return (
    <main className="relative h-dvh min-h-[360px] w-full overflow-hidden bg-slate-950">
      <div
        ref={mapElementRef}
        className="absolute inset-0"
        aria-label="Google map of Bangladesh"
        role="application"
      />

      <header className="absolute left-3 right-3 top-3 z-10 flex flex-wrap items-center justify-between gap-2 sm:left-5 sm:right-5 sm:top-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-sm font-semibold text-slate-100 shadow-lg hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to overview</span>
        </button>

        <nav
          aria-label="Map basemap"
          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/95 p-1 shadow-lg"
        >
          <span className="hidden items-center gap-1 px-2 text-xs text-slate-300 sm:inline-flex">
            <Layers className="h-4 w-4" aria-hidden="true" />
            Basemap
          </span>
          {BASEMAP_OPTIONS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => changeBasemap(id)}
              disabled={mapStatus !== 'ready'}
              aria-pressed={activeBasemap === id}
              className={`min-h-9 rounded-md px-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-400 sm:px-3 ${
                activeBasemap === id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {label}
            </button>
          ))}
        </nav>
        {onOpenLocation && (
          <button
            type="button"
            onClick={onOpenLocation}
            aria-label="Open live location sharing"
            title="Live location sharing"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-cyan-500/40 bg-slate-950/95 px-3 py-2 text-xs font-semibold text-cyan-200 shadow-lg hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-cyan-400"
          >
            <LocateFixed className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Live location</span>
          </button>
        )}
      </header>

      {mapStatus === 'loading' && (
        <div role="status" className="absolute inset-0 z-[5] grid place-items-center bg-slate-900/90 p-6 text-center">
          <div className="space-y-3">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
            <p className="text-sm text-slate-200">Loading the Bangladesh map…</p>
          </div>
        </div>
      )}

      {mapStatus === 'error' && (
        <section
          role="alert"
          className="absolute left-1/2 top-1/2 z-20 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-rose-500/50 bg-slate-950 p-5 text-slate-100 shadow-2xl"
        >
          <div className="mb-3 flex items-center gap-2 font-semibold text-rose-200">
            <MapPin className="h-5 w-5" aria-hidden="true" />
            Map unavailable
          </div>
          <p className="text-sm leading-relaxed text-slate-300">{errorMessage}</p>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-300"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Retry map
          </button>
        </section>
      )}

      {mapStatus === 'ready' && (
        <button
          type="button"
          onClick={resetMap}
          className="absolute bottom-5 left-3 z-10 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-sm font-medium text-slate-100 shadow-lg hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 sm:left-5"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          Reset to Bangladesh
        </button>
      )}
    </main>
  );
}
