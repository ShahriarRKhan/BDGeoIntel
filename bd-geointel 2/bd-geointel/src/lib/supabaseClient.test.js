import { describe, expect, it } from 'vitest';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

describe('supabaseClient', () => {
  it('returns null when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are not set', () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSupabaseClient()).toBeNull();
  });
});
