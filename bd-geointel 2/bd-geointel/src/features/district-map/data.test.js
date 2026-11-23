import { describe, expect, it } from 'vitest';
import {
  getVerifiedAttributes,
  resolveZilla
} from './data';
import zillas from '../../../data/zilla/core/zillas.json';
import aliases from '../../../data/zilla/aliases.json';
import { searchZillas } from './searchUtils';

describe('zilla file data adapter', () => {
  it('resolves both district names and configured English aliases', async () => {
    expect(resolveZilla('Cumilla', zillas, aliases)?.bbs_code).toBe('2019');
    expect(resolveZilla('Comilla', zillas, aliases)?.bbs_code).toBe('2019');
    expect(resolveZilla('কুমিল্লা', zillas, aliases)?.bbs_code).toBe('2019');
  });

  it('searches district names using both old and current spellings', () => {
    expect(searchZillas('Cumilla', zillas, aliases).map((zilla) => zilla.bbs_code)).toContain('2019');
    expect(searchZillas('Comilla', zillas, aliases).map((zilla) => zilla.bbs_code)).toContain('2019');
  });

  it('exposes only verified facts to the public district view', () => {
    const values = [
      { id: 'verified', attribute_key: 'literacy_rate', value: 70, status: 'verified' },
      { id: 'pending', attribute_key: 'literacy_rate', value: 72, status: 'pending' },
      { id: 'rejected', attribute_key: 'literacy_rate', value: 68, status: 'rejected' }
    ];

    expect(getVerifiedAttributes('2019', { 2019: values })).toEqual([values[0]]);
  });
});
