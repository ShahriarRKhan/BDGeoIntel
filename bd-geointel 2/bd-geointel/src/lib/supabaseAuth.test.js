import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({
  getSupabaseClient: vi.fn()
}));

import { getSupabaseClient } from './supabaseClient';
import {
  registerLocationUser,
  logoutLocationUser,
  requestLocationPasswordReset,
  updateLocationPassword
} from './locationGroupsApi';

const auth = {
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
  getSupabaseClient.mockReturnValue({ auth });
  vi.stubGlobal('window', { location: { origin: 'http://127.0.0.1:3000' } });
  vi.stubGlobal('sessionStorage', { removeItem: vi.fn() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Supabase password recovery', () => {
  it('sends a reset email to the current app origin', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });

    await expect(requestLocationPasswordReset(' user@example.test ')).resolves.toBeUndefined();

    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('user@example.test', {
      redirectTo: 'http://127.0.0.1:3000'
    });
  });

  it('surfaces errors from Supabase when requesting a reset email', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({
      error: new Error('Email rate limit exceeded')
    });

    await expect(requestLocationPasswordReset('user@example.test'))
      .rejects.toThrow('Email rate limit exceeded');
  });

  it('updates the password only through the active Supabase recovery session', async () => {
    auth.updateUser.mockResolvedValue({ error: null });

    await expect(updateLocationPassword('new secure password')).resolves.toBeUndefined();

    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new secure password' });
  });

  it('surfaces password update errors', async () => {
    auth.updateUser.mockResolvedValue({
      error: new Error('Password is too short')
    });

    await expect(updateLocationPassword('weak'))
      .rejects.toThrow('Password is too short');
  });

  it('signs out only the current browser session', async () => {
    auth.signOut = vi.fn().mockResolvedValue({ error: null });

    await logoutLocationUser();

    expect(sessionStorage.removeItem).toHaveBeenCalled();
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('uses the same app origin for the email verification link', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: { id: 'user-id', email: 'user@example.test' }, session: null },
      error: null
    });

    await registerLocationUser({
      email: 'user@example.test',
      displayName: 'Test User',
      password: 'secure-password'
    });

    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'user@example.test',
      password: 'secure-password',
      options: {
        data: { display_name: 'Test User' },
        emailRedirectTo: 'http://127.0.0.1:3000'
      }
    });
  });
});
