import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_SRC } from '../auth/authLogo';
import { getLoginChallenge, getStoredToken, isPendingOtp } from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { signUp } from '../services/userService';
import {
  IconEnvelope,
  IconEye,
  IconEyeOff,
  IconLock,
  IconPhone,
  IconUser,
  GoogleIcon,
  FacebookIcon,
  AppleIcon,
} from '../auth/AuthIcons';

/**
 * Maps UI "full name" to {@code User} first/last name (entity requires both).
 */
function splitFullName(full) {
  const t = full.trim();
  if (!t) {
    return { firstName: undefined, lastName: undefined };
  }
  const i = t.indexOf(' ');
  if (i === -1) {
    return { firstName: t, lastName: '.' };
  }
  const firstName = t.slice(0, i).trim();
  const lastName = t.slice(i + 1).trim() || '.';
  return { firstName, lastName };
}

export default function SignupPage() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
    const trimmedPhone = phone.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (!trimmedPhone) {
      setError('Please enter your phone number (E.164, e.g. +25078…).');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    const { firstName, lastName } = splitFullName(fullName);
    setSubmitting(true);
    try {
      /** @type {Record<string, string>} */
      const payload = {
        firstName: firstName || 'User',
        lastName: lastName || '.',
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
      };
      await signUp(payload);
      navigate('/login', {
        replace: false,
        state: {
          signupNotice: 'Account created. Sign in with your email and password (you will verify with email + SMS codes).',
        },
      });
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card auth-card--signup">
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
        <h1 className="auth-card-title">Sign up with email</h1>
        <p className="auth-card-sub">
          Create your workspace in minutes. Invite your team when you&apos;re ready.
        </p>

        {error ? (
          <div className="auth-form-error" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate>
          <div className="auth-field">
            <label htmlFor="signup-name" className="visually-hidden">
              Full name
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconUser />
              </span>
              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Full name"
                value={fullName}
                onChange={(ev) => setFullName(ev.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="signup-email" className="visually-hidden">
              Email
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconEnvelope />
              </span>
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="Email"
                value={email}
                onChange={(ev) => setEmail(ev.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="signup-phone" className="visually-hidden">
              Phone
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconPhone />
              </span>
              <input
                id="signup-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="Phone (e.g. +250782008357)"
                value={phone}
                onChange={(ev) => setPhone(ev.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>

          <div className="auth-field">
            <label htmlFor="signup-password" className="visually-hidden">
              Password
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconLock />
              </span>
              <input
                id="signup-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Password"
                value={password}
                onChange={(ev) => setPassword(ev.target.value)}
                disabled={submitting}
                required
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

          <div className="auth-field">
            <label htmlFor="signup-confirm" className="visually-hidden">
              Confirm password
            </label>
            <div className="auth-input-row">
              <span className="auth-input-icon">
                <IconLock />
              </span>
              <input
                id="signup-confirm"
                name="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Confirm password"
                value={confirmPassword}
                onChange={(ev) => setConfirmPassword(ev.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="auth-toggle-password"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                disabled={submitting}
              >
                {showConfirm ? <IconEyeOff /> : <IconEye />}
              </button>
            </div>
          </div>

          <button type="submit" className="auth-primary" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <div className="auth-divider" role="separator">
          <span>Or sign up with</span>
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
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
