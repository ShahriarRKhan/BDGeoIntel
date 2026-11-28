import { CircleStop, LocateFixed, MapPin, Users } from 'lucide-react';
import { useMap } from 'react-leaflet';

const STATUS_LABELS = {
  idle: 'Not tracking',
  requesting: 'Waiting for GPS fix',
  tracking: 'Tracking location',
  stale: 'GPS fix is stale',
  error: 'Location unavailable'
};

export default function LocationControls({
  position,
  status,
  isTracking,
  error,
  isSupported,
  onStartTracking,
  onStopTracking,
  onOpenSharing
}) {
  const map = useMap();

  const recenterOnMe = () => {
    if (!position) return;
    map.flyTo(
      [position.latitude, position.longitude],
      Math.min(map.getMaxZoom() || 12, Math.max(map.getZoom(), 11)),
      { duration: 0.8 }
    );
  };

  return (
    <section aria-label="My location" className="absolute top-16 right-4 z-20 w-[min(18rem,calc(100%-2rem))] rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs text-slate-200 shadow-xl backdrop-blur">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold text-white">
          <MapPin className="h-4 w-4 text-cyan-300" />
          My Location
        </h2>
        <span className={`rounded-full px-2 py-1 text-[10px] ${status === 'tracking' ? 'bg-emerald-500/20 text-emerald-300' : status === 'stale' || status === 'error' ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-800 text-slate-300'}`}>
          {STATUS_LABELS[status] || STATUS_LABELS.idle}
        </span>
      </div>

      <div role="status" aria-live="polite" className="mt-2 space-y-1 text-[11px] text-slate-300">
        <p>
          Accuracy: {Number.isFinite(position?.accuracy) ? `±${Math.round(position.accuracy)} m` : 'Data unavailable'}
        </p>
        <p>
          Last update: {position ? new Date(position.lastUpdatedAt).toLocaleTimeString() : 'No GPS fix yet'}
        </p>
      </div>

      {!isSupported && (
        <p className="mt-2 text-[11px] text-amber-200">
          This browser does not support device geolocation.
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-[11px] text-amber-200">{error}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={isTracking ? onStopTracking : onStartTracking}
          disabled={!isSupported || (!isTracking && status === 'requesting')}
          className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-2 font-medium text-cyan-100 hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isTracking ? <CircleStop className="h-3.5 w-3.5" /> : <LocateFixed className="h-3.5 w-3.5" />}
          {isTracking ? 'Stop Tracking' : status === 'requesting' ? 'Starting...' : 'Start Tracking'}
        </button>
        <button
          type="button"
          onClick={recenterOnMe}
          disabled={!position}
          className="rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-2 font-medium text-slate-200 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Recenter on Me
        </button>
        <button
          type="button"
          onClick={onOpenSharing}
          className="flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-2 font-medium text-violet-100 hover:bg-violet-500/25"
        >
          <Users className="h-3.5 w-3.5" />
          Group sharing
        </button>
      </div>
    </section>
  );
}