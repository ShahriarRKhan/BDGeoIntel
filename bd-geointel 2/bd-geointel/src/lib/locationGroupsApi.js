import { getSupabaseClient } from './supabaseClient';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1'
).replace(/\/+$/, '');
export const LOCATION_ACCESS_TOKEN_KEY = 'bd-geointel-location-access-token-v1';
export const LOCAL_ADMIN_TEST_EMAIL = 'admin-test@localhost.invalid';
export const LOCAL_ADMIN_EMAIL = 'admin@geointel.local';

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
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }
  if (response.status === 204) return null;
  return response.json();
}

export async function registerLocationUser({ email, displayName, password }) {
  const supabase = getSupabaseClient();
  if (supabase) {
    const cleanEmail = email.trim();
    const cleanName = displayName.trim();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { display_name: cleanName },
        emailRedirectTo: window.location.origin
      }
    });
    if (error) throw new Error(error.message);
    return {
      id: data.user?.id || '',
      email: data.user?.email || cleanEmail,
      display_name: cleanName,
      access_token: data.session?.access_token || '',
      requiresEmailConfirmation: !data.session
    };
  }
  return request('/auth/register', {
    method: 'POST',
    body: { email, display_name: displayName, password }
  });
}

export async function loginLocationUser({ email, password }) {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    if (error) throw new Error(error.message);
    if (!data.session?.access_token) {
      throw new Error('Sign-in did not return an active session. Confirm your email if required.');
    }
    return {
      access_token: data.session.access_token,
      token_type: 'bearer',
      user: data.user
    };
  }
  return request('/auth/token', {
    method: 'POST',
    body: new URLSearchParams({ username: email, password })
  });
}

export function loginLocalAdmin({ email, password }) {
  return request('/auth/token', {
    method: 'POST',
    body: new URLSearchParams({ username: email, password })
  });
}

export async function requestLocationPasswordReset(email) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Password recovery is available only when Supabase Auth is configured.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin
  });
  if (error) throw new Error(error.message);
}

export async function updateLocationPassword(password) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Password recovery is available only when Supabase Auth is configured.');
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

export async function logoutLocationUser() {
  sessionStorage.removeItem(LOCATION_ACCESS_TOKEN_KEY);
  const supabase = getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut({ scope: 'local' });
  }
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

export async function cleanupLocationGroupSession(token, group, userId) {
  const member = group?.members.find((candidate) => candidate.user_id === userId);
  if (!member) return;

  if (member.sharing) await setLocationSharing(token, group.id, false);
  if (group.creator_id === userId) {
    await endLocationGroup(token, group.id);
  } else {
    await leaveLocationGroup(token, group.id);
  }
}

export function subscribeLocationGroup(token, groupId, onGroup, onStatus = () => {}) {
  if (typeof WebSocket === 'undefined') {
    onStatus('unavailable');
    return () => {};
  }

  const socketUrl = new URL(
    API_BASE_URL,
    globalThis.location?.origin || 'http://127.0.0.1'
  );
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
