/** Inactivity sign-out — override via REACT_APP_SESSION_IDLE_MS / REACT_APP_SESSION_IDLE_WARNING_MS */
export const SESSION_IDLE_MS =
  Number(process.env.REACT_APP_SESSION_IDLE_MS) || 5 * 60 * 1000;

export const SESSION_IDLE_WARNING_MS =
  Number(process.env.REACT_APP_SESSION_IDLE_WARNING_MS) || 60 * 1000;

export const SESSION_PUBLIC_PATHS = new Set([
  '/login',
  '/signup',
  '/verify-otp',
  '/forgot-password',
  '/reset-password',
]);

export function isSessionProtectedPath(pathname) {
  return Boolean(pathname) && !SESSION_PUBLIC_PATHS.has(pathname);
}
