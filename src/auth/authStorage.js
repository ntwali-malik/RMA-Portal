const AUTH_TOKEN_KEY = 'rma_auth_token';
const PENDING_OTP_KEY = 'rma_pending_otp';
const LOGIN_CHALLENGE_KEY = 'rma_login_challenge';

export function setPendingOtpRequired() {
  try {
    sessionStorage.setItem(PENDING_OTP_KEY, '1');
  } catch {
    /* ignore */
  }
}

export function clearPendingOtp() {
  try {
    sessionStorage.removeItem(PENDING_OTP_KEY);
  } catch {
    /* ignore */
  }
}

export function isPendingOtp() {
  try {
    return sessionStorage.getItem(PENDING_OTP_KEY) === '1';
  } catch {
    return false;
  }
}

export function getStoredToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * @param {string} challengeId - UUID from POST login
 * @param {number} expiresInSeconds - server {@code expiresInSeconds}
 */
export function setLoginChallenge(challengeId, expiresInSeconds) {
  try {
    const sec = Math.max(0, Number(expiresInSeconds) || 0);
    const expiresAtMs = Date.now() + sec * 1000;
    sessionStorage.setItem(
      LOGIN_CHALLENGE_KEY,
      JSON.stringify({ challengeId: String(challengeId), expiresAtMs })
    );
  } catch {
    /* ignore */
  }
}

/** @returns {{ challengeId: string, expiresAtMs: number } | null} */
export function getLoginChallenge() {
  try {
    const raw = sessionStorage.getItem(LOGIN_CHALLENGE_KEY);
    if (!raw) {
      return null;
    }
    const o = JSON.parse(raw);
    if (!o || typeof o.challengeId !== 'string' || !o.challengeId) {
      return null;
    }
    return { challengeId: o.challengeId, expiresAtMs: Number(o.expiresAtMs) || 0 };
  } catch {
    return null;
  }
}

export function clearLoginChallenge() {
  try {
    sessionStorage.removeItem(LOGIN_CHALLENGE_KEY);
  } catch {
    /* ignore */
  }
}

export function clearStoredToken() {
  setStoredToken(null);
  clearPendingOtp();
  clearLoginChallenge();
}
