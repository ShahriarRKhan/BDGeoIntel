import { describe, expect, it } from 'vitest';
import { mergePublishedDistrictData, normalizeDistrictText } from './publishedDistrictData';

const demo = [{
  id: 'dhaka',
  name: 'Dhaka',
  bnName: 'ঢাকা',
  aliases: ['Dacca'],
  population: 14734000,
  literacyRate: 83.2
}];

describe('published district data', () => {
  it('overrides demo values only for published attributes', () => {
    const merged = mergePublishedDistrictData(demo, [{
      id: 'observation-1',
      district_name: 'Dhaka',
      attribute_key: 'literacy_rate',
      value: 79.4,
      source_id: 'source-1',
      published_at: '2026-01-01T00:00:00Z'
    }]);

    expect(merged[0].population).toBe(14734000);
    expect(merged[0].literacyRate).toBe(79.4);
    expect(merged[0]._publishedAttributes.literacyRate.value).toBe(79.4);
    expect(merged[0]._prototypeAttributes).toContain('population');
  });

  it('normalizes Bangla and English district names consistently', () => {
    expect(normalizeDistrictText('  Dhaka  ')).toBe('dhaka');
    expect(normalizeDistrictText('ঢাকা')).toBe('ঢাকা');
  });

  it('ignores withdrawn or superseded observations supplied as data', () => {
    const merged = mergePublishedDistrictData(demo, [{
      district_name: 'Dhaka',
      attribute_key: 'population',
      value: 999,
      status: 'withdrawn'
    }]);

    expect(merged[0].population).toBe(14734000);
  });
});
