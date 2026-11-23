import { describe, expect, it } from 'vitest';
import { getMetricColor } from '../lib/mapMetrics';

describe('getMetricColor forest layer', () => {
  it.each([null, undefined, Number.NaN])('uses the no-data color for %s', (value) => {
    expect(getMetricColor({ stats: [{ name: 'Forest Cover %', value }] }, 'forest'))
      .toBe('#64748b');
  });

  it('keeps zero as a measured low-coverage value', () => {
    expect(getMetricColor({ stats: [{ name: 'Forest Cover %', value: 0 }] }, 'forest'))
      .toBe('#eab308');
  });
});