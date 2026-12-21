import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/trader-monthly-contribution-fees';

async function feeRequest(path = '', options = {}) {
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
    const message = typeof body === 'string' && body
      ? body
      : body?.message || body?.error || res.statusText || 'Request failed';
    throw new ApiError(message, res.status, body);
  }

  return body;
}

export function listTraderMonthlyContributionFees(month) {
  const q = new URLSearchParams({ month });
  return feeRequest(`?${q.toString()}`);
}

export function getTraderMonthlyContributionSummary(month) {
  const q = new URLSearchParams({ month });
  return feeRequest(`/summary?${q.toString()}`);
}

/**
 * @param {number|string} traderId
 * @param {string} month YYYY-MM
 * @param {{ amount?: number|string, paymentDate?: string, paymentMethod?: string, referenceNumber?: string, notes?: string }} payload
 */
export function recordTraderMonthlyContribution(traderId, month, payload = {}) {
  const q = new URLSearchParams({ month });
  return feeRequest(`/traders/${encodeURIComponent(traderId)}/record?${q.toString()}`, {
    method: 'POST',
    json: payload,
  });
}

export function clearTraderMonthlyContribution(feeId) {
  return feeRequest(`/${encodeURIComponent(feeId)}`, { method: 'DELETE' });
}
