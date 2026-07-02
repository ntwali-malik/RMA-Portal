import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/transaction-batches';

async function transactionBatchRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${BASE}${path}`;

  const headers = { ...(initHeaders || {}) };
  const token = getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json !== undefined && json !== null) headers['Content-Type'] = 'application/json';
  applyApiTunnelHeaders(headers);

  const res = await fetch(url, {
    ...rest,
    headers,
    body: json !== undefined && json !== null ? JSON.stringify(json) : rest.body,
  });

  if (res.status === 204) return null;

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  let body;
  try {
    body = isJson ? JSON.parse((await res.text()) || 'null') : await res.text();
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

/** Used when saving mineral contributions (one purchase batch per save). */
export function createTransactionBatch(payload) {
  return transactionBatchRequest('', { method: 'POST', json: payload });
}
