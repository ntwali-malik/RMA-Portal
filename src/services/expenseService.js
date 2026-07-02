import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/expenses';

async function expenseRequest(path = '', options = {}) {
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

export function listExpenses() {
  return expenseRequest();
}

export function getExpense(id) {
  return expenseRequest(`/${encodeURIComponent(id)}`);
}

export function createExpense(payload) {
  return expenseRequest('', { method: 'POST', json: payload });
}

export function updateExpense(id, payload) {
  return expenseRequest(`/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

export function deleteExpense(id) {
  return expenseRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function financeReviewExpense(id, payload) {
  return expenseRequest(`/${encodeURIComponent(id)}/finance-review`, { method: 'POST', json: payload });
}

export function exsecReviewExpense(id, payload) {
  return expenseRequest(`/${encodeURIComponent(id)}/exsec-review`, { method: 'POST', json: payload });
}

export function chairmanReviewExpense(id, payload) {
  return expenseRequest(`/${encodeURIComponent(id)}/chairman-review`, { method: 'POST', json: payload });
}

export function markExpensePaid(id) {
  return expenseRequest(`/${encodeURIComponent(id)}/mark-paid`, { method: 'POST' });
}

export async function downloadExpenseAttachment(id, fileName = 'expense-attachment.pdf') {
  const url = `${getUserApiBaseUrl()}${BASE}/${encodeURIComponent(id)}/attachment`;
  const headers = {};
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  applyApiTunnelHeaders(headers);
  const res = await fetch(url, { headers });

  if (!res.ok) {
    let body = null;
    try {
      body = await res.text();
    } catch {
      body = null;
    }
    throw new ApiError(body || res.statusText || 'Download failed', { status: res.status, body });
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

