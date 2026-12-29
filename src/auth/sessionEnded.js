import { clearStoredToken, getStoredToken } from './authStorage';

const NOTICE_KEY = 'rma_session_notice';
let handled = false;

/**
 * The server checks the account on every request. When it answers 401 to a signed-in user
 * (account turned off, role changed, password changed, token expired), sign out and go to
 * the sign-in page with a short explanation, instead of leaving broken pages on screen.
 * @param {number | undefined} status
 * @param {unknown} body
 */
export function handleUnauthorizedResponse(status, body) {
  if (status !== 401 || handled || !getStoredToken()) return;
  handled = true;
  const serverText = body && typeof body === 'object' && typeof body.error === 'string' ? body.error : '';
  const notice =
    serverText === 'Account is not active'
      ? 'Your account is not active. Contact your RMA administrator.'
      : 'Your session has ended. Please sign in again.';
  try {
    sessionStorage.setItem(NOTICE_KEY, JSON.stringify({ notice, at: Date.now() }));
  } catch {
    /* private mode: the sign-in page simply shows no notice */
  }
  clearStoredToken();
  window.location.assign(`${process.env.PUBLIC_URL || ''}/login`);
}

const NOTICE_TTL_MS = 2 * 60 * 1000;

/**
 * The notice to show on the sign-in page, if the session ended in the last two minutes.
 * Pages may switch to sign-in more than once while signing out, so reading does not delete it.
 */
export function readSessionNotice() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(NOTICE_KEY) || 'null');
    if (!saved || typeof saved.notice !== 'string') return '';
    if (Date.now() - Number(saved.at) > NOTICE_TTL_MS) {
      sessionStorage.removeItem(NOTICE_KEY);
      return '';
    }
    return saved.notice;
  } catch {
    return '';
  }
}

/** Call when the person signs in again. */
export function clearSessionNotice() {
  try {
    sessionStorage.removeItem(NOTICE_KEY);
  } catch {
    /* ignore */
  }
}
