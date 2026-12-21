import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

/**
 * API client for Spring {@code MiningCompanyPortalController} ({@code /api/v1/mining-company}).
 * Every endpoint returns only the signed-in mining company's own data.
 */
const BASE_PATH = '/api/v1/mining-company';

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown }} [options]
 */
async function portalRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${BASE_PATH}${path}`;

  /** @type {Record<string, string>} */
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
  let body;
  try {
    const text = await res.text();
    body = text && contentType.includes('application/json') ? JSON.parse(text) : text;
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

/** GET /api/v1/mining-company/me — the company's own member record. */
export function getMyCompany() {
  return portalRequest('/me');
}

/** GET /api/v1/mining-company/minerals — mineral catalog for the production form. */
export function listCompanyMinerals() {
  return portalRequest('/minerals');
}

/** GET /api/v1/mining-company/productions */
export function listMyProductions() {
  return portalRequest('/productions');
}

/** POST /api/v1/mining-company/productions */
export function createProduction(request) {
  return portalRequest('/productions', { method: 'POST', json: request });
}

/** PUT /api/v1/mining-company/productions/{id} */
export function updateProduction(id, request) {
  return portalRequest(`/productions/${encodeURIComponent(id)}`, { method: 'PUT', json: request });
}

/** DELETE /api/v1/mining-company/productions/{id} */
export function deleteProduction(id) {
  return portalRequest(`/productions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** GET /api/v1/mining-company/contributions — Imisanzu from this company's sales. */
export function listMyContributions() {
  return portalRequest('/contributions');
}
