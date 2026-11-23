import { describe, expect, it } from 'vitest';
import registry from '../src/data/sources.json';
import { validateSourceRegistry } from './validate-source-registry.mjs';

describe('validateSourceRegistry', () => {
  it('accepts the checked-in registry without promoting the local sample', () => {
    expect(validateSourceRegistry(registry)).toEqual([]);
    expect(registry.sources.find((source) => source.sourceId === 'bd-geointel-inline-district-sample')?.status)
      .toBe('UNVERIFIED');
  });

  it('rejects duplicate source identifiers', () => {
    const duplicate = structuredClone(registry);
    duplicate.sources.push({ ...duplicate.sources[0] });
    expect(validateSourceRegistry(duplicate).some((error) => error.includes('duplicates'))).toBe(true);
  });

  it('rejects a verified source without verification evidence', () => {
    const missingEvidence = structuredClone(registry);
    missingEvidence.sources[0].verificationEvidence = [];
    expect(validateSourceRegistry(missingEvidence).some((error) => error.includes('verificationEvidence is required')))
      .toBe(true);
  });

  it('rejects malformed or unsupported source claims', () => {
    const invalid = structuredClone(registry);
    invalid.sources[0].status = 'FREE_FOREVER';
    invalid.sources[0].landingPageUrl = 'http://example.test';
    invalid.sources[0].license.commercialUseAllowed = 'yes';
    const errors = validateSourceRegistry(invalid);
    expect(errors.some((error) => error.includes('status'))).toBe(true);
    expect(errors.some((error) => error.includes('landingPageUrl'))).toBe(true);
    expect(errors.some((error) => error.includes('commercialUseAllowed'))).toBe(true);
  });
});