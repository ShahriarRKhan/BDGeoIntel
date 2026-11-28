import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createLocationGroup,
  createLocalAdminTestSession,
  getLocationGroup,
  joinLocationGroup,
  loginLocationUser,
  publishLocation,
  setLocationSharing,
  subscribeLocationGroup
} from './locationGroupsApi';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('location group API client', () => {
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
