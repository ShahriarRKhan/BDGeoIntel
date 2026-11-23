import { describe, expect, it } from 'vitest';
import {
  BANGLADESH_BOUNDS,
  DEFAULT_TILE_ATTRIBUTION,
  DEFAULT_TILE_URL,
  getDistrictCoordinates,
  getMapNavigationTarget,
  resolveBasemapConfig
} from './mapUtils';

describe('resolveBasemapConfig', () => {
  it('uses the keyless default URL and matching OSM attribution when unset', () => {
    expect(resolveBasemapConfig(undefined, '')).toEqual({
      tileUrl: DEFAULT_TILE_URL,
      tileAttribution: DEFAULT_TILE_ATTRIBUTION
    });
  });

  it('accepts configured URL and attribution', () => {
    expect(resolveBasemapConfig(' https://tiles.example/{z}/{x}/{y}.png ', ' Example tiles ')).toEqual({
      tileUrl: 'https://tiles.example/{z}/{x}/{y}.png',
      tileAttribution: 'Example tiles'
    });
  });
});

describe('getDistrictCoordinates', () => {
  it.each([
    undefined,
    null,
    [],
    [24],
    [Number.NaN, 90],
    [24, Infinity],
    [91, 90],
    [24, 181]
  ])('rejects invalid coordinates %s', (coords) => {
    expect(getDistrictCoordinates({ coords })).toBeNull();
  });

  it('keeps valid latitude and longitude coordinates', () => {
    expect(getDistrictCoordinates({ coords: [23.8, 90.4] })).toEqual([23.8, 90.4]);
  });
});

describe('getMapNavigationTarget', () => {
  it('uses one highlighted district before the current selection', () => {
    expect(getMapNavigationTarget(
      { id: 'dhaka', coords: [23.8, 90.4] },
      [{ id: 'sylhet', coords: [24.9, 91.9] }]
    )).toEqual({ type: 'point', coordinates: [24.9, 91.9], zoom: 8 });
  });

  it('returns combined coordinates for multiple highlighted districts', () => {
    expect(getMapNavigationTarget(
      { id: 'dhaka', coords: [23.8, 90.4] },
      [
        { id: 'dhaka', coords: [23.8, 90.4] },
        { id: 'sylhet', coords: [24.9, 91.9] },
        { id: 'invalid', coords: [Number.NaN, 91] }
      ]
    )).toEqual({
      type: 'bounds',
      coordinates: [[23.8, 90.4], [24.9, 91.9]]
    });
  });

  it('falls back to a valid selected district when there are no usable highlights', () => {
    expect(getMapNavigationTarget(
      { id: 'dhaka', coords: [23.8, 90.4] },
      [{ id: 'invalid', coords: [Number.NaN, 91] }]
    )).toEqual({ type: 'point', coordinates: [23.8, 90.4], zoom: 9 });
  });

  it('does nothing for empty or invalid selection state', () => {
    expect(getMapNavigationTarget(null, [])).toBeNull();
    expect(getMapNavigationTarget({ id: 'invalid', coords: null }, [])).toBeNull();
  });
});

describe('Bangladesh reset bounds', () => {
  it('defines a country-wide latitude/longitude extent', () => {
    expect(BANGLADESH_BOUNDS).toEqual([[20.5, 88.0], [26.7, 92.8]]);
  });
});