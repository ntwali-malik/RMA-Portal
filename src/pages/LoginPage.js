import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_HEIGHT, AUTH_LOGO_SRC, AUTH_LOGO_WIDTH } from '../auth/authLogo';
import {
  getLoginChallenge,
  getMustChangePassword,
  getStoredToken,
  isPendingOtp,
  setLoginChallenge,
  setPendingOtpRequired,
} from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { applyAuthResponse } from '../auth/authSessionHelpers';
import { extractLoginToken, loginResponseDebugHint } from '../auth/loginToken';
import { login } from '../services/userService';
import './loginPage.css';
import { IconEnvelope, IconEye, IconEyeOff, IconLock } from '../auth/AuthIcons';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signupNotice = location.state?.signupNotice;
  const sessionExpired = location.state?.sessionExpired;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const formPanelRef = useRef(null);
  const brandBackgroundStyle = {
    backgroundImage: `linear-gradient(160deg, rgba(8, 39, 35, 0.85) 0%, rgba(18, 74, 66, 0.76) 45%, rgba(37, 104, 89, 0.66) 100%), url(${process.env.PUBLIC_URL}/login.png)`,
  };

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

  useEffect(() => {
    if (formPanelRef.current) {
      formPanelRef.current.scrollTop = 0;
    }
  }, []);

  useEffect(() => {
    if (!error) return undefined;

    function onKeyDown(ev) {
      if (ev.key === 'Escape') {
        setError('');
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [error]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await login({ email: trimmedEmail, password });
      if (data && typeof data.challengeId === 'string' && data.challengeId) {
        setLoginChallenge(data.challengeId, data.expiresInSeconds);
        setPendingOtpRequired();
        navigate('/verify-otp', {
          replace: true,
          state: {
            maskedContact: trimmedEmail ? `Signed in as ${trimmedEmail}.` : undefined,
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
    <AuthLayout>
      <div className="login-split">
        <aside className="login-brand-panel" style={brandBackgroundStyle}>
          <div className="login-brand-overlay" aria-hidden="true" />
          <img
            src={AUTH_LOGO_SRC}
            alt="Rwanda Mining Association"
            className="login-logo"
            width={AUTH_LOGO_WIDTH}
            height={AUTH_LOGO_HEIGHT}
            decoding="async"
          />
          <div className="login-brand-content">
            <p className="login-brand-kicker">Rwanda Mining Association</p>
            <h1>Drive mining operations with confidence</h1>
            <p>
              Access members, transactions, financial activity, and reports in one secure
              professional workspace.
            </p>
            <ul className="login-brand-points">
              <li>Secure account access</li>
              <li>Accurate operational records</li>
              <li>Real-time reporting workflow</li>
            </ul>
          </div>
        </aside>

        <section className="login-form-panel" ref={formPanelRef}>
          <div className="login-card">
            <header className="login-intro">
              <h2>Welcome back</h2>
              <p>Sign in to continue to your dashboard</p>
            </header>

            {sessionExpired ? (
              <div className="login-alert login-alert--info" role="status">
                Your session ended due to inactivity. Please sign in again.
              </div>
            ) : null}

            {signupNotice ? (
              <div className="login-alert login-alert--success" role="status">
                {signupNotice}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="login-form">
              <div className="login-field">
                <label htmlFor="login-email">Email address</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconEnvelope />
                  </span>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(ev) => setEmail(ev.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="login-password">Password</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconLock />
                  </span>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(ev) => setPassword(ev.target.value)}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="login-toggle-password"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    disabled={submitting}
                  >
                    {showPassword ? <IconEyeOff /> : <IconEye />}
                  </button>
                </div>
              </div>

              <div className="login-options">
                <label className="login-remember">
                  <input type="checkbox" name="remember" />
                  <span className="login-remember-box" aria-hidden="true" />
                  <span>Remember me</span>
                </label>
                <a className="login-forgot" href="#forgot">
                  Forgot password?
                </a>
              </div>

              <button type="submit" className="login-submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="login-spinner" aria-hidden="true" />
                    Signing in...
                  </>
                ) : (
                  <>
                    <span className="login-submit-arrow" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M4 12h14m-5-5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </span>
                    Sign in
                  </>
                )}
              </button>
            </form>

            <p className="login-footer">
              Don&apos;t have an account? <Link to="/signup">Create account</Link>
            </p>
          </div>
        </section>
      </div>

      {error ? (
        <div className="login-error-modal-backdrop" role="presentation" onClick={() => setError('')}>
          <div
            className="login-error-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="login-error-title"
            aria-describedby="login-error-message"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="login-error-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path
                  d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.72 3h16.92a2 2 0 0 0 1.72-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h3 id="login-error-title">Unable to sign in</h3>
            <p id="login-error-message">{error}</p>
            <div className="login-error-modal-actions">
              <button type="button" className="login-error-modal-btn" onClick={() => setError('')}>
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </AuthLayout>
  );
}
