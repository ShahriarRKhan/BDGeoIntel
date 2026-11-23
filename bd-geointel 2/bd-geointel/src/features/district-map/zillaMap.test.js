import { describe, expect, it } from 'vitest';
import { findZillaByPoint } from './zillaMap';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const rectangleFeature = (bbs_code, bounds) => ({
  type: 'Feature',
  properties: { bbs_code },
  geometry: {
    type: 'MultiPolygon',
    coordinates: [[[
      [bounds[0], bounds[1]],
      [bounds[2], bounds[1]],
      [bounds[2], bounds[3]],
      [bounds[0], bounds[3]],
      [bounds[0], bounds[1]]
    ]]]
  }
});

describe('findZillaByPoint', () => {
  const geoJson = {
    type: 'FeatureCollection',
    features: [
      rectangleFeature('3026', [90.2, 23.6, 90.5, 24.0]),
      rectangleFeature('2019', [91.0, 23.0, 91.3, 23.3])
    ]
  };

  it('finds a point in a district polygon', () => {
    expect(findZillaByPoint(23.8, 90.35, geoJson)?.properties.bbs_code).toBe('3026');
  });

  it('returns null for a point outside the district polygons', () => {
    expect(findZillaByPoint(20.2, 91.0, geoJson)).toBeNull();
    expect(findZillaByPoint(25.0, 87.5, geoJson)).toBeNull();
  });

  it('locates Savar in Dhaka using the real Bangladesh district polygons', () => {
    const fullGeometryPath = new URL('../../../data/zilla/geo/zilla.full.geojson', import.meta.url);
    const fullGeometry = JSON.parse(readFileSync(fileURLToPath(fullGeometryPath), 'utf8'));
    expect(findZillaByPoint(23.8583, 90.2667, fullGeometry)?.properties.bbs_code).toBe('3026');
    expect(findZillaByPoint(20.0, 90.5, fullGeometry)).toBeNull();
    expect(findZillaByPoint(27.0, 91.0, fullGeometry)).toBeNull();
  });
});
