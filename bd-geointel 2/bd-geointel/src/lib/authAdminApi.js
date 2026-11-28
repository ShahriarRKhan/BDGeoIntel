import { API_BASE_URL } from './locationGroupsApi';

async function request(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  if (options.body) {
    headers.set('Content-Type', 'application/json');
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
      // Preserve the status fallback for non-JSON responses.
    }
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

export function listAdminUsers(token) {
  return request('/auth/users', token);
}

export function assignAdminRoles(token, userId, roles) {
  return request(`/auth/users/${encodeURIComponent(userId)}/roles`, token, {
    method: 'PUT',
    body: JSON.stringify({ roles })
  });
}
