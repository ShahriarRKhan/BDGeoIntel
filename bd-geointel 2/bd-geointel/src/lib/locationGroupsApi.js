export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1'
).replace(/\/+$/, '');
export const LOCATION_ACCESS_TOKEN_KEY = 'bd-geointel-location-access-token-v1';
export const LOCAL_ADMIN_TEST_EMAIL = 'admin-test@localhost.invalid';

async function request(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof URLSearchParams)) {
    headers.set('Content-Type', 'application/json');
    options.body = JSON.stringify(options.body);
  } else if (options.body instanceof URLSearchParams) {
    headers.set('Content-Type', 'application/x-www-form-urlencoded');
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error('Cannot reach the BD GeoIntel API. Check the backend connection.');
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Use the status-based message if the server response is not JSON.
    }
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

export function registerLocationUser({ email, displayName, password }) {
  return request('/auth/register', {
    method: 'POST',
    body: { email, display_name: displayName, password }
  });
}

export function loginLocationUser({ email, password }) {
  return request('/auth/token', {
    method: 'POST',
    body: new URLSearchParams({ username: email, password })
  });
}

export function createLocalAdminTestSession() {
  return request('/auth/test-admin', { method: 'POST' });
}

export function getLocationUser(token) {
  return request('/auth/me', { token });
}

export function createLocationGroup(token, name) {
  return request('/location-groups', { token, method: 'POST', body: { name } });
}

export function joinLocationGroup(token, invitationCode) {
  return request('/location-groups/join', {
    token,
    method: 'POST',
    body: { invitation_code: invitationCode }
  });
}

export function getLocationGroup(token, groupId) {
  return request(`/location-groups/${encodeURIComponent(groupId)}`, { token });
}

export function createLocationInvitation(token, groupId) {
  return request(`/location-groups/${encodeURIComponent(groupId)}/invitation`, {
    token,
    method: 'POST'
  });
}

export function setLocationSharing(token, groupId, enabled) {
  return request(`/location-groups/${encodeURIComponent(groupId)}/sharing`, {
    token,
    method: 'PUT',
    body: { enabled }
  });
}

export function publishLocation(token, groupId, location) {
  return request(`/location-groups/${encodeURIComponent(groupId)}/location`, {
    token,
    method: 'PUT',
    body: {
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy
    }
  });
}

export function revokeLocationInvitation(token, groupId) {
  return request(`/location-groups/${encodeURIComponent(groupId)}/invitation`, {
    token,
    method: 'DELETE'
  });
}

export function leaveLocationGroup(token, groupId) {
  return request(`/location-groups/${encodeURIComponent(groupId)}/membership`, {
    token,
    method: 'DELETE'
  });
}

export function endLocationGroup(token, groupId) {
  return request(`/location-groups/${encodeURIComponent(groupId)}`, {
    token,
    method: 'DELETE'
  });
}

export function subscribeLocationGroup(token, groupId, onGroup, onStatus = () => {}) {
  if (typeof WebSocket === 'undefined') {
    onStatus('unavailable');
    return () => {};
  }

  const socketUrl = new URL(API_BASE_URL);
  socketUrl.protocol = socketUrl.protocol === 'https:' ? 'wss:' : 'ws:';
  socketUrl.pathname = `${socketUrl.pathname.replace(/\/+$/, '')}/location-groups/${encodeURIComponent(groupId)}/ws`;

  let socket = null;
  let retryTimer = null;
  let retryDelay = 1000;
  let stopped = false;
  let ended = false;
  let latestRevision = -1;

  const connect = () => {
    if (stopped) return;
    onStatus('connecting');
    socket = new WebSocket(socketUrl);
    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'authenticate', token }));
    };
    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        onStatus('error');
        return;
      }
      if (message.type === 'ping' || message.type === 'pong') return;
      if (message.type === 'ended') {
        ended = true;
        onGroup(null);
        onStatus('ended');
        socket.close(1000);
        return;
      }
      if (message.type !== 'snapshot' || !message.group ||
        !Number.isInteger(message.revision) || message.revision <= latestRevision) return;
      latestRevision = message.revision;
      retryDelay = 1000;
      onStatus('connected');
      onGroup(message.group);
    };
    socket.onerror = () => onStatus('reconnecting');
    socket.onclose = (event) => {
      if (stopped || ended) return;
      if (event.code === 4401) {
        onStatus('unauthorized');
        return;
      }
      if (event.code === 4403) {
        onStatus('removed');
        return;
      }
      if (event.code === 4404) {
        onStatus('unavailable');
        return;
      }
      onStatus('reconnecting');
      retryTimer = window.setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 15000);
    };
  };

  connect();
  return () => {
    stopped = true;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    socket?.close(1000);
  };
}
