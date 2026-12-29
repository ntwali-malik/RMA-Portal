import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';
import { asSafePdfBlob } from '../utils/safeFileBlob';

const BASE = '/api/v1/environmental-inspections';

async function inspectionRequest(path = '', options = {}) {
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

export function listEnvironmentalInspectionMemberOptions() {
  return inspectionRequest('/member-options');
}

export function listEnvironmentalInspections() {
  return inspectionRequest();
}

export function createEnvironmentalInspection(payload) {
  return inspectionRequest('', { method: 'POST', json: payload });
}

export function updateEnvironmentalInspection(id, payload) {
  return inspectionRequest(`/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

export function deleteEnvironmentalInspection(id) {
  return inspectionRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function reviewEnvironmentalInspection(id, payload) {
  return inspectionRequest(`/${encodeURIComponent(id)}/review`, { method: 'POST', json: payload });
}

export async function fetchEnvironmentalInspectionPdfBlob(id) {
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

export async function downloadEnvironmentalInspectionPdf(id, fileName = 'environmental-inspection.pdf') {
  const blob = await fetchEnvironmentalInspectionPdfBlob(id);
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
