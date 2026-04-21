import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_SRC } from '../auth/authLogo';
import {
  getLoginChallenge,
  getStoredToken,
  isPendingOtp,
  setLoginChallenge,
  setPendingOtpRequired,
  setStoredToken,
} from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { extractLoginToken, loginResponseDebugHint } from '../auth/loginToken';
import { login } from '../services/userService';
import {
  IconEnvelope,
  IconEye,
  IconEyeOff,
  IconLock,
  GoogleIcon,
  FacebookIcon,
  AppleIcon,
} from '../auth/AuthIcons';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const signupNotice = location.state?.signupNotice;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
      navigate('/dashboard', { replace: true });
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
    try {
      const data = await login({ email: trimmedEmail, password });
      // Spring OTP step 1: challengeId + expiresInSeconds (no JWT yet)
      if (data && typeof data.challengeId === 'string' && data.challengeId) {
        setLoginChallenge(data.challengeId, data.expiresInSeconds);
        setPendingOtpRequired();
        const emailHint =
          data.user?.email &&
          `Check your inbox at ${data.user.email} and your registered phone number.`;
        navigate('/verify-otp', {
          replace: true,
          state: {
            maskedContact: emailHint || undefined,
            serverMessage: data.message,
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
      setStoredToken(token);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card">
        <div className="auth-card-logo-wrap">
          <img
            src={AUTH_LOGO_SRC}
            alt="Rwanda Mining Association"
            className="auth-card-logo"
            width={200}
            height={80}
            decoding="async"
          />
        </div>
        <h1 className="auth-card-title">Sign in with email</h1>
        <p className="auth-card-sub">
          Make a new doc to bring your words, data, and teams together. For free.
        </p>

        {signupNotice ? (
          <div className="auth-form-success" role="status">
            {signupNotice}
          </div>
        ) : null}

        {error ? (
          <div className="auth-form-error" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="login-email" className="visually-hidden">
              Email
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconEnvelope />
              </span>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Email"
                value={email}
                onChange={(ev) => setEmail(ev.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="login-password" className="visually-hidden">
              Password
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconLock />
              </span>
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={(ev) => setPassword(ev.target.value)}
                disabled={submitting}
              />
              <button
                type="button"
                className="auth-toggle-password"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                disabled={submitting}
              >
                {showPassword ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
          </div>

          <div className="auth-row-link">
            <a className="auth-link-muted" href="#forgot">
              Forgot password?
            </a>
          </div>

          <button type="submit" className="auth-primary" disabled={submitting}>
            {submitting ? 'Signing in…' : 'Get Started'}
          </button>
        </form>

        <div className="auth-divider" role="separator">
          <span>Or sign in with</span>
        </div>

        <div className="auth-social-row">
          <button type="button" className="auth-social-btn" aria-label="Continue with Google">
            <GoogleIcon />
          </button>
          <button type="button" className="auth-social-btn" aria-label="Continue with Facebook">
            <FacebookIcon />
          </button>
          <button type="button" className="auth-social-btn" aria-label="Continue with Apple">
            <AppleIcon />
          </button>
        </div>

        <p className="auth-footer-text">
          Don&apos;t have an account? <Link to="/signup">Sign up</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
