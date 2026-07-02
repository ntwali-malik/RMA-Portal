import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const MINERALS_BASE_PATH = '/api/v1/minerals';

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown }} [options]
 */
async function mineralRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${MINERALS_BASE_PATH}${path}`;

  /** @type {HeadersInit} */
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

/** GET /api/v1/minerals */
export function listMinerals() {
  return mineralRequest();
}

/** GET /api/v1/minerals/{id} */
export function getMineralById(id) {
  return mineralRequest(`/${encodeURIComponent(id)}`);
}

/** POST /api/v1/minerals */
export function createMineral(createMineralRequest) {
  return mineralRequest('', { method: 'POST', json: createMineralRequest });
}

/** PUT /api/v1/minerals/{id} */
export function updateMineral(id, updateMineralRequest) {
  return mineralRequest(`/${encodeURIComponent(id)}`, {
    method: 'PUT',
    json: updateMineralRequest,
  });
}

/** DELETE /api/v1/minerals/{id} */
export function deleteMineral(id) {
  return mineralRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
