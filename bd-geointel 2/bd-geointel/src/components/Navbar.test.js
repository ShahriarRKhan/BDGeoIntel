import { describe, expect, it } from 'vitest';
import { getDistrictSearchSuggestions } from '../lib/navbarUtils';

const districts = [
  { id: 'dhaka', name: 'Dhaka', bnName: 'ঢাকা', aliases: ['Dacca'], division: 'Dhaka' },
  { id: 'chittagong', name: 'Chattogram', bnName: 'চট্টগ্রাম', aliases: ['Chittagong'], division: 'Chattogram' },
  { id: 'bogura', name: 'Bogura', bnName: 'বগুড়া', aliases: ['Bogura'], division: 'Rajshahi' }
];

describe('Navbar district search suggestions', () => {
  it('matches English names and aliases', () => {
    expect(getDistrictSearchSuggestions(districts, 'Dacca').map(({ id }) => id)).toEqual(['dhaka']);
  });

  it('matches normalized Bangla district names', () => {
    expect(getDistrictSearchSuggestions(districts, 'বগুড়া').map(({ id }) => id)).toEqual(['bogura']);
  });

  it('returns no suggestions for empty or unmatched queries', () => {
    expect(getDistrictSearchSuggestions(districts, '  ')).toEqual([]);
    expect(getDistrictSearchSuggestions(districts, 'not-a-district')).toEqual([]);
  });
});
