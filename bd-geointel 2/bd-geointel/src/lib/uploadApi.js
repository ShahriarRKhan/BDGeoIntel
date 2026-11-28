import { API_BASE_URL } from './locationGroupsApi';

async function request(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);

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
      else if (Array.isArray(body.detail) && body.detail[0]?.msg) detail = body.detail[0].msg;
    } catch {
      // Preserve the status-based fallback when the response is not JSON.
    }
    throw new Error(detail);
  }

  if (response.status === 204) return null;
  return response.json();
}

export function createUploadBatch(token, files) {
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  return request('/uploads/batches', token, { method: 'POST', body: form });
}

export function listUploadBatches(token) {
  return request('/uploads/batches', token);
}

export function getUploadBatch(token, batchId) {
  return request(`/uploads/batches/${encodeURIComponent(batchId)}`, token);
}

export function retryUploadBatch(token, batchId) {
  return request(`/uploads/batches/${encodeURIComponent(batchId)}/retry`, token, {
    method: 'POST'
  });
}

export function getExtractedContent(token, fileId) {
  return request(`/uploads/files/${encodeURIComponent(fileId)}/content`, token);
}

export async function downloadUploadedFile(token, fileId, suggestedName) {
  let response;
  try {
    response = await fetch(
      `${API_BASE_URL}/uploads/files/${encodeURIComponent(fileId)}/download`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
  } catch {
    throw new Error('Cannot reach the BD GeoIntel API. Check the backend connection.');
  }
  if (!response.ok) {
    let detail = `Download failed (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // Preserve the status-based fallback.
    }
    throw new Error(detail);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = suggestedName || 'uploaded-document';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
