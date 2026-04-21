import { ApiError } from '../services/userService';

const STATUS_MESSAGES = {
  PENDING_APPROVAL:
    'Your account is waiting for administrator approval. You will be able to sign in once it is approved.',
  INACTIVE: 'This account is inactive. Contact an administrator if you need access.',
  SUSPENDED: 'This account has been suspended. Contact an administrator.',
};

/**
 * @param {unknown} err
 * @returns {string}
 */
export function getAuthErrorMessage(err) {
  if (err instanceof ApiError) {
    const body = err.body;
    if (body && typeof body === 'object') {
      const code = body.status ?? body.code ?? body.error;
      if (typeof code === 'string' && STATUS_MESSAGES[code]) {
        return STATUS_MESSAGES[code];
      }
      if (typeof body.message === 'string' && body.message) {
        return body.message;
      }
    }
    if (err.status === 401) {
      return 'Invalid email or password.';
    }
    if (err.status === 403) {
      return typeof err.message === 'string' && err.message !== 'Request failed'
        ? err.message
        : 'You are not allowed to sign in.';
    }
    if (err.status === 409) {
      return 'An account with this email already exists.';
    }
    if (err.status === 400) {
      return 'Please check your details and try again.';
    }
    if (err.message) {
      return err.message;
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Something went wrong. Please try again.';
}
