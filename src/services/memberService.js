import { getStoredToken } from '../auth/authStorage';
import { ApiError, applyApiTunnelHeaders, getUserApiBaseUrl } from './userService';

/**
 * API client for Spring {@code MemberController} ({@code /api/v1/members}).
 */
const MEMBERS_BASE_PATH = '/api/v1/members';

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown }} [options]
 */
async function memberRequest(path = '', options = {}) {
  const { json, headers: initHeaders, ...rest } = options;
  const url = `${getUserApiBaseUrl()}${MEMBERS_BASE_PATH}${path}`;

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

/** GET /api/v1/members */
export function listMembers() {
  return memberRequest();
}

/** GET /api/v1/members/{id} */
export function getMemberById(id) {
  return memberRequest(`/${encodeURIComponent(id)}`);
}

/** POST /api/v1/members */
export function createMember(createMemberRequest) {
  return memberRequest('', { method: 'POST', json: createMemberRequest });
}

/** PUT /api/v1/members/{id} */
export function updateMember(id, updateMemberRequest) {
  return memberRequest(`/${encodeURIComponent(id)}`, {
    method: 'PUT',
    json: updateMemberRequest,
  });
}

/** DELETE /api/v1/members/{id} */
export function deleteMember(id) {
  return memberRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

