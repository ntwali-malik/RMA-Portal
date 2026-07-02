import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

const BASE = '/api/v1/employees';

async function employeeRequest(path = '', options = {}) {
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

export function listEmployees() {
  return employeeRequest();
}

export function listActiveEmployees() {
  return employeeRequest('/active');
}

export function createEmployee(payload) {
  return employeeRequest('', { method: 'POST', json: payload });
}

export function updateEmployee(id, payload) {
  return employeeRequest(`/${encodeURIComponent(id)}`, { method: 'PUT', json: payload });
}

export function deleteEmployee(id) {
  return employeeRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
