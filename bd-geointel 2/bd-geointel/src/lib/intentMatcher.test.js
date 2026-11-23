import { describe, expect, it } from 'vitest';
import { DISTRICTS_DATA, SAMPLE_AI_QUERIES } from '../data/districtsData';
import { matchIntent } from './intentMatcher';

describe('matchIntent', () => {
  it('matches the sample river query to Sylhet', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[0], DISTRICTS_DATA)).toMatchObject({
      intent: 'rivers',
      districtIds: ['sylhet'],
    });
  });

  it('does not mistake riverside for a river request', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[1], DISTRICTS_DATA)).toMatchObject({
      intent: 'tourism',
      districtIds: ['sylhet', 'bogura'],
    });
  });

  it('matches both named districts in a comparison', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[2], DISTRICTS_DATA)).toMatchObject({
      intent: 'compare',
      districtIds: ['dhaka', 'chittagong'],
    });
  });

  it('finds districts from their agriculture data', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[3], DISTRICTS_DATA)).toMatchObject({
      intent: 'agriculture',
      districtIds: ['rajshahi', 'rangpur'],
    });
  });

  it('matches the sample beach query to Cox\'s Bazar', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[4], DISTRICTS_DATA)).toMatchObject({
      intent: 'tourism',
      districtIds: ['coxsbazar'],
    });
  });

  it('does not mistake research for a sea request', () => {
    expect(matchIntent('Research district migration trends', DISTRICTS_DATA)).toMatchObject({
      intent: 'general',
      districtIds: [],
    });
  });

  it('matches both named districts for tourism spots', () => {
    expect(matchIntent(SAMPLE_AI_QUERIES[5], DISTRICTS_DATA)).toMatchObject({
      intent: 'tourism',
      districtIds: ['rajshahi', 'bogura'],
    });
  });

  it('answers forest-cover questions from district indicator records', () => {
    expect(matchIntent('Show forest cover in Khulna', DISTRICTS_DATA)).toMatchObject({
      intent: 'indicators',
      districtIds: ['khulna'],
    });
    expect(matchIntent('Show forest cover in Khulna', DISTRICTS_DATA).text)
      .toContain('Forest Cover % 45.1%');
  });

  it('ranks districts by a requested indicator', () => {
    const result = matchIntent('Which districts have the highest urbanization?', DISTRICTS_DATA);

    expect(result.intent).toBe('indicators');
    expect(result.text).toContain('Dhaka Urbanization % 94%');
    expect(result.text.indexOf('Dhaka')).toBeLessThan(result.text.indexOf('Chattogram'));
  });

  it('includes requested economic indicators in district comparisons', () => {
    const result = matchIntent('Compare Dhaka and Chattogram in density and economy', DISTRICTS_DATA);

    expect(result).toMatchObject({
      intent: 'compare',
      districtIds: ['dhaka', 'chittagong'],
    });
    expect(result.text).toContain('Agri GDP % 4.8%');
    expect(result.text).toContain('Agri GDP % 9.4%');
  });

  it('lists available indicators for a named district when no indicator is specified', () => {
    const result = matchIntent('Show statistics for Sylhet', DISTRICTS_DATA);

    expect(result).toMatchObject({
      intent: 'indicators',
      districtIds: ['sylhet'],
    });
    expect(result.text).toContain('Forest Cover % 18.2%');
    expect(result.text).toContain('Urbanization % 28.5%');
  });

  it('recognizes newly added indicators by their label and uses their unit and source', () => {
    const districts = DISTRICTS_DATA.map((district) => ({
      ...district,
      stats: [
        ...district.stats,
        {
          name: 'Annual Rainfall',
          value: district.id === 'dhaka' ? 1900 : 1500,
          unit: ' mm',
          year: 2024,
          source: 'Verified rainfall dataset',
        },
      ],
    }));
    const result = matchIntent('Which district has the highest annual rainfall?', districts);

    expect(result).toMatchObject({
      intent: 'indicators',
      districtIds: expect.arrayContaining(['dhaka', 'sylhet']),
    });
    expect(result.text).toContain('Dhaka Annual Rainfall 1900 mm');
    expect(result.text).toContain('(2024)');
    expect(result.sources).toContain('Verified rainfall dataset');
  });

  it('recognizes the profile prompt as geography and matches its district', () => {
    expect(matchIntent(
      'Tell me key geographic features, rivers, and attractions in Dhaka',
      DISTRICTS_DATA
    )).toMatchObject({
      intent: 'geography',
      districtIds: ['dhaka'],
    });
  });

  it('uses word boundaries when matching district names', () => {
    expect(matchIntent('Tell me about the coxybazar region', DISTRICTS_DATA).districtIds)
      .not.toContain('coxsbazar');
  });
});