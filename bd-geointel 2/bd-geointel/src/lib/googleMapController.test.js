import { describe, expect, it, vi } from 'vitest';
import { createGoogleMapController, MapControllerError } from './googleMapController';

class LatLngBounds {
  constructor(southWest, northEast) {
    this.southWest = southWest;
    this.northEast = northEast;
  }
}

function createController() {
  const map = {
    data: { revertStyle: vi.fn() },
    fitBounds: vi.fn(),
    setMapTypeId: vi.fn()
  };
  const markers = [];
  class AdvancedMarkerElement {
    constructor(options) {
      Object.assign(this, options);
      markers.push(this);
    }
  }
  class InfoWindow {
    constructor() {
      return popup;
    }
  }
  const popup = {
    close: vi.fn(),
    open: vi.fn(),
    setContent: vi.fn(),
    setPosition: vi.fn()
  };
  const controller = createGoogleMapController({
    map,
    AdvancedMarkerElement,
    InfoWindow,
    LatLngBounds,
    mapsEvent: { clearInstanceListeners: vi.fn() }
  });
  return { controller, map, markers, popup };
}

describe('Google map controller', () => {
  it('changes basemaps and fits validated bounds', () => {
    const { controller, map } = createController();

    expect(controller.setLayer('satellite')).toEqual({ ok: true });
    expect(controller.setLayer('terrain')).toEqual({ ok: true });
    expect(map.setMapTypeId).toHaveBeenNthCalledWith(1, 'satellite');
    expect(map.setMapTypeId).toHaveBeenNthCalledWith(2, 'terrain');
    expect(controller.fitBounds({ north: 26.7, south: 20.5, east: 92.8, west: 87.9 }, 24))
      .toEqual({ ok: true });
    expect(map.fitBounds).toHaveBeenCalledWith(expect.any(LatLngBounds), 24);
  });

  it('replaces markers by id and clear removes markers and resets overlays', () => {
    const { controller, map, markers, popup } = createController();
    controller.addMarker({ id: 'dhaka', position: { lat: 23.81, lng: 90.41 }, title: 'Dhaka' });
    controller.addMarker({ id: 'dhaka', position: { lat: 23.82, lng: 90.42 }, title: 'Updated' });
    controller.showInfoWindow({ position: { lat: 23.82, lng: 90.42 }, content: 'Updated location' });

    expect(markers).toHaveLength(2);
    expect(markers[0].map).toBeNull();
    expect(markers[1].map).toBe(map);
    expect(popup.open).toHaveBeenCalledWith({ map, shouldFocus: false });
    expect(controller.clear()).toEqual({ ok: true });
    expect(markers[1].map).toBeNull();
    expect(popup.close).toHaveBeenCalledOnce();
    expect(map.data.revertStyle).toHaveBeenCalledOnce();
  });

  it('rejects invalid markers, layers, and bounds with typed errors', () => {
    const { controller } = createController();

    expect(() => controller.addMarker({ id: 'bad', position: { lat: 91, lng: 90 } }))
      .toThrow(MapControllerError);
    expect(() => controller.setLayer('night'))
      .toThrow(MapControllerError);
    expect(() => controller.fitBounds({ north: 20, south: 25, east: 90, west: 89 }))
      .toThrow(MapControllerError);
  });

  it('reports the current map view boundary stub and destroys cleanly', () => {
    const { controller, map, markers } = createController();
    controller.addMarker({ id: 'one', position: { lat: 24, lng: 90 } });
    expect(controller.showBoundary('district', 'Dhaka')).toMatchObject({
      ok: false,
      error: { code: 'BOUNDARIES_NOT_IMPLEMENTED' }
    });

    controller.destroy();
    expect(markers[0].map).toBeNull();
    expect(map.data.revertStyle).toHaveBeenCalledOnce();
    expect(() => controller.setLayer('roadmap')).toThrow(MapControllerError);
  });
});
