const MAP_LAYERS = new Set(['roadmap', 'satellite', 'terrain', 'hybrid']);
const BOUNDARY_TYPES = new Set(['district', 'upazila', 'river']);

export class MapControllerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'MapControllerError';
    this.code = code;
  }
}

/**
 * @typedef {'roadmap' | 'satellite' | 'terrain' | 'hybrid'} BasemapLayer
 * @typedef {{ north: number, south: number, east: number, west: number }} MapBounds
 * @typedef {{ lat: number, lng: number }} MapPosition
 * @typedef {{ id: string, position: MapPosition, title?: string, content?: string | HTMLElement }} MarkerOptions
 * @typedef {{ id: string, remove: () => boolean }} MarkerHandle
 * @typedef {{
 *   setLayer: (layer: BasemapLayer) => { ok: true },
 *   fitBounds: (bounds: MapBounds, padding?: number) => { ok: true },
 *   addMarker: (options: MarkerOptions) => MarkerHandle,
 *   removeMarker: (id: string) => boolean,
 *   showInfoWindow: (options: { position: MapPosition, content: string | HTMLElement }) => { ok: true },
 *   showBoundary: (type: 'district' | 'upazila' | 'river', name?: string) => { ok: false, error: MapControllerError },
 *   clear: () => { ok: true },
 *   destroy: () => void
 * }} GoogleMapController
 */

function isValidPosition(position) {
  return position
    && Number.isFinite(position.lat)
    && position.lat >= -90
    && position.lat <= 90
    && Number.isFinite(position.lng)
    && position.lng >= -180
    && position.lng <= 180;
}

function validateBounds(bounds) {
  const isValid = bounds
    && Number.isFinite(bounds.north)
    && Number.isFinite(bounds.south)
    && Number.isFinite(bounds.east)
    && Number.isFinite(bounds.west)
    && bounds.north <= 90
    && bounds.north > bounds.south
    && bounds.south >= -90
    && bounds.east <= 180
    && bounds.east > bounds.west
    && bounds.west >= -180;

  if (!isValid) {
    throw new MapControllerError('INVALID_BOUNDS', 'Map bounds must be a valid north/south/east/west extent.');
  }
}

/**
 * @param {{
 *   map: object,
 *   AdvancedMarkerElement: new (options: object) => object,
 *   InfoWindow: new () => { close: () => void },
 *   LatLngBounds: new (southWest: MapPosition, northEast: MapPosition) => object,
 *   mapsEvent?: { clearInstanceListeners?: (map: object) => void }
 * }} dependencies
 * @returns {GoogleMapController}
 */
export function createGoogleMapController({
  map,
  AdvancedMarkerElement,
  InfoWindow,
  LatLngBounds,
  mapsEvent
}) {
  const markers = new Map();
  let infoWindow = null;
  let destroyed = false;

  function ensureActive() {
    if (destroyed) {
      throw new MapControllerError('DESTROYED', 'The map controller has been destroyed.');
    }
  }

  return {
    setLayer(layer) {
      ensureActive();
      if (!MAP_LAYERS.has(layer)) {
        throw new MapControllerError('INVALID_LAYER', `Unsupported map layer: ${layer}`);
      }
      try {
        map.setMapTypeId(layer);
      } catch (error) {
        throw new MapControllerError('LAYER_CHANGE_FAILED', error.message);
      }
      return { ok: true };
    },

    fitBounds(bounds, padding = 32) {
      ensureActive();
      validateBounds(bounds);
      try {
        map.fitBounds(new LatLngBounds(
          { lat: bounds.south, lng: bounds.west },
          { lat: bounds.north, lng: bounds.east }
        ), padding);
      } catch (error) {
        throw new MapControllerError('FIT_BOUNDS_FAILED', error.message);
      }
      return { ok: true };
    },

    addMarker({ id, position, title = '', content } = {}) {
      ensureActive();
      if (typeof id !== 'string' || !id.trim()) {
        throw new MapControllerError('INVALID_MARKER_ID', 'Marker id must be a non-empty string.');
      }
      if (!isValidPosition(position)) {
        throw new MapControllerError('INVALID_POSITION', 'Marker position must contain valid latitude and longitude values.');
      }

      let markerContent = content;
      try {
        if (typeof content === 'string') {
          markerContent = document.createElement('div');
          markerContent.textContent = content;
        }

        const marker = new AdvancedMarkerElement({
          map,
          position: { lat: position.lat, lng: position.lng },
          title,
          ...(markerContent ? { content: markerContent } : {})
        });
        this.removeMarker(id);
        markers.set(id, marker);
      } catch (error) {
        if (error instanceof MapControllerError) throw error;
        throw new MapControllerError('ADD_MARKER_FAILED', error.message);
      }

      return {
        id,
        remove: () => this.removeMarker(id)
      };
    },

    removeMarker(id) {
      ensureActive();
      const marker = markers.get(id);
      if (!marker) return false;
      marker.map = null;
      markers.delete(id);
      return true;
    },

    showInfoWindow({ position, content } = {}) {
      ensureActive();
      if (!isValidPosition(position)) {
        throw new MapControllerError('INVALID_POSITION', 'InfoWindow position must contain valid latitude and longitude values.');
      }
      if (typeof content !== 'string' && !(content instanceof HTMLElement)) {
        throw new MapControllerError('INVALID_CONTENT', 'InfoWindow content must be text or an HTML element.');
      }

      try {
        infoWindow ||= new InfoWindow();
        infoWindow.setContent(content);
        infoWindow.setPosition({ lat: position.lat, lng: position.lng });
        infoWindow.open({ map, shouldFocus: false });
      } catch (error) {
        throw new MapControllerError('INFO_WINDOW_FAILED', error.message);
      }
      return { ok: true };
    },

    showBoundary(type, name) {
      ensureActive();
      if (!BOUNDARY_TYPES.has(type)) {
        throw new MapControllerError('INVALID_BOUNDARY_TYPE', `Unsupported boundary type: ${type}`);
      }
      return {
        ok: false,
        error: new MapControllerError(
          'BOUNDARIES_NOT_IMPLEMENTED',
          `Boundary rendering is not part of this map view yet (${type}${name ? `: ${name}` : ''}).`
        )
      };
    },

    clear() {
      ensureActive();
      markers.forEach((marker) => { marker.map = null; });
      markers.clear();
      infoWindow?.close();
      map.data?.revertStyle?.();
      return { ok: true };
    },

    destroy() {
      if (destroyed) return;
      this.clear();
      mapsEvent?.clearInstanceListeners(map);
      destroyed = true;
    }
  };
}
