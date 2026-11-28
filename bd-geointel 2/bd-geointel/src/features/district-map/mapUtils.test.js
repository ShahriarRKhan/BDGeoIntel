import { describe, expect, it, vi } from 'vitest';
import {
  createQuantileScale,
  formatMetricValue,
  getMetricValue,
  getQuantileColor,
  getDistrictLayerStyle,
  getMapTileFailureMessage,
  calculateRank,
  findConflict,
  parseZillaMapUrl,
  toggleSelection,
  writeZillaMapUrl
} from './mapUtils';
import { snapAfterDrag } from './bottomSheetUtils';

describe('district map metric helpers', () => {
  it('creates quantile breaks and maps values to a sequential palette', () => {
    const scale = createQuantileScale([1, 2, 3, 4, 5, 6], 5);

    expect(scale.count).toBe(6);
    expect(scale.breaks).toHaveLength(4);
    expect(getQuantileColor(1, scale)).toBe(scale.colors[0]);
    expect(getQuantileColor(6, scale)).toBe(scale.colors.at(-1));
  });

  it('uses a muted no-data color when the metric is missing', () => {
    const scale = createQuantileScale([]);

    expect(getQuantileColor(null, scale)).toBe('#64748b');
    expect(formatMetricValue(null, { unit: 'people' })).toBe('Data not available');
  });

  it('keeps districts neutral without verified data and exposes the selected district', () => {
    const scale = createQuantileScale([]);
    const unavailable = getDistrictLayerStyle({
      isSelected: false,
      hasSelection: false,
      isDimmed: false,
      value: null,
      scale
    });

    const selected = getDistrictLayerStyle({
      isSelected: true,
      hasSelection: true,
      isDimmed: false,
      value: null,
      scale
    });
    const neighboring = getDistrictLayerStyle({
      isSelected: false,
      hasSelection: true,
      isDimmed: false,
      value: null,
      scale
    });

    expect(unavailable).toMatchObject({ fillColor: '#9ca3af', fillOpacity: 0.55 });
    expect(selected).toMatchObject({ fillOpacity: 0, color: '#111827' });
    expect(neighboring).toMatchObject({ fillColor: '#9ca3af', fillOpacity: 0.62, color: '#111827' });
  });

  it('surfaces a clear OpenStreetMap tile loading failure', () => {
    expect(getMapTileFailureMessage(false)).toBe('');
    expect(getMapTileFailureMessage(true)).toContain('tile.openstreetmap.org');
  });

  it('reads only numeric metric values and formats with the declared unit', () => {
    expect(getMetricValue([
      { attribute_key: 'population_total', value: 1234, status: 'verified' }
    ], 'population_total')).toBe(1234);
    expect(getMetricValue([
      { attribute_key: 'population_total', value: '1234', status: 'pending' }
    ], 'population_total')).toBeNull();
    expect(formatMetricValue(1234, { data_type: 'integer', unit: 'people' }))
      .toBe('1,234 people');
  });

  it('round-trips district map selection state through the URL', () => {
    const history = { pushState: vi.fn(), replaceState: vi.fn() };
    const location = { pathname: '/', search: '?theme=dark', hash: '#map' };

    writeZillaMapUrl({
      selectedCode: '2019',
      metricKey: 'literacy_rate',
      language: 'bn',
      history,
      location
    });

    expect(history.pushState).toHaveBeenCalledWith(
      { zillaMap: true },
      '',
      '/?theme=dark&zillaMap=1&zilla=2019&metric=literacy_rate&lang=bn#map'
    );
    expect(parseZillaMapUrl('?zillaMap=1&zilla=2019&metric=literacy_rate&lang=bn'))
      .toEqual({
        selectedCode: '2019',
        metricKey: 'literacy_rate',
        language: 'bn',
        compareCodes: [],
        isZillaMap: true
      });
  });

  it('calculates ranks only from available numeric values', () => {
      expect(calculateRank([
        { id: 'a', value: 10 },
        { id: 'b', value: 20 }
      ], 'a')).toEqual({ rank: 2, total: 2 });
      expect(calculateRank([{ id: 'a', value: null }], 'a')).toBeNull();
  });

  it('limits compare selection to three and locates conflicts by code and metric', () => {
      expect(toggleSelection(['a', 'b', 'c'], 'd')).toEqual(['a', 'b', 'c']);
      expect(toggleSelection(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
      expect(findConflict([{ bbs_code: '1004', attribute_key: 'population_total' }], '1004', 'population_total'))
        .toEqual({ bbs_code: '1004', attribute_key: 'population_total' });
  });

  it('snaps the mobile details sheet between peek, half and full heights', () => {
    expect(snapAfterDrag('peek', -60)).toBe('half');
    expect(snapAfterDrag('half', -60)).toBe('full');
    expect(snapAfterDrag('full', 60)).toBe('half');
    expect(snapAfterDrag('peek', 10)).toBe('peek');
  });
});
