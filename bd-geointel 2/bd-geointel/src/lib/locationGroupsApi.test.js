import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLocationGroup,
  createLocalAdminTestSession,
  cleanupLocationGroupSession,
  getLocationGroup,
  joinLocationGroup,
  loginLocalAdmin,
  loginLocationUser,
  publishLocation,
  setLocationSharing,
  subscribeLocationGroup
} from './locationGroupsApi';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('location group API client', () => {
  it('sends local admin credentials to backend auth, including with Supabase configured', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'local-admin-token' })
    });
    vi.stubGlobal('fetch', fetch);

    await loginLocalAdmin({
      email: 'admin@geointel.local',
      password: 'Admin123!Secure'
    });

    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/v1/auth/token',
      expect.objectContaining({
        method: 'POST',
        body: new URLSearchParams({
          username: 'admin@geointel.local',
          password: 'Admin123!Secure'
        })
      })
    );
  });

  it('requests a local admin test session without regular credentials', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'local-admin-token' })
    });
    vi.stubGlobal('fetch', fetch);

    await expect(createLocalAdminTestSession()).resolves.toEqual({
      access_token: 'local-admin-token'
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8000/api/v1/auth/test-admin',
      expect.objectContaining({ method: 'POST' })
    );
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBeNull();
  });

  it('sends authenticated group requests using the API contract', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: 'group-1' })
    });
    vi.stubGlobal('fetch', fetch);

    await createLocationGroup('token', 'Dhaka trip');
    await getLocationGroup('token', 'group/1');
    await setLocationSharing('token', 'group-1', true);
    await publishLocation('token', 'group-1', {
      latitude: 23.7,
      longitude: 90.4,
      accuracy: 10,
      lastUpdatedAt: 123
    });

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://127.0.0.1:8000/api/v1/location-groups',
      'http://127.0.0.1:8000/api/v1/location-groups/group%2F1',
      'http://127.0.0.1:8000/api/v1/location-groups/group-1/sharing',
      'http://127.0.0.1:8000/api/v1/location-groups/group-1/location'
    ]);
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer token');
    expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ enabled: true });
    expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({
      latitude: 23.7,
      longitude: 90.4,
      accuracy: 10
    });
  });

  it('stops sharing and ends the group when its creator signs out', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'group-1' })
      })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetch);

    await cleanupLocationGroupSession('token', {
      id: 'group-1',
      creator_id: 'user-1',
      members: [{ user_id: 'user-1', sharing: true }]
    }, 'user-1');

    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['http://127.0.0.1:8000/api/v1/location-groups/group-1/sharing', 'PUT'],
      ['http://127.0.0.1:8000/api/v1/location-groups/group-1', 'DELETE']
    ]);
  });

  it('stops sharing and leaves the group when a member signs out', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: 'group-1' })
      })
      .mockResolvedValueOnce({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetch);

    await cleanupLocationGroupSession('token', {
      id: 'group-1',
      creator_id: 'owner',
      members: [{ user_id: 'user-1', sharing: true }]
    }, 'user-1');

    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['http://127.0.0.1:8000/api/v1/location-groups/group-1/sharing', 'PUT'],
      ['http://127.0.0.1:8000/api/v1/location-groups/group-1/membership', 'DELETE']
    ]);
  });

  it('does not make group requests when the user is not a member', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);

    await cleanupLocationGroupSession('token', {
      id: 'group-1',
      creator_id: 'owner',
      members: []
    }, 'user-1');

    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not leave the group if stopping sharing fails', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ detail: 'Service unavailable.' })
    });
    vi.stubGlobal('fetch', fetch);

    await expect(cleanupLocationGroupSession('token', {
      id: 'group-1',
      creator_id: 'owner',
      members: [{ user_id: 'user-1', sharing: true }]
    }, 'user-1')).rejects.toThrow('Service unavailable.');

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends OAuth form credentials and reports API errors', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ access_token: 'token' })
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Incorrect email or password.' })
      });
    vi.stubGlobal('fetch', fetch);

    await loginLocationUser({ email: 'user@example.test', password: 'pass' });
    const form = fetch.mock.calls[0][1].body;
    expect(form).toBeInstanceOf(URLSearchParams);
    expect(form.get('username')).toBe('user@example.test');
    await expect(joinLocationGroup('token', 'bad-code'))
      .rejects.toThrow('Incorrect email or password.');
  });

  it('preserves HTTP status codes on API errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ detail: 'Location group is unavailable.' })
    }));

    await expect(getLocationGroup('token', 'group-1')).rejects.toMatchObject({
      message: 'Location group is unavailable.',
      status: 404
    });
  });

  it('authenticates WebSocket sessions and ignores duplicate or old revisions', () => {
    class MockWebSocket {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSING = 2;
      static CLOSED = 3;
      static latest;

      constructor(url) {
        this.url = url;
        this.sent = [];
        MockWebSocket.latest = this;
      }

      send(message) {
        this.sent.push(JSON.parse(message));
      }

      close() {}

      open() {
        this.onopen();
      }

      receive(message) {
        this.onmessage({ data: JSON.stringify(message) });
      }
    }

    vi.stubGlobal('WebSocket', MockWebSocket);
    const onGroup = vi.fn();
    const onStatus = vi.fn();
    const unsubscribe = subscribeLocationGroup('secret-token', 'group-1', onGroup, onStatus);
    const socket = MockWebSocket.latest;

    expect(String(socket.url)).toBe('ws://127.0.0.1:8000/api/v1/location-groups/group-1/ws');
    socket.open();
    expect(socket.sent).toEqual([{ type: 'authenticate', token: 'secret-token' }]);
    socket.receive({ type: 'snapshot', revision: 3, group: { id: 'group-1', revision: 3 } });
    socket.receive({ type: 'snapshot', revision: 2, group: { id: 'group-1', revision: 2 } });
    socket.receive({ type: 'snapshot', revision: 3, group: { id: 'group-1', revision: 3 } });
    socket.receive({ type: 'snapshot', revision: 4, group: { id: 'group-1', revision: 4 } });

    expect(onGroup.mock.calls.map(([group]) => group.revision)).toEqual([3, 4]);
    expect(onStatus).toHaveBeenCalledWith('connected');
    unsubscribe();
  });
});
