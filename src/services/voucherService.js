import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/vouchers';

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown }} [options]
 */
async function voucherRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${BASE}${path}`;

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

/** GET /api/v1/vouchers/member-options */
export function listMemberOptions() {
  return voucherRequest('/member-options');
}

/** GET /api/v1/vouchers/field-agent-options (ADMIN) */
export function listFieldAgentOptions() {
  return voucherRequest('/field-agent-options');
}

/** GET /api/v1/vouchers/page-options — members, field agents, minerals */
export function loadVoucherPageOptions() {
  return voucherRequest('/page-options');
}

/** GET /api/v1/vouchers */
export function listVouchers() {
  return voucherRequest();
}

/** GET /api/v1/vouchers/{id} */
export function getVoucherById(id) {
  return voucherRequest(`/${encodeURIComponent(id)}`);
}

/** POST /api/v1/vouchers */
export function createVoucher(payload) {
  return voucherRequest('', { method: 'POST', json: payload });
}

/** PUT /api/v1/vouchers/{id} */
export function updateVoucher(id, payload) {
  return voucherRequest(`/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

/** DELETE /api/v1/vouchers/{id} */
export function deleteVoucher(id) {
  return voucherRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
