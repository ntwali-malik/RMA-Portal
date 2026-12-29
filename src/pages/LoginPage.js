import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthShell, { authLinkClass, EmailField, PasswordField, SubmitButton } from '../auth/AuthShell';
import {
  getLoginChallenge,
  getMustChangePassword,
  getStoredToken,
  isPendingOtp,
  setLoginChallenge,
  setPendingOtpRequired,
} from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { clearSessionNotice, readSessionNotice } from '../auth/sessionEnded';
import { applyAuthResponse } from '../auth/authSessionHelpers';
import { extractLoginToken, loginResponseDebugHint } from '../auth/loginToken';
import { login } from '../services/userService';
import { Alert } from '../components/ui/tw';

const REMEMBERED_EMAIL_KEY = 'rma_remembered_email';

function readRememberedEmail() {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

/** Only the email is kept, never the password. */
function saveRememberedEmail(email) {
  try {
    if (email) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch {
    /* ignore quota / private mode */
  }
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signupNotice = location.state?.signupNotice;
  const sessionExpired = location.state?.sessionExpired;
  const [sessionNotice] = useState(readSessionNotice);
  const [email, setEmail] = useState(readRememberedEmail);
  const [rememberEmail, setRememberEmail] = useState(() => Boolean(readRememberedEmail()));
  const [focusPassword] = useState(() => Boolean(readRememberedEmail()));
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const readLoginToken = useCallback((body) => extractLoginToken(body), []);

  useEffect(() => {
    const challenge = getLoginChallenge();
    if (isPendingOtp() && challenge?.challengeId) {
      navigate('/verify-otp', { replace: true });
      return;
    }
    if (getStoredToken()) {
      navigate(getMustChangePassword() ? '/change-password' : '/dashboard', { replace: true });
    }
  }, [navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setSubmitting(true);
    clearSessionNotice();
    try {
      const data = await login({ email: trimmedEmail, password });
      saveRememberedEmail(rememberEmail ? trimmedEmail : '');
      if (data && typeof data.challengeId === 'string' && data.challengeId) {
        setLoginChallenge(data.challengeId, data.expiresInSeconds, data.resendAfterSeconds);
        setPendingOtpRequired();
        navigate('/verify-otp', {
          replace: true,
          state: {
            contact: trimmedEmail,
            serverMessage: typeof data.message === 'string' ? data.message : undefined,
          },
        });
        return;
      }
      const token = readLoginToken(data);
      if (!token) {
        setError(
          process.env.NODE_ENV === 'development'
            ? loginResponseDebugHint(data)
            : 'Unexpected login response. Expected challengeId (OTP flow) or accessToken.'
        );
        return;
      }
      const { mustChangePassword } = applyAuthResponse(data);
      navigate(mustChangePassword ? '/change-password' : '/dashboard', { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      headline="Drive mining operations with confidence"
      blurb="Members, contributions, finance and field work for the Rwanda Mining Association, in one secure place."
      title="Sign in"
      subtitle="Welcome back. Enter your details to continue."
      footer="Need an account or can't get in? Contact your RMA administrator."
    >
      {sessionExpired && !error ? (
        <Alert tone="info">Your session ended due to inactivity. Please sign in again.</Alert>
      ) : null}
      {sessionNotice && !sessionExpired && !error ? <Alert tone="info">{sessionNotice}</Alert> : null}
      {signupNotice && !error ? <Alert tone="success">{signupNotice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <EmailField
          id="login-email"
          value={email}
          onChange={(ev) => setEmail(ev.target.value)}
          disabled={submitting}
          autoFocus={!focusPassword}
        />
        <PasswordField
          id="login-password"
          label="Password"
          name="password"
          autoComplete="current-password"
          placeholder="Enter your password"
          value={password}
          onChange={(ev) => setPassword(ev.target.value)}
          disabled={submitting}
          autoFocus={focusPassword}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 text-ink">
            <input
              type="checkbox"
              checked={rememberEmail}
              onChange={(ev) => setRememberEmail(ev.target.checked)}
              className="m-0 h-4 w-4 cursor-pointer accent-primary"
            />
            Remember my email
          </label>
          <Link className={authLinkClass} to="/forgot-password">Forgot password?</Link>
        </div>
        <SubmitButton busy={submitting} busyLabel="Signing in…">Sign in</SubmitButton>
      </form>
    </AuthShell>
  );
}
