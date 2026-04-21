import { getStoredToken } from './authStorage';

function decodeBase64Url(input) {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return atob(padded);
  } catch {
    return null;
  }
}

export function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }
  const raw = decodeBase64Url(parts[1]);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getCurrentRole() {
  const payload = parseJwtPayload(getStoredToken());
  const role = payload?.role;
  return typeof role === 'string' ? role.toUpperCase() : null;
}

export function hasRole(...roles) {
  const currentRole = getCurrentRole();
  if (!currentRole) {
    return false;
  }
  return roles.some((role) => String(role || '').toUpperCase() === currentRole);
}

export function canManageMembers() {
  return hasRole('ADMIN');
}

/** Vouchers API is ADMIN-only (same access level as members and minerals). */
export function canAccessVouchers() {
  return hasRole('ADMIN');
}
