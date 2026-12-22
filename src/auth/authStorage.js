const AUTH_TOKEN_KEY = 'rma_auth_token';
const USER_ROLE_KEY = 'rma_user_role';
const MUST_CHANGE_PASSWORD_KEY = 'rma_must_change_password';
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
 * @param {number} [resendAfterSeconds] - wait before a new code may be requested; until expiry when not given
 */
export function setLoginChallenge(challengeId, expiresInSeconds, resendAfterSeconds) {
  try {
    const sec = Math.max(0, Number(expiresInSeconds) || 0);
    const expiresAtMs = Date.now() + sec * 1000;
    const resendAtMs = Date.now() + (Number.isFinite(resendAfterSeconds) ? resendAfterSeconds : sec) * 1000;
    sessionStorage.setItem(
      LOGIN_CHALLENGE_KEY,
      JSON.stringify({ challengeId: String(challengeId), expiresAtMs, resendAtMs })
    );
  } catch {
    /* ignore */
  }
}

/** @returns {{ challengeId: string, expiresAtMs: number, resendAtMs: number } | null} */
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
    const expiresAtMs = Number(o.expiresAtMs) || 0;
    return { challengeId: o.challengeId, expiresAtMs, resendAtMs: Number(o.resendAtMs) || expiresAtMs };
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

export function setStoredUserRole(role) {
  try {
    const normalized = role == null ? '' : String(role).trim().toUpperCase();
    if (normalized) {
      localStorage.setItem(USER_ROLE_KEY, normalized);
    } else {
      localStorage.removeItem(USER_ROLE_KEY);
    }
  } catch {
    /* ignore quota / private mode */
  }
}

export function getStoredUserRole() {
  try {
    return localStorage.getItem(USER_ROLE_KEY);
  } catch {
    return null;
  }
}

export function setMustChangePassword(required) {
  try {
    if (required) {
      localStorage.setItem(MUST_CHANGE_PASSWORD_KEY, '1');
    } else {
      localStorage.removeItem(MUST_CHANGE_PASSWORD_KEY);
    }
  } catch {
    /* ignore */
  }
}

export function getMustChangePassword() {
  try {
    return localStorage.getItem(MUST_CHANGE_PASSWORD_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearStoredToken() {
  setStoredToken(null);
  setStoredUserRole(null);
  setMustChangePassword(false);
  clearPendingOtp();
  clearLoginChallenge();
}
