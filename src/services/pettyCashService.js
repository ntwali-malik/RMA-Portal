import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/petty-cash';

async function pettyCashRequest(path = '', options = {}) {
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

export function getPettyCashWallet() {
  return pettyCashRequest('/wallet');
}

export function listPettyCashLedger() {
  return pettyCashRequest('/ledger');
}

export function listAwaitingDisbursement() {
  return pettyCashRequest('/awaiting-disbursement');
}

export function fundPettyCash(payload) {
  return pettyCashRequest('/fundings', { method: 'POST', json: payload });
}

export function disburseFromRequest(expenseId, payload = {}) {
  return pettyCashRequest(`/disburse/${encodeURIComponent(expenseId)}`, {
    method: 'POST',
    json: payload,
  });
}

export function recordPettyCashSpending(payload) {
  return pettyCashRequest('/spending', { method: 'POST', json: payload });
}

export function updatePettyCashLedgerEntry(id, payload) {
  return pettyCashRequest(`/ledger/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

export function deletePettyCashLedgerEntry(id) {
  return pettyCashRequest(`/ledger/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
