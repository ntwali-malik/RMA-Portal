import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';
import { asSafePdfBlob } from '../utils/safeFileBlob';

const BASE = '/api/v1/field-visits';

async function fieldVisitRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${BASE}${path}`;

  const headers = { ...(initHeaders || {}) };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (json !== undefined && json !== null) {
    headers['Content-Type'] = 'application/json';
  }
  applyApiTunnelHeaders(headers);

  const res = await fetch(url, {
    ...rest,
    headers,
    body: json !== undefined && json !== null ? JSON.stringify(json) : rest.body,
  });

  if (res.status === 204) {
    return null;
  }

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  let body;
  try {
    if (isJson) {
      const text = await res.text();
      body = text ? JSON.parse(text) : null;
    } else {
      body = await res.text();
    }
  } catch {
    body = null;
  }

  if (!res.ok) {
    const message =
      (typeof body === 'string' && body) ||
      (body && typeof body === 'object' && (body.message || body.error || body.status)) ||
      res.statusText ||
      'Request failed';
    throw new ApiError(String(message), { status: res.status, body });
  }

  return body;
}

export function listFieldVisitMemberOptions() {
  return fieldVisitRequest('/member-options');
}

export function listFieldVisits() {
  return fieldVisitRequest();
}

export function getFieldVisit(id) {
  return fieldVisitRequest(`/${encodeURIComponent(id)}`);
}

export function createFieldVisit(payload) {
  return fieldVisitRequest('', { method: 'POST', json: payload });
}

export function updateFieldVisit(id, payload) {
  return fieldVisitRequest(`/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

export function deleteFieldVisit(id) {
  return fieldVisitRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function reviewFieldVisit(id, payload) {
  return fieldVisitRequest(`/${encodeURIComponent(id)}/review`, { method: 'POST', json: payload });
}

export async function fetchFieldVisitPdfBlob(id) {
  const url = `${getUserApiBaseUrl()}${BASE}/${encodeURIComponent(id)}/pdf`;
  const headers = {};
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  applyApiTunnelHeaders(headers);
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new ApiError(res.statusText || 'Failed to load PDF', { status: res.status });
  }
  return asSafePdfBlob(await res.blob());
}

export async function downloadFieldVisitPdf(id, fileName = 'field-visit.pdf') {
  const blob = await fetchFieldVisitPdfBlob(id);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function openFieldVisitPdfInNewTab(id) {
  const blob = await fetchFieldVisitPdfBlob(id);
  const objectUrl = URL.createObjectURL(blob);
  const tab = window.open(objectUrl, '_blank', 'noopener,noreferrer');
  if (!tab) {
    URL.revokeObjectURL(objectUrl);
    throw new ApiError('Pop-up blocked. Allow pop-ups to open the report in a new tab.');
  }
  setTimeout(() => URL.revokeObjectURL(objectUrl), 120000);
}
