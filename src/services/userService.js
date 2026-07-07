/**
 * API client for Spring {@code UserController} ({@code /api/users}).
 * Set {@code REACT_APP_API_BASE_URL} (e.g. http://localhost:8080) in {@code .env}.
 */

import { getStoredToken } from '../auth/authStorage';

const DEFAULT_BASE = 'https://counting-morality-crystal.ngrok-free.dev';

function getBaseUrl() {
  const base = process.env.REACT_APP_API_BASE_URL || DEFAULT_BASE;
  return base.replace(/\/$/, '');
}

function applyTunnelHeaders(headers) {
  if (getBaseUrl().includes('ngrok')) {
    headers['ngrok-skip-browser-warning'] = 'true';
  }
}

/** Default reads JWT from storage so requests work before {@link setUserServiceAuthTokenGetter} runs (child effects vs parent). */
/** @type {() => string | null | undefined} */
let getAccessToken = getStoredToken;

/**
 * Supply a function that returns the JWT (or null) for authenticated requests.
 * @param {() => string | null | undefined} fn
 */
export function setUserServiceAuthTokenGetter(fn) {
  getAccessToken = typeof fn === 'function' ? fn : getStoredToken;
}

export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {{ status: number, body?: unknown }} [details]
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = details.status;
    this.body = details.body;
  }
}

/**
 * @param {string} path
 * @param {RequestInit & { json?: unknown, skipJson?: boolean }} [options]
 */
async function request(path, options = {}) {
  const { json, skipJson, headers: initHeaders, ...rest } = options;
  const url = `${getBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;

  /** @type {HeadersInit} */
  const headers = { ...(initHeaders || {}) };

  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (json !== undefined && json !== null) {
    headers['Content-Type'] = 'application/json';
  }

  applyTunnelHeaders(headers);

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

  if (skipJson) {
    return { response: res, body };
  }

  return body;
}

/**
 * @param {string} path
 * @param {FormData} formData
 * @param {RequestInit} [init]
 */
async function requestFormData(path, formData, init = {}) {
  const url = `${getBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = { ...(init.headers || {}) };
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  applyTunnelHeaders(headers);
  // Let browser set multipart boundary — do not set Content-Type

  const res = await fetch(url, {
    method: 'PUT',
    ...init,
    headers,
    body: formData,
  });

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
      (body && typeof body === 'object' && body.message) ||
      res.statusText ||
      'Request failed';
    throw new ApiError(String(message), { status: res.status, body });
  }

  return body;
}

// --- Users (CRUD + admin) ---

/** @returns {Promise<object[]>} */
export function findAllUsers() {
  return request('/api/v1/users');
}

/** @returns {Promise<object[]>} */
export function findPendingApprovalUsers() {
  return request('/api/users/pending');
}

/**
 * @param {string} id - UUID
 * @returns {Promise<object>}
 */
export function findUserById(id) {
  return request(`/api/v1/users/${encodeURIComponent(id)}`);
}

/**
 * @param {object} user - {@code User} JSON (password required for create)
 * @returns {Promise<object>}
 */
export function createUser(user) {
  return request('/api/v1/users', { method: 'POST', json: user });
}

/**
 * @param {string} id
 * @param {object} user
 * @returns {Promise<object>}
 */
export function updateUser(id, user) {
  return request(`/api/v1/users/${encodeURIComponent(id)}`, { method: 'PUT', json: user });
}

/**
 * @param {string} id
 * @returns {Promise<null>}
 */
export function deleteUser(id) {
  return request(`/api/v1/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/**
 * @param {string} id - UUID
 * @param {{ role?: string } | null} [approveUserRequest]
 * @returns {Promise<object>}
 */
export function approveUser(id, approveUserRequest = null) {
  return request(`/api/users/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    json: approveUserRequest == null ? {} : approveUserRequest,
  });
}

/**
 * @param {string} id - UUID
 * @returns {Promise<object>}
 */
export function rejectUser(id) {
  return request(`/api/users/${encodeURIComponent(id)}/reject`, { method: 'POST', json: {} });
}

// --- Auth / signup / session ---

/**
 * Step 1: password check → OTPs emailed & SMS’d. Returns {@code challengeId}, {@code expiresInSeconds} (no JWT yet).
 * @param {{ email: string, password: string }} loginRequest
 * @returns {Promise<{ challengeId: string, expiresInSeconds: number, message?: string }>}
 */
export async function login(loginRequest) {
  return request('/api/users/login', { method: 'POST', json: loginRequest });
}

/**
 * Step 2: one code — must match the OTP sent to email <em>or</em> the one sent to SMS. Returns JWT {@code accessToken}.
 * @param {{ challengeId: string, otp: string }} body
 * @returns {Promise<{ accessToken: string, user: object }>}
 */
export function verifyLoginOtp(body) {
  return request('/api/users/login/verify', {
    method: 'POST',
    json: body,
  });
}

/**
 * Resend OTP for an active login challenge (no password required).
 * @param {{ challengeId: string }} body
 * @returns {Promise<{ challengeId: string, expiresInSeconds: number, message?: string }>}
 */
export function resendLoginOtp(body) {
  return request('/api/users/login/resend', {
    method: 'POST',
    json: body,
  });
}

/**
 * Self-service registration (backend sets PENDING_APPROVAL).
 * @param {object} user - {@code User} fields: email, password, optional firstName, lastName, role, department, …
 * @returns {Promise<{ message?: string, user?: object }>} shape depends on {@code SignupResponse} serialization
 */
export function signUp(user) {
  return request('/api/users/signup', { method: 'POST', json: user });
}

/**
 * Current user + permission names (Bearer token).
 * @returns {Promise<{ user: object, permissions: string[] }>}
 */
export function getCurrentUser() {
  return request('/api/users/me');
}

/**
 * @param {{ currentPassword: string, newPassword: string }} body
 * @returns {Promise<{ accessToken?: string, user?: object }>}
 */
export function changePassword(body) {
  return request('/api/users/me/change-password', { method: 'POST', json: body });
}

/**
 * @param {{ email: string }} body
 * @returns {Promise<{ message: string }>}
 */
export function requestPasswordReset(body) {
  return request('/api/users/forgot-password', { method: 'POST', json: body });
}

/**
 * @param {string} token
 * @returns {Promise<{ valid: boolean }>}
 */
export function validatePasswordResetToken(token) {
  return request(`/api/users/reset-password/validate?token=${encodeURIComponent(token)}`);
}

/**
 * @param {{ token: string, newPassword: string }} body
 * @returns {Promise<{ message: string }>}
 */
export function resetPassword(body) {
  return request('/api/users/reset-password', { method: 'POST', json: body });
}

/**
 * @param {{
 *   firstName?: string,
 *   lastName?: string,
 *   email?: string,
 *   phone?: string | null,
 *   currentPassword?: string,
 *   newPassword?: string,
 * }} updateProfileRequest
 * @returns {Promise<object>} updated {@code User}
 */
export function updateProfile(updateProfileRequest) {
  return request('/api/users/me', { method: 'PUT', json: updateProfileRequest });
}

// --- Avatars ---

/**
 * @param {File | Blob} file - multipart field name {@code file}
 * @returns {Promise<object>} updated {@code User}
 */
export function uploadMyAvatar(file) {
  const fd = new FormData();
  fd.append('file', file);
  return requestFormData('/api/users/me/avatar', fd);
}

/** @returns {Promise<object>} updated {@code User} */
export function deleteMyAvatar() {
  return request('/api/users/me/avatar', { method: 'DELETE' });
}

/**
 * @returns {Promise<Blob>}
 */
export async function getMyAvatarBlob() {
  const url = `${getBaseUrl()}/api/users/me/avatar`;
  const headers = {};
  const token = getAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  applyTunnelHeaders(headers);
  const res = await fetch(url, { headers });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new ApiError(res.statusText || 'Failed to load avatar', { status: res.status });
  }
  return res.blob();
}

/**
 * Public-ish avatar by user id (for {@code <img src={...}>} you may prefer a direct URL).
 * @param {string} id - UUID
 * @returns {Promise<Blob | null>}
 */
export async function getUserAvatarBlob(id) {
  const url = `${getBaseUrl()}/api/users/${encodeURIComponent(id)}/avatar`;
  const res = await fetch(url);
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new ApiError(res.statusText || 'Failed to load avatar', { status: res.status });
  }
  return res.blob();
}

/**
 * URL suitable for {@code <img src="..." />} if the browser can send cookies / no JWT is required.
 * If your API requires Bearer tokens for this endpoint, use {@link getUserAvatarBlob} and an object URL instead.
 * @param {string} id - UUID
 */
export function getUserAvatarUrl(id) {
  return `${getBaseUrl()}/api/users/${encodeURIComponent(id)}/avatar`;
}

/**
 * @returns {string} URL for current user's avatar (Bearer not attached by img tag — prefer blob + object URL if 401)
 */
export function getMyAvatarUrl() {
  return `${getBaseUrl()}/api/users/me/avatar`;
}

export { getBaseUrl as getUserApiBaseUrl, applyTunnelHeaders as applyApiTunnelHeaders };
