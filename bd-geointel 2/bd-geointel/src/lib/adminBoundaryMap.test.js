import { gunzipSync, gzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import {
  createUpazilaDataLoader,
  fetchGzipJson,
  filterUpazilaFeatures,
  getAdminBoundaryStyle,
  getPointOnFeature,
  isFullDetailZoom,
  isPointOnFeatureSurface,
  normalizeBoundaryName,
  parseBoundaryUrlState,
  readBoundaryMode,
  serializeBoundaryUrlState,
  writeBoundaryMode
} from './adminBoundaryMap';
import { DISTRICT_MAP_MAX_ZOOM, DIVISION_COLORS } from './districtMap';

const upazila = (featureId, name, districtCode = '3', districtName = 'Bogura') => ({
  type: 'Feature',
  id: featureId,
  properties: {
    feature_id: featureId,
    upazila_code: featureId.slice(-3),
    name_en: name,
    name_bn: null,
    district_code: districtCode,
    district_name: districtName,
    division_name: 'Rajshahi'
  },
  geometry: {
    type: 'Polygon',
    coordinates: [[[0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4], [0, 0]]]
  }
});

describe('upazila boundary data helpers', () => {
  it('filters upazilas by their parent district and normalized search query', () => {
    const features = [
      upazila('3:001:alpha', 'Alpha'),
      upazila('3:002:beta', 'Beta'),
      upazila('4:001:gamma', 'Gamma', '4', 'Dhaka')
    ];

    expect(filterUpazilaFeatures(features, { districtCode: '3' })).toHaveLength(2);
    expect(filterUpazilaFeatures(features, { query: 'Bogura' })).toHaveLength(2);
    expect(filterUpazilaFeatures(features, { query: 'Gamma' })).toHaveLength(1);
    expect(filterUpazilaFeatures(features, { districtCode: '4', query: 'Beta' })).toHaveLength(0);
  });

  it('normalizes common district spelling variants without changing source names', () => {
    expect(normalizeBoundaryName('  Chittagong ')).toBe('chattogram');
    expect(normalizeBoundaryName('Bogra')).toBe('bogura');
    expect(normalizeBoundaryName('Cumilla')).toBe(normalizeBoundaryName('Comilla'));
  });

  it('uses the same exact-zero zoom cutoff and switches full detail at zoom 10', () => {
    const feature = upazila('3:001:alpha', 'Alpha');
    expect(getAdminBoundaryStyle(feature, 'upazila', { zoom: 7 }).fillOpacity).toBe(0.55);
    expect(getAdminBoundaryStyle(feature, 'upazila', { zoom: 9.5 }).fillOpacity).toBeCloseTo(0.225);
    expect(getAdminBoundaryStyle(feature, 'upazila', { zoom: 12 }).fillOpacity).toBe(0);
    expect(getAdminBoundaryStyle(feature, 'upazila', {
      zoom: DISTRICT_MAP_MAX_ZOOM,
      fillMode: 'low'
    }).fillOpacity).toBe(0);
    expect(getAdminBoundaryStyle(feature, 'upazila', { zoom: 7 }).fillColor)
      .not.toBe(DIVISION_COLORS.Rajshahi);
    expect(getAdminBoundaryStyle(feature, 'upazila', {
      zoom: 12,
      isHovered: true
    })).toMatchObject({ weight: 2, fillOpacity: 0.25 });
    expect(getAdminBoundaryStyle(feature, 'upazila', {
      zoom: 12,
      isSelected: true
    })).toMatchObject({ weight: 2.75, fillOpacity: 0 });
    expect(isFullDetailZoom(9.5)).toBe(false);
    expect(isFullDetailZoom(10)).toBe(true);
  });

  it('chooses a point on the surface for a concave polygon', () => {
    const feature = upazila('3:001:alpha', 'Concave');
    const point = getPointOnFeature(feature);
    expect(point).not.toBeNull();
    expect(isPointOnFeatureSurface(point, feature)).toBe(true);
  });

  it('keeps the DRIP Shibganj feature selectable with a point on its surface', async () => {
    const bytes = await readFile(new URL('../../public/data/upazilas/5010.simplified.json.gz', import.meta.url));
    const collection = JSON.parse(gunzipSync(bytes));
    const feature = collection.features.find(({ properties }) => properties.name_en === 'Shibganj');
    expect(feature).toBeDefined();
    const point = getPointOnFeature(feature);
    expect(point).not.toBeNull();
    expect(isPointOnFeatureSurface(point, feature)).toBe(true);
  });

  it('parses and serializes shareable boundary state while preserving other query keys', () => {
    expect(parseBoundaryUrlState('?boundary=upazila&district=301&upazila=301:01:name'))
      .toEqual({
        boundary: 'upazila',
        district: '301',
        upazila: '301:01:name'
      });
    expect(parseBoundaryUrlState('?boundary=invalid&keep=1')).toEqual({
      boundary: 'district',
      district: 'all',
      upazila: ''
    });
    expect(serializeBoundaryUrlState('?keep=1&district=old', {
      boundary: 'upazila',
      district: '301',
      upazila: '301:01:name'
    })).toBe('?keep=1&district=301&boundary=upazila&upazila=301%3A01%3Aname');
    expect(serializeBoundaryUrlState('?boundary=upazila&district=3', {
      boundary: 'district',
      district: 'all',
      upazila: null
    })).toBe('?boundary=district');
  });

  it('persists boundary mode and returns storage errors to the caller', () => {
    const values = new Map();
    const storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value)
    };
    expect(readBoundaryMode(storage)).toEqual({ mode: 'district', error: null });
    expect(writeBoundaryMode(storage, 'upazila')).toBeNull();
    expect(readBoundaryMode(storage)).toEqual({ mode: 'upazila', error: null });

    const error = new Error('storage unavailable');
    expect(readBoundaryMode({ getItem: () => { throw error; } }))
      .toEqual({ mode: 'district', error });
  });

  it('loads and caches only requested compressed detail shards', async () => {
    const manifest = {
      featureCount: 1,
      districts: [{ district_code: '3' }]
    };
    const features = [upazila('3:001:alpha', 'Alpha')];
    const collection = { type: 'FeatureCollection', features };
    const payloads = new Map([
      ['/assets/manifest.json.gz', manifest],
      ['/assets/3.simplified.json.gz', collection],
      ['/assets/3.full.json.gz', collection]
    ]);
    const fetchImpl = vi.fn(async (url) => {
      const payload = payloads.get(url);
      if (!payload) return new Response('', { status: 404 });
      const bytes = gzipSync(Buffer.from(JSON.stringify(payload)));
      return new Response(new Blob([bytes]).stream(), { status: 200 });
    });
    const loader = createUpazilaDataLoader(fetchImpl, '/assets/');

    await loader.getManifest();
    expect(await loader.getDistrict('3', 'simplified')).toEqual(features);
    await loader.getDistrict('3', 'simplified');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await loader.getDistrict('3', 'full');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      '/assets/manifest.json.gz',
      '/assets/3.simplified.json.gz',
      '/assets/3.full.json.gz'
    ]);
  });

  it('uses the browser-decoded body when the static host advertises gzip encoding', async () => {
    const response = new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-encoding': 'gzip' }
    });
    await expect(fetchGzipJson('/encoded.json.gz', async () => response))
      .resolves.toEqual({ ok: true });
  });
});
