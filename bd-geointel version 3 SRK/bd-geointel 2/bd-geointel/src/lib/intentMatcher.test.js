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