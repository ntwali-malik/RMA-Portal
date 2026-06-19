import { extractLoginToken } from './loginToken';
import { setMustChangePassword, setStoredToken, setStoredUserRole } from './authStorage';

/**
 * Persist token, role, and first-login password flag from an auth response.
 * @param {Record<string, unknown> | null | undefined} data
 * @returns {{ token: string | null, mustChangePassword: boolean }}
 */
export function applyAuthResponse(data) {
  const token = extractLoginToken(data);
  if (token) {
    setStoredToken(token);
  }
  const user = data?.user;
  if (user && typeof user === 'object' && user.role) {
    setStoredUserRole(user.role);
  }
  const mustChangePassword = Boolean(user && typeof user === 'object' && user.mustChangePassword);
  setMustChangePassword(mustChangePassword);
  return { token, mustChangePassword };
}

/** @param {Record<string, unknown> | null | undefined} user */
export function postLoginPath(user) {
  if (user && typeof user === 'object' && user.mustChangePassword) {
    return '/change-password';
  }
  return '/dashboard';
}
