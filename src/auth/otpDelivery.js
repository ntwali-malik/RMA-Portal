/**
 * Maps backend {@code LoginChallengeResponse.message} to UI copy.
 * @param {string | undefined} serverMessage
 * @returns {'email' | 'console'}
 */
export function getOtpDeliveryMode(serverMessage) {
  const msg = String(serverMessage || '').toLowerCase();
  if (msg.includes('console') || msg.includes('dev fallback')) {
    return 'console';
  }
  return 'email';
}

/** @param {'email' | 'console'} mode */
export function otpDeliveryHint(mode) {
  if (mode === 'console') {
    return 'Check the server console for your login code if email did not arrive.';
  }
  return 'We sent your login code by email. Enter the 6-digit code from that message.';
}
