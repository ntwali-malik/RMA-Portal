import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import {
  clearLoginChallenge,
  clearPendingOtp,
  clearStoredToken,
  getLoginChallenge,
  isPendingOtp,
  setLoginChallenge,
} from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { applyAuthResponse, postLoginPath } from '../auth/authSessionHelpers';
import { extractLoginToken } from '../auth/loginToken';
import { getOtpDeliveryMode, otpDeliveryHint } from '../auth/otpDelivery';
import { resendLoginOtp, verifyLoginOtp } from '../services/userService';
import './verifyOtp.css';

const OTP_LEN = Number(process.env.REACT_APP_OTP_LENGTH) || 6;

function emptyDigits() {
  return Array.from({ length: OTP_LEN }, () => '');
}

function OtpIllustration() {
  return (
    <div className="otp-illu" aria-hidden>
      <svg viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="80" cy="80" r="62" stroke="#DCE5E1" strokeWidth="1.5" />
        <circle cx="80" cy="80" r="48" stroke="#E8EFEC" strokeWidth="1.5" />
        <circle cx="80" cy="80" r="36" fill="#F3F8F6" />
        <path
          d="M80 46 103 54v24c0 18-13.3 30.1-23 35-9.7-4.9-23-17-23-35V54l23-8z"
          fill="url(#otpShield)"
        />
        <path d="M71 76v-6a9 9 0 0 1 18 0v6" stroke="white" strokeWidth="3" strokeLinecap="round" />
        <rect x="67" y="76" width="26" height="22" rx="5" fill="white" />
        <circle cx="80" cy="87" r="3.4" fill="#0f6657" />
        <rect x="78.7" y="89.7" width="2.6" height="5.6" rx="1.3" fill="#0f6657" />
        <circle cx="106" cy="101" r="15" fill="#1ea672" stroke="#F8FFFC" strokeWidth="4" />
        <path d="m99.6 101.5 4.1 4.2 8-8" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        <defs>
          <linearGradient id="otpShield" x1="57" y1="46" x2="108" y2="112" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0f6657" />
            <stop offset="1" stopColor="#0b5a4c" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

function formatCountdown(totalSec) {
  const s = Math.max(0, totalSec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export default function VerifyOtpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const maskedHint = location.state?.maskedContact;
  const serverMessage = location.state?.serverMessage;
  const deliveryMode = getOtpDeliveryMode(serverMessage);

  const [challenge, setChallenge] = useState(() => getLoginChallenge());

  const [digits, setDigits] = useState(emptyDigits);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [shake, setShake] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil(((getLoginChallenge()?.expiresAtMs ?? 0) - Date.now()) / 1000))
  );

  const inputRefs = useRef([]);

  useEffect(() => {
    if (!isPendingOtp() || !challenge?.challengeId) {
      navigate('/login', { replace: true });
    }
  }, [navigate, challenge?.challengeId]);

  useEffect(() => {
    const expiresAtMs = challenge?.expiresAtMs ?? 0;
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [challenge?.expiresAtMs]);

  const expired = secondsLeft <= 0;
  const canResend = expired && !verifying && !resending;

  const focusIndex = useCallback((i) => {
    const el = inputRefs.current[i];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  useEffect(() => {
    requestAnimationFrame(() => focusIndex(0));
  }, [focusIndex]);

  const applyOtpString = useCallback(
    (raw) => {
      const only = String(raw).replace(/\D/g, '').slice(0, OTP_LEN);
      const next = emptyDigits();
      for (let i = 0; i < only.length; i += 1) next[i] = only[i];
      setDigits(next);
      requestAnimationFrame(() =>
        focusIndex(only.length >= OTP_LEN ? OTP_LEN - 1 : only.length)
      );
    },
    [focusIndex]
  );

  function handleChange(index, value) {
    const d = value.replace(/\D/g, '').slice(-1);
    setError('');
    setInfo('');
    setDigits((prev) => {
      const next = [...prev];
      next[index] = d;
      return next;
    });
    if (d && index < OTP_LEN - 1) focusIndex(index + 1);
  }

  function handleKeyDown(index, e) {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault();
      focusIndex(index - 1);
    }
    if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusIndex(index - 1);
    }
    if (e.key === 'ArrowRight' && index < OTP_LEN - 1) {
      e.preventDefault();
      focusIndex(index + 1);
    }
  }

  function handlePaste(e) {
    e.preventDefault();
    applyOtpString(e.clipboardData.getData('text'));
  }

  const code = digits.join('');

  function triggerShake() {
    setShake(true);
    setTimeout(() => setShake(false), 600);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (expired) {
      setError('This code has expired. Tap Resend Code to receive a new one.');
      triggerShake();
      return;
    }
    if (!challenge?.challengeId) {
      setError('Session expired. Return to sign in.');
      navigate('/login', { replace: true });
      return;
    }
    if (code.length !== OTP_LEN) {
      setError(`Enter all ${OTP_LEN} digits.`);
      triggerShake();
      return;
    }
    setVerifying(true);
    try {
      const data = await verifyLoginOtp({ challengeId: challenge.challengeId, otp: code });
      const nextToken = extractLoginToken(data);
      if (!nextToken) {
        setError('Verified but no access token in response.');
        triggerShake();
        return;
      }
      applyAuthResponse(data);
      clearLoginChallenge();
      clearPendingOtp();
      navigate(postLoginPath(data?.user), { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
      setDigits(emptyDigits());
      triggerShake();
      focusIndex(0);
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (!canResend || !challenge?.challengeId) {
      return;
    }
    setError('');
    setInfo('');
    setResending(true);
    try {
      const data = await resendLoginOtp({ challengeId: challenge.challengeId });
      const nextChallengeId =
        data && typeof data.challengeId === 'string' && data.challengeId
          ? data.challengeId
          : challenge.challengeId;
      const expiresInSeconds = Number(data?.expiresInSeconds) || 0;
      setLoginChallenge(nextChallengeId, expiresInSeconds);
      const nextChallenge = getLoginChallenge();
      setChallenge(nextChallenge);
      setDigits(emptyDigits());
      setSecondsLeft(Math.max(0, expiresInSeconds));
      setInfo(
        typeof data?.message === 'string' && data.message
          ? data.message
          : 'A new verification code has been sent.'
      );
      focusIndex(0);
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setResending(false);
    }
  }

  function handleClose() {
    clearStoredToken();
    navigate('/login', { replace: true });
  }

  return (
    <AuthLayout>
      <div className="otp-card">
        <button
          type="button"
          className="otp-close"
          onClick={handleClose}
          aria-label="Cancel and go back"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M18 6L6 18M6 6l12 12"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <OtpIllustration />

        <h1 className="otp-title">Two-Factor Authentication</h1>
        <p className="otp-sub">We&apos;ve sent a {OTP_LEN}-digit verification code to</p>
        <p className="otp-contact">
          <span className="otp-contact-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <rect x="3" y="5" width="18" height="14" rx="2.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </span>
          {maskedHint || otpDeliveryHint(deliveryMode)}
        </p>
        <p className="otp-note">Enter the code from the email to continue.</p>

        <div className="otp-alerts">
          {info ? <div className="auth-form-success" role="status">{info}</div> : null}
          {error ? <div className="auth-form-error" role="alert">{error}</div> : null}
        </div>

        <form onSubmit={handleSubmit}>
          <div
            className={`otp-inputs${shake ? ' otp-inputs--shake' : ''}`}
            onPaste={handlePaste}
          >
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                className="otp-digit"
                type="text"
                inputMode="numeric"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                maxLength={1}
                value={d}
                data-filled={d ? 'true' : undefined}
                aria-label={`Digit ${i + 1} of ${OTP_LEN}`}
                disabled={verifying || expired}
                onChange={(e) => handleChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
              />
            ))}
          </div>

          <div className="otp-security" role="status" aria-live="polite">
            <span className="otp-security-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 3 5 6v6c0 4.8 3.4 8.1 7 9 3.6-.9 7-4.2 7-9V6l-7-3z" fill="none" stroke="currentColor" strokeWidth="1.8" />
                <path d="m9.4 12 1.8 1.8 3.8-3.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span>
              For your security, the verification code is valid for <strong>{formatCountdown(secondsLeft)}</strong>.
            </span>
          </div>

          <div className="otp-submit-wrap">
            <button
              type="submit"
              className="otp-submit"
              disabled={verifying || expired || code.length !== OTP_LEN}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              {verifying ? 'Verifying...' : 'Continue Securely'}
            </button>
          </div>

          <div className="otp-divider" aria-hidden="true">
            <span>OR</span>
          </div>

          <div className="otp-resend-wrap">
            <button
              type="button"
              className="otp-resend"
              onClick={handleResend}
              disabled={!canResend}
            >
              <span aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="M21 12a9 9 0 1 1-3.2-6.9M21 4v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {resending ? 'Sending...' : 'Resend Code'}
            </button>
          </div>

          <p className="otp-resend-hint">
            {expired
              ? 'You can request a new code now.'
              : `You can request a new code after ${formatCountdown(secondsLeft)}.`}
          </p>
        </form>
      </div>
    </AuthLayout>
  );
}
