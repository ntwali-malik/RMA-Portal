/**
 * Maps backend {@code LoginChallengeResponse.message} to UI copy.
 * @param {string | undefined} serverMessage
 * @returns {'both' | 'email' | 'phone'}
 */
export function getOtpDeliveryMode(serverMessage) {
  const msg = String(serverMessage || '').toLowerCase();
  if (msg.includes('phone only') || msg.includes('email could not')) {
    return 'phone';
  }
  if (msg.includes('email only') || msg.includes('sms could not')) {
    return 'email';
  }
  if (msg.includes('email and phone')) {
    return 'both';
  }
  return 'both';
}

/** @param {'both' | 'email' | 'phone'} mode */
export function otpDeliveryHint(mode) {
  switch (mode) {
    case 'phone':
      return 'We sent your login code by SMS. Enter the 6-digit code from that message.';
    case 'email':
      return 'We sent your login code by email. Enter the 6-digit code from that message.';
    default:
      return 'We sent the same 6-digit code to your email and phone. Enter it below.';
  }
}
