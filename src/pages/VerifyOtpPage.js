import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AuthShell, { authLinkClass, SubmitButton } from '../auth/AuthShell';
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
import { Alert, btn, cx, Icon, Spinner } from '../components/ui/tw';

const OTP_LEN = Number(process.env.REACT_APP_OTP_LENGTH) || 6;

function emptyDigits() {
  return Array.from({ length: OTP_LEN }, () => '');
}

function formatCountdown(totalSec) {
  const s = Math.max(0, totalSec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function secondsUntil(ms) {
  return Math.max(0, Math.ceil(((ms ?? 0) - Date.now()) / 1000));
}

export default function VerifyOtpPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const contact = location.state?.contact;
  const serverMessage = location.state?.serverMessage;
  const deliveryMode = getOtpDeliveryMode(serverMessage);

  const [challenge, setChallenge] = useState(() => getLoginChallenge());

  const [digits, setDigits] = useState(emptyDigits);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => secondsUntil(challenge?.expiresAtMs));
  const [resendIn, setResendIn] = useState(() => secondsUntil(challenge?.resendAtMs));

  const inputRefs = useRef([]);

  useEffect(() => {
    if (!isPendingOtp() || !challenge?.challengeId) {
      navigate('/login', { replace: true });
    }
  }, [navigate, challenge?.challengeId]);

  useEffect(() => {
    const tick = () => {
      setSecondsLeft(secondsUntil(challenge?.expiresAtMs));
      setResendIn(secondsUntil(challenge?.resendAtMs));
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [challenge?.expiresAtMs, challenge?.resendAtMs]);

  const expired = secondsLeft <= 0;
  const canResend = (expired || resendIn <= 0) && !verifying && !resending;

  const focusIndex = useCallback((i) => {
    const el = inputRefs.current[i];
    if (el) {
      el.focus();
      el.select();
    }
  }, []);

  // The boxes are disabled while checking or expired, so focus only once they can be used again.
  useEffect(() => {
    if (!verifying && !expired) focusIndex(0);
  }, [focusIndex, verifying, expired]);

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

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (expired) {
      setError('This code has expired. Request a new one.');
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
      const data = await verifyLoginOtp({ challengeId: challenge.challengeId, otp: code });
      const nextToken = extractLoginToken(data);
      if (!nextToken) {
        setError('Verified but no access token in response.');
        return;
      }
      applyAuthResponse(data);
      clearLoginChallenge();
      clearPendingOtp();
      navigate(postLoginPath(data?.user), { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
      setDigits(emptyDigits());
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
      setLoginChallenge(nextChallengeId, expiresInSeconds, data?.resendAfterSeconds);
      const nextChallenge = getLoginChallenge();
      setChallenge(nextChallenge);
      setDigits(emptyDigits());
      setSecondsLeft(secondsUntil(nextChallenge?.expiresAtMs));
      setResendIn(secondsUntil(nextChallenge?.resendAtMs));
      setInfo(
        typeof data?.message === 'string' && data.message
          ? data.message
          : 'A new verification code has been sent.'
      );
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

  const emailed = deliveryMode === 'email';

  return (
    <AuthShell
      headline="One last step to sign in"
      blurb="We confirm it is really you each time you sign in."
      title={emailed ? 'Check your email' : 'Enter your code'}
      subtitle={emailed ? (
        <>
          We sent a {OTP_LEN}-digit code to{' '}
          <strong className="font-semibold text-ink-heading [overflow-wrap:anywhere]">{contact || 'your email address'}</strong>.
          Enter it below to finish signing in.
        </>
      ) : null}
      footer={(
        <button
          type="button"
          onClick={handleClose}
          className={cx(authLinkClass, 'inline-flex cursor-pointer items-center gap-1.5 bg-transparent p-0 text-sm')}
        >
          <Icon name="back" className="h-4 w-4" />
          Back to sign in
        </button>
      )}
    >
      {!emailed ? <Alert tone="warning">{otpDeliveryHint(deliveryMode)}</Alert> : null}
      {info ? <Alert tone="success">{info}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}
      {expired && !error ? <Alert tone="warning">This code has expired. Request a new one to continue.</Alert> : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <div
            role="group"
            aria-label="Verification code"
            className="grid gap-2 sm:gap-2.5"
            style={{ gridTemplateColumns: `repeat(${OTP_LEN}, minmax(0, 1fr))` }}
            onPaste={handlePaste}
          >
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  inputRefs.current[i] = el;
                }}
                className={cx(
                  'h-14 w-full rounded-rma border bg-surface p-0 text-center text-2xl font-semibold tabular-nums text-ink-heading outline-none transition',
                  'focus:border-primary focus:ring-4 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-ink-faint',
                  error ? 'border-danger' : d ? 'border-primary' : 'border-border'
                )}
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
          {!expired ? (
            <p className="m-0 mt-3 flex items-center gap-1.5 text-sm text-ink-muted">
              <Icon name="clock" className="h-4 w-4" />
              <span>
                Code expires in <strong className="font-semibold tabular-nums text-ink-heading">{formatCountdown(secondsLeft)}</strong>
              </span>
            </p>
          ) : null}
        </div>

        {expired ? (
          <button
            type="button"
            className={btn('primary', 'lg', 'w-full !h-12 !text-[15px]')}
            onClick={handleResend}
            disabled={!canResend}
          >
            {resending ? <><Spinner />Sending code…</> : 'Send a new code'}
          </button>
        ) : (
          <>
            <SubmitButton busy={verifying} busyLabel="Checking code…">Verify and sign in</SubmitButton>
            <p className="m-0 text-sm leading-relaxed text-ink-muted">
              Didn&apos;t get it? Check your spam folder.{' '}
              {resendIn > 0 ? (
                <>You can request a new code in <span className="tabular-nums">{formatCountdown(resendIn)}</span>.</>
              ) : (
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={!canResend}
                  className={cx(authLinkClass, 'cursor-pointer bg-transparent p-0 text-sm disabled:cursor-default disabled:opacity-60')}
                >
                  {resending ? 'Sending code…' : 'Send a new code'}
                </button>
              )}
            </p>
          </>
        )}
      </form>
    </AuthShell>
  );
}
