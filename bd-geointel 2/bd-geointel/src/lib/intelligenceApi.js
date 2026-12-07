import { API_BASE_URL } from './locationGroupsApi';

async function request(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body) headers.set('Content-Type', 'application/json');

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new Error('Cannot reach the BD GeoIntel API. Check the backend connection.');
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') detail = body.detail;
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) detail = body.detail[0].msg;
    } catch {
      // Preserve the status fallback.
    }
    throw new Error(detail);
  }
  if (response.status === 204) return null;
  return response.json();
}

export function listIntelligenceDistricts() {
  return request('/intelligence/districts');
}

export function listIntelligenceAttributes() {
  return request('/intelligence/attributes');
}

export function listPublishedObservations() {
  return request('/intelligence/observations');
}

export function askGroundedDistrictQuestion(payload) {
  return request('/intelligence/chat', null, {
    method: 'POST',
    body: payload
  });
}

export function createDistrictAttribute(token, payload) {
  return request('/intelligence/attributes', token, { method: 'POST', body: payload });
}

export function createDistrictClaim(token, payload) {
  return request('/intelligence/claims', token, { method: 'POST', body: payload });
}

export function createBulkDistrictClaims(token, payload) {
  return request('/intelligence/claims/bulk', token, { method: 'POST', body: payload });
}

export function listDistrictClaims(token, statusFilter = '') {
  const suffix = statusFilter ? `?status_filter=${encodeURIComponent(statusFilter)}` : '';
  return request(`/intelligence/claims${suffix}`, token);
}

export function reviewDistrictClaim(token, claimId, payload) {
  return request(`/intelligence/claims/${encodeURIComponent(claimId)}/review`, token, {
    method: 'POST',
    body: payload
  });
}

export function withdrawDistrictObservation(token, observationId, reason) {
  return request(`/intelligence/observations/${encodeURIComponent(observationId)}/withdraw`, token, {
    method: 'POST',
    body: { reason }
  });
}

export function listIntelligenceAudit(token) {
  return request('/intelligence/audit', token);
}

export function listIntelligenceSources(token) {
  return request('/intelligence/sources', token);
}

export function createUrlSource(token, payload) {
  return request('/intelligence/sources/urls', token, { method: 'POST', body: payload });
}

export function createUploadedFileSource(token, fileId, payload) {
  return request(`/intelligence/sources/files/${encodeURIComponent(fileId)}`, token, {
    method: 'POST',
    body: payload
  });
}

export function verifyIntelligenceSource(token, sourceId, payload) {
  return request(`/intelligence/sources/${encodeURIComponent(sourceId)}/verification`, token, {
    method: 'POST',
    body: payload
  });
}

export function createDistrictContentDraft(token, payload) {
  return request('/intelligence/district-content/drafts', token, {
    method: 'POST',
    body: payload
  });
}

export function listDistrictContentDrafts(token, status = 'pending') {
  return request(`/intelligence/district-content/drafts?status_filter=${encodeURIComponent(status)}`, token);
}

export function reviseDistrictContentDraft(token, draftId, payload) {
  return request(`/intelligence/district-content/drafts/${encodeURIComponent(draftId)}/revisions`, token, {
    method: 'POST',
    body: payload
  });
}

export function reviewDistrictContentDraft(token, draftId, payload) {
  return request(`/intelligence/district-content/drafts/${encodeURIComponent(draftId)}/review`, token, {
    method: 'POST',
    body: payload
  });
}

export function withdrawDistrictContentDraft(token, draftId, reason) {
  return request(`/intelligence/district-content/drafts/${encodeURIComponent(draftId)}/withdraw`, token, {
    method: 'POST',
    body: { reason }
  });
}

function reportQuery(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function getDistrictWorkflowReport(token, filters) {
  return request(`/intelligence/reports/workflow${reportQuery(filters)}`, token);
}

export function getDistrictCoverageReport(token) {
  return request('/intelligence/reports/district-coverage', token);
}

export async function downloadDistrictWorkflowReport(token, filters) {
  const response = await fetch(`${API_BASE_URL}/intelligence/reports/workflow.csv${reportQuery(filters)}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') message = body.detail;
    } catch {
      // Keep the HTTP status when an error body is not JSON.
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = 'district-content-workflow.csv';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}
