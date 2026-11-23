import { describe, expect, it } from 'vitest';
import districtBoundaries from '../data/bangladeshDistrictBoundaries.json';
import {
  DISTRICT_DIVISIONS,
  DIVISION_COLORS,
  DIVISION_OUTLINE_COLORS,
  DISTRICT_FILL_STORAGE_KEY,
  DISTRICT_MAP_MAX_ZOOM,
  districtStyleByZoom,
  readDistrictFillMode,
  filterDistrictFeatures,
  getDistrictStyle,
  getDistrictName,
  isValidDistrictBoundaryCollection,
  MAP_BACKGROUNDS,
  writeDistrictFillMode
} from './districtMap';

describe('Bangladesh district boundaries', () => {
  it('contains one valid polygon feature for each of the 64 districts', () => {
    expect(districtBoundaries.features).toHaveLength(64);
    expect(isValidDistrictBoundaryCollection(districtBoundaries)).toBe(true);
    expect(isValidDistrictBoundaryCollection({
      ...districtBoundaries,
      features: districtBoundaries.features.slice(1)
    })).toBe(false);
  });

  describe('zoom-dependent district styles', () => {
    it.each([
      [7, 0.55, 1.5],
      [8, 0.45, 1.5],
      [9, 0.3, 1.5],
      [10, 0.15, 1.5],
      [11, 0.05, 1.5],
      [12, 0, 2],
      [DISTRICT_MAP_MAX_ZOOM, 0, 2]
    ])('uses the expected fill and outline at zoom %s', (zoom, fillOpacity, weight) => {
      expect(getDistrictStyle(zoom, { division: 'Dhaka' })).toMatchObject({
        fillOpacity,
        weight,
        fillColor: DIVISION_COLORS.Dhaka,
        color: DIVISION_OUTLINE_COLORS.Dhaka
      });
    });

    it.each([
      [7.5, 0.5],
      [8.5, 0.375],
      [9.5, 0.225],
      [10.5, 0.1],
      [11.5, 0.025]
    ])('smoothly interpolates fill opacity at zoom %s', (zoom, fillOpacity) => {
      expect(getDistrictStyle(zoom, { division: 'Khulna' }).fillOpacity).toBeCloseTo(fillOpacity);
    });

    it('keeps the zoom table ordered and all normal outlines at least 1.5 pixels', () => {
      expect(districtStyleByZoom.map(({ zoom }) => zoom)).toEqual([7, 8, 9, 10, 11, 12]);
      for (let zoom = 2; zoom <= DISTRICT_MAP_MAX_ZOOM; zoom += 0.25) {
        expect(getDistrictStyle(zoom, { division: 'Sylhet' }).weight).toBeGreaterThanOrEqual(1.5);
      }
      for (let zoom = 12; zoom <= DISTRICT_MAP_MAX_ZOOM; zoom += 0.25) {
        expect(getDistrictStyle(zoom, { division: 'Sylhet' }).fillOpacity).toBe(0);
        expect(getDistrictStyle(zoom, { division: 'Sylhet', fillMode: 'low' }).fillOpacity).toBe(0);
      }
    });

    it('keeps a selected district tinted with a stronger outline at all zooms', () => {
      for (const zoom of [7, 9, 12, 15]) {
        expect(getDistrictStyle(zoom, { division: 'Dhaka', isSelected: true })).toMatchObject({
          fillOpacity: expect.any(Number),
          color: '#0f172a',
          weight: 3
        });
        expect(getDistrictStyle(zoom, { division: 'Dhaka', isSelected: true }).fillOpacity)
          .toBeLessThanOrEqual(0.12);
      }
    });

    it('uses a temporary hover tint and prominent outline unless fill is explicitly off', () => {
      expect(getDistrictStyle(12, { division: 'Rangpur', isHovered: true })).toMatchObject({
        fillOpacity: 0.25,
        weight: 2.5
      });
      expect(getDistrictStyle(12, { division: 'Rangpur', fillMode: 'off', isHovered: true }))
        .toMatchObject({ fillOpacity: 0, weight: 2.5 });
    });

    it('supports a lower-opacity mode and contrasting imagery outlines', () => {
      expect(getDistrictStyle(7, { division: 'Barishal', fillMode: 'low' }).fillOpacity).toBe(0.12);
      expect(getDistrictStyle(7, {
        division: 'Barishal',
        fillMode: 'low',
        isSelected: true
      }).fillOpacity).toBe(0.06);
      expect(getDistrictStyle(12, { division: 'Barishal', fillMode: 'off' }).fillOpacity).toBe(0);
      expect(getDistrictStyle(DISTRICT_MAP_MAX_ZOOM, {
        division: 'Barishal',
        fillMode: 'low'
      }).fillOpacity).toBe(0);
      expect(getDistrictStyle(12, {
        division: 'Barishal',
        backgroundContrast: 'dark'
      }).color).toBe('#ffffff');
      expect(getDistrictStyle(12, {
        division: 'Barishal',
        backgroundContrast: 'dark',
        isSelected: true
      }).color).toBe('#ffffff');
    });
  });

describe('district fill preference persistence', () => {
  it('defaults to Auto when there is no saved mode and preserves valid saved modes', () => {
    const values = new Map();
    const storage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value)
    };

    expect(readDistrictFillMode(storage)).toEqual({ mode: 'auto', error: null });
    expect(writeDistrictFillMode(storage, 'low')).toBeNull();
    expect(values.get(DISTRICT_FILL_STORAGE_KEY)).toBe('low');
    expect(readDistrictFillMode(storage)).toEqual({ mode: 'low', error: null });
  });

  it('falls back to Auto for invalid saved values', () => {
    expect(readDistrictFillMode({ getItem: () => 'unknown' }))
      .toEqual({ mode: 'auto', error: null });
  });

  it('returns storage errors to the caller instead of hiding them', () => {
    const readError = new Error('storage unavailable');
    const writeError = new Error('quota exceeded');
    expect(readDistrictFillMode({ getItem: () => { throw readError; } }))
      .toEqual({ mode: 'auto', error: readError });
    expect(writeDistrictFillMode({ setItem: () => { throw writeError; } }, 'off'))
      .toBe(writeError);
  });
});

  it('covers all eight divisions and filters by division and district code', () => {
    expect([...new Set(districtBoundaries.features.map(({ properties }) => properties.div_name))].sort())
      .toEqual([...DISTRICT_DIVISIONS].sort());

    const chattogramDistricts = filterDistrictFeatures({
      features: districtBoundaries.features,
      division: 'Chattogram'
    });
    expect(chattogramDistricts.length).toBeGreaterThan(0);
    expect(chattogramDistricts.every(({ properties }) =>
      properties.div_name === 'Chattogram'
    )).toBe(true);
    expect(filterDistrictFeatures({
      features: districtBoundaries.features,
      districtCode: chattogramDistricts[0].properties.dist_code
    }))
      .toEqual([chattogramDistricts[0]]);
  });

  it('searches normalized names and common district-name variants', () => {
    const search = (query) => filterDistrictFeatures({ features: districtBoundaries.features, query });
    expect(search('  CHITTAGONG ').map(getDistrictName))
      .toContain('Chattogram');
    expect(search('Brahmanbaria').map(getDistrictName))
      .toContain('Brahmanbaria');
    expect(search('Coxs Bazar').map(getDistrictName))
      .toContain("Cox's Bazar");
  });

  it('offers usable map backgrounds without requiring a client API key', () => {
    expect(MAP_BACKGROUNDS.map(({ label }) => label)).toEqual([
      'Open Street',
      'ESRI Imagery',
      'ESRI Topographic',
      'None'
    ]);
    expect(MAP_BACKGROUNDS.find(({ id }) => id === 'none')?.tileUrl).toBeNull();
    expect(MAP_BACKGROUNDS.filter(({ tileUrl }) => tileUrl).every(({ tileUrl }) =>
      tileUrl.startsWith('https://')
    )).toBe(true);
  });
});
