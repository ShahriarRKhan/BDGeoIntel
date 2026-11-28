import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Popup, Circle, CircleMarker, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Sparkles, Info } from 'lucide-react';
import LocationControls from './LocationControls';
import { DISTRICTS_DATA } from '../data/districtsData';
import { getMetricColor } from '../lib/mapMetrics';
import {
  BANGLADESH_BOUNDS,
  getDistrictCoordinates,
  getMapNavigationTarget,
  resolveBasemapConfig
} from '../lib/mapUtils';

// Custom Map Controller to pan/zoom when a district is selected
function MapController({ selectedDistrict, highlightedDistricts }) {
  const map = useMap();
  const navigationTarget = useMemo(
    () => getMapNavigationTarget(selectedDistrict, highlightedDistricts),
    [selectedDistrict, highlightedDistricts]
  );

  useEffect(() => {
    if (navigationTarget?.type === 'bounds') {
      map.fitBounds(
        L.latLngBounds(navigationTarget.coordinates),
        { padding: [32, 32], maxZoom: 8, duration: 1 }
      );
    } else if (navigationTarget?.type === 'point') {
      map.flyTo(navigationTarget.coordinates, navigationTarget.zoom, { duration: 1.2 });
    }

  }, [navigationTarget, map]);

  return null;
}

function ResetViewButton() {
  const map = useMap();

  return (
    <button
      type="button"
      onClick={() => map.fitBounds(BANGLADESH_BOUNDS, { padding: [24, 24], maxZoom: 7 })}
      aria-label="Reset map to Bangladesh"
      title="Reset map to Bangladesh"
      className="absolute top-16 left-4 z-20 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg hover:bg-slate-800"
    >
      Reset view
    </button>
  );
}

export default function MapView({
  districts,
  selectedDistrict,
  onSelectDistrict,
  highlightedIds = [],
  activeLayer = 'standard',
  currentLocation,
  locationStatus,
  isLocationTracking,
  locationError,
  isGeolocationSupported,
  onStartLocationTracking,
  onStopLocationTracking,
  locationGroup,
  locationUserId,
  onOpenSharing
}) {
  const bangladeshCenter = [23.85, 90.25];
  const [hasTileError, setHasTileError] = useState(false);
  const [tileLayerRevision, setTileLayerRevision] = useState(0);
  const { tileUrl, tileAttribution } = resolveBasemapConfig(
    import.meta.env.VITE_TILE_URL,
    import.meta.env.VITE_TILE_ATTRIBUTION
  );
  const mappableDistricts = useMemo(
    () => districts.filter((district) => getDistrictCoordinates(district)),
    [districts]
  );
  const highlightedDistricts = useMemo(
    () => mappableDistricts.filter((district) => highlightedIds.includes(district.id)),
    [mappableDistricts, highlightedIds]
  );

  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden">
      <MapContainer
        center={bangladeshCenter}
        zoom={7}
        minZoom={6}
        maxZoom={12}
        className="w-full h-full z-10"
        zoomControl={false}
      >
        <MapController
          selectedDistrict={selectedDistrict}
          highlightedDistricts={highlightedDistricts}
        />
        <ResetViewButton />
        <LocationControls
          position={currentLocation}
          status={locationStatus}
          isTracking={isLocationTracking}
          error={locationError}
          isSupported={isGeolocationSupported}
          onStartTracking={onStartLocationTracking}
          onStopTracking={onStopLocationTracking}
          onOpenSharing={onOpenSharing}
        />

        <TileLayer
          key={tileLayerRevision}
          attribution={tileAttribution}
          url={tileUrl}
          maxZoom={19}
          eventHandlers={{
            tileerror: () => setHasTileError(true)
          }}
        />
        {mappableDistricts.map((district) => {
          const isSelected = selectedDistrict?.id === district.id;
          const isAiHighlighted = highlightedIds.includes(district.id);
          const color = getMetricColor(district, activeLayer);

          return (
            <React.Fragment key={district.id}>
              {/* Outer pulsing circle for AI highlighted or selected items */}
              {(isAiHighlighted || isSelected) && (
                <CircleMarker
                  center={district.coords}
                  radius={isSelected ? 26 : 22}
                  pathOptions={{
                    color: isAiHighlighted ? '#818cf8' : '#34d399',
                    weight: 2,
                    fillColor: isAiHighlighted ? '#6366f1' : '#10b981',
                    fillOpacity: 0.25,
                    dashArray: isAiHighlighted ? '4, 4' : null
                  }}
                />
              )}

              {/* Main District Point Marker */}
              <CircleMarker
                center={district.coords}
                radius={isSelected ? 14 : isAiHighlighted ? 12 : 9}
                eventHandlers={{
                  click: () => onSelectDistrict(district)
                }}
                pathOptions={{
                  color: isSelected ? '#ffffff' : color,
                  weight: isSelected ? 3 : 1.5,
                  fillColor: color,
                  fillOpacity: 0.85
                }}
              >
                <Popup className="custom-popup">
                  <div className="p-1 min-w-[190px]">
                    <div className="flex items-center justify-between border-b border-slate-700 pb-1.5 mb-1.5">
                      <div>
                        <h4 className="font-bold text-white text-sm">
                          {district.name} ({district.bnName})
                        </h4>
                        <span className="text-[10px] text-emerald-400 font-medium">
                          {district.division} Division
                        </span>
                      </div>
                      {isAiHighlighted && (
                        <span className="text-[9px] bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" /> AI Target
                        </span>
                      )}
                    </div>

                    <div className="text-xs space-y-1 text-slate-300">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Population:</span>
                        <span className="font-semibold text-slate-100">
                          {(district.population / 1000000).toFixed(2)}M
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Literacy:</span>
                        <span className="font-semibold text-slate-100">{district.literacyRate}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Density:</span>
                        <span className="font-semibold text-slate-100">{district.densityKm2}/km²</span>
                      </div>
                    </div>

                      <button
                      onClick={() => onSelectDistrict(district)}
                      className="mt-2.5 w-full bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs py-1.5 rounded transition"
                      >
                      Open district profile
                    </button>
                  </div>
                </Popup>
              </CircleMarker>
            </React.Fragment>
          );
        })}
        {currentLocation && (
          <>
            {Number.isFinite(currentLocation.accuracy) && currentLocation.accuracy > 0 && (
              <Circle
                center={[currentLocation.latitude, currentLocation.longitude]}
                radius={currentLocation.accuracy}
                pathOptions={{ color: '#22d3ee', weight: 1, fillColor: '#22d3ee', fillOpacity: 0.12 }}
              />
            )}
            <CircleMarker
              center={[currentLocation.latitude, currentLocation.longitude]}
              radius={9}
              pathOptions={{ color: '#ecfeff', weight: 3, fillColor: '#06b6d4', fillOpacity: 1 }}
            >
              <Popup>
                <div className="text-xs">
                  <strong>My current location</strong>
                  <div>Accuracy: {Number.isFinite(currentLocation.accuracy) ? `±${Math.round(currentLocation.accuracy)} m` : 'unavailable'}</div>
                  <div>Updated: {new Date(currentLocation.lastUpdatedAt).toLocaleTimeString()}</div>
                  <div>Status: {locationStatus === 'stale' ? 'stale' : isLocationTracking ? 'tracking' : 'tracking stopped'}</div>
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}
        {locationGroup?.members
          .filter((member) =>
            member.user_id !== locationUserId &&
            member.sharing &&
            Number.isFinite(member.latitude) &&
            Number.isFinite(member.longitude)
          )
          .map((member) => (
            <CircleMarker
              key={member.user_id}
              center={[member.latitude, member.longitude]}
              radius={8}
              pathOptions={{
                color: '#f8fafc',
                weight: 2,
                fillColor: member.location_status === 'stale' ? '#f59e0b' : '#8b5cf6',
                fillOpacity: 0.95
              }}
            >
              <Popup>
                <div className="text-xs">
                  <strong>{member.display_name}</strong>
                  <div>Status: {member.location_status}</div>
                  {member.location_updated_at && (
                    <div>Updated: {new Date(member.location_updated_at).toLocaleTimeString()}</div>
                  )}
                  {Number.isFinite(member.accuracy) && (
                    <div>Accuracy: ±{Math.round(member.accuracy)} m</div>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          ))}
      </MapContainer>

      {hasTileError && (
        <div role="status" className="absolute top-16 right-4 z-20 flex max-w-sm items-center gap-3 rounded-lg border border-amber-500/40 bg-slate-900/95 px-3 py-2 text-xs text-amber-100 shadow-lg">
          <span>Some basemap tiles failed. District points remain interactive.</span>
          <button
            type="button"
            onClick={() => {
              setHasTileError(false);
              setTileLayerRevision((revision) => revision + 1);
            }}
            className="shrink-0 underline underline-offset-2"
          >
            Retry tiles
          </button>
        </div>
      )}

      {/* Floating Map Legend & Overlay Indicators */}
      <div className="absolute bottom-6 left-6 z-20 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-xl p-3.5 shadow-2xl max-w-xs pointer-events-auto">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200 mb-2">
          <Info className="w-3.5 h-3.5 text-emerald-400" />
          <span>Active Layer: <strong className="capitalize text-emerald-400">{activeLayer}</strong></span>
        </div>

        {activeLayer === 'standard' && (
          <div className="text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block"></span>
              <span>Administrative District Points</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-indigo-500 border border-indigo-300 inline-block animate-pulse"></span>
              <span>Chat-referenced districts</span>
            </div>
          </div>
        )}

        {activeLayer === 'population' && (
          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-red-500"></span> Extremely High (&gt;5,000/km²)</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-orange-500"></span> High (&gt;1,500/km²)</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-yellow-500"></span> Moderate (&gt;1,000/km²)</span>
            </div>
            <div className="flex items-center justify-between text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded bg-emerald-500"></span> Low / Rural Density</span>
            </div>
          </div>
        )}

        {activeLayer === 'literacy' && (
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-cyan-500"></span> &ge; 80% (High Literacy)</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-blue-500"></span> 75% - 79%</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-purple-500"></span> 70% - 74%</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-pink-500"></span> &lt; 70%</div>
          </div>
        )}

        {activeLayer === 'forest' && (
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-slate-500"></span> No data</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-emerald-600"></span> &gt; 30% Forest Coverage</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-emerald-500"></span> 15% - 30%</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-lime-500"></span> 5% - 15%</div>
            <div className="flex items-center gap-1.5 text-slate-400"><span className="w-2.5 h-2.5 rounded bg-amber-500"></span> Low Tree Canopy</div>
          </div>
        )}
      </div>

      {/* Bangladesh Overview Badge */}
      <div className="absolute top-4 left-4 z-20 bg-slate-900/85 backdrop-blur-md border border-slate-800 rounded-xl px-3.5 py-2 text-xs flex items-center gap-3">
        <div>
          <span className="text-slate-400 block text-[10px]">DATASET SIZE</span>
          <span className="font-bold text-white">{DISTRICTS_DATA.length} district records</span>
        </div>
        <div className="w-[1px] h-6 bg-slate-700"></div>
        <div>
          <span className="text-slate-400 block text-[10px]">ACTIVE VIEW</span>
          <span className="font-semibold text-emerald-400">
            {mappableDistricts.length === 0 ? 'No mappable districts' : `${mappableDistricts.length} Visible`}
          </span>
        </div>
      </div>
    </div>
  );
}