/**
 * Pulls JWT (or similar) from various Spring / Jackson login response shapes.
 */
export function extractLoginToken(data) {
  if (data == null || typeof data !== 'object') {
    return null;
  }

  const direct = [
    data.token,
    data.accessToken,
    data.access_token,
    data.jwt,
    data.jwtToken,
    data.bearerToken,
  ];

  for (const v of direct) {
    if (typeof v === 'string' && v.trim().length > 0) {
      return v.trim();
    }
  }

  if (typeof data.authorization === 'string' && data.authorization.startsWith('Bearer ')) {
    return data.authorization.slice(7).trim();
  }

  if (data.data != null && typeof data.data === 'object' && data.data !== data) {
    const nested = extractLoginToken(data.data);
    if (nested) {
      return nested;
    }
  }

  return null;
}

/**
 * @param {object | null | undefined} data
 * @returns {string}
 */
export function loginResponseDebugHint(data) {
  if (data == null || typeof data !== 'object') {
    return 'Response body was empty or not JSON.';
  }
  const keys = Object.keys(data);
  if (keys.length === 0) {
    return 'Response JSON was an empty object {}.';
  }
  return `Received JSON keys: ${keys.join(', ')}. Add a matching field in extractLoginToken() or rename your backend property to "token" or "accessToken".`;
}
