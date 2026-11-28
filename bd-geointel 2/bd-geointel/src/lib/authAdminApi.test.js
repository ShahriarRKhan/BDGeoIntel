import { afterEach, describe, expect, it, vi } from 'vitest';
import { assignAdminRoles, listAdminUsers } from './authAdminApi';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin authentication API client', () => {
  it('lists users and assigns role sets through protected routes', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ id: 'user-1', roles: ['Viewer'] }]
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'user-1', roles: ['Super Admin'] })
      });
    vi.stubGlobal('fetch', fetch);

    await listAdminUsers('admin-token');
    await assignAdminRoles('admin-token', 'user-1', ['Super Admin']);

    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer admin-token');
    expect(fetch.mock.calls[1][1].method).toBe('PUT');
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
      roles: ['Super Admin']
    });
  });

  it('preserves backend 403 role errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        detail: 'Your account does not have permission to perform this action.'
      })
    }));

    await expect(listAdminUsers('viewer-token')).rejects.toThrow(
      'Your account does not have permission'
    );
  });
});
