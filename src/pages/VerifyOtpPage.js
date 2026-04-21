import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import {
  clearLoginChallenge,
  clearPendingOtp,
  clearStoredToken,
  getLoginChallenge,
  isPendingOtp,
  setStoredToken,
} from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { extractLoginToken } from '../auth/loginToken';
import { verifyLoginOtp } from '../services/userService';
import './verifyOtp.css';

const OTP_LEN = Number(process.env.REACT_APP_OTP_LENGTH) || 6;

function emptyDigits() {
  return Array.from({ length: OTP_LEN }, () => '');
}

function OtpLockIllustration() {
  return (
    <div className="otp-illu" aria-hidden>
      <svg viewBox="0 0 120 100" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M38 42V32c0-12.15 9.85-22 22-22s22 9.85 22 22v10"
          stroke="#14284a"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <rect x="28" y="42" width="64" height="48" rx="10" fill="#f0f4f8" stroke="#14284a" strokeWidth="3" />
        <circle cx="60" cy="66" r="6" fill="#2d6a4f" />
        <path
          d="M78 28c6 2 10 8 10 14v6"
          stroke="#c9a227"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M88 48l8 14h-6l-4-8"
          stroke="#c9a227"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="#fef9e8"
        />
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

  const challenge = useMemo(() => getLoginChallenge(), []);

  const [digits, setDigits] = useState(emptyDigits);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil(((challenge?.expiresAtMs ?? 0) - Date.now()) / 1000))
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

  const focusIndex = useCallback((i) => {
    const el = inputRefs.current[i];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  const applyOtpString = useCallback(
    (raw) => {
      const only = String(raw).replace(/\D/g, '').slice(0, OTP_LEN);
      const next = emptyDigits();
      for (let i = 0; i < only.length; i += 1) {
        next[i] = only[i];
      }
      setDigits(next);
      requestAnimationFrame(() => focusIndex(only.length >= OTP_LEN ? OTP_LEN - 1 : only.length));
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
    if (d && index < OTP_LEN - 1) {
      focusIndex(index + 1);
    }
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
    const text = e.clipboardData.getData('text');
    applyOtpString(text);
  }

  const code = digits.join('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (expired) {
      setError('This code has expired. Sign in again to receive new ones.');
      return;
    }
    if (!challenge?.challengeId) {
      setError('Session expired. Return to sign in.');
      navigate('/login', { replace: true });
      return;
    }
    if (code.length !== OTP_LEN) {
      setError(`Enter all ${OTP_LEN} digits.`);
      return;
    }
    setVerifying(true);
    try {
      const data = await verifyLoginOtp({
        challengeId: challenge.challengeId,
        otp: code,
      });
      const nextToken = extractLoginToken(data);
      if (!nextToken) {
        setError('Verified but no access token in response.');
        return;
      }
      setStoredToken(nextToken);
      clearLoginChallenge();
      clearPendingOtp();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
      setDigits(emptyDigits());
      focusIndex(0);
    } finally {
      setVerifying(false);
    }
  }

  function handleResend() {
    clearStoredToken();
    navigate('/login', {
      replace: true,
      state: {
        signupNotice: 'Sign in again with your password to receive new email and SMS codes.',
      },
    });
  }

  function handleClose() {
    clearStoredToken();
    navigate('/login', { replace: true });
  }

  return (
    <AuthLayout>
      <div className="otp-card">
        <button type="button" className="otp-close" onClick={handleClose} aria-label="Cancel and go back">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M18 6L6 18M6 6l12 12"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <OtpLockIllustration />

        <h1 className="otp-title">Enter verification code</h1>
        <p className="otp-sub">
          We sent codes to your <strong>email</strong> and <strong>phone</strong> (they may differ). Use{' '}
          <strong>either</strong> code here — one is enough to sign in.
          {maskedHint ? ` ${maskedHint}` : ''}
        </p>
        {serverMessage ? (
          <p className="otp-sub" style={{ marginTop: '-0.25rem' }}>
            {serverMessage}
          </p>
        ) : null}

        <div
          className={`otp-timer${expired ? ' otp-timer--expired' : ''}`}
          role="status"
          aria-live="polite"
        >
          {expired ? 'Code expired — sign in again to continue.' : `Time remaining: ${formatCountdown(secondsLeft)}`}
        </div>

        {info ? (
          <div className="auth-form-success" role="status" style={{ marginBottom: '0.75rem' }}>
            {info}
          </div>
        ) : null}

        {error ? (
          <div className="auth-form-error" role="alert" style={{ marginBottom: '0.75rem' }}>
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit}>
          <div className="otp-inputs" onPaste={handlePaste}>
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
                aria-label={`Digit ${i + 1} of ${OTP_LEN}`}
                disabled={verifying || expired}
                onChange={(e) => handleChange(i, e.target.value)}
                onKeyDown={(e) => handleKeyDown(i, e)}
              />
            ))}
          </div>

          <div className="otp-resend-wrap">
            <button type="button" className="otp-resend" onClick={handleResend} disabled={verifying}>
              New codes (sign in again)
            </button>
          </div>

          <button
            type="submit"
            className="otp-submit"
            disabled={verifying || expired || code.length !== OTP_LEN}
          >
            {verifying ? 'Verifying…' : 'Verify & continue'}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
