import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import AuthSplitShell from '../auth/AuthSplitShell';
import { getLoginChallenge, getStoredToken, isPendingOtp } from '../auth/authStorage';
import { getAuthErrorMessage } from '../auth/authErrors';
import { signUp } from '../services/userService';
import './signupPage.css';
import {
  IconEnvelope,
  IconEye,
  IconEyeOff,
  IconLock,
  IconPhone,
  IconSignupCard,
  IconUser,
} from '../auth/AuthIcons';

function splitFullName(full) {
  const t = full.trim();
  if (!t) return { firstName: undefined, lastName: undefined };
  const i = t.indexOf(' ');
  if (i === -1) return { firstName: t, lastName: '.' };
  return {
    firstName: t.slice(0, i).trim(),
    lastName: t.slice(i + 1).trim() || '.',
  };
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
      await signUp({
        firstName: firstName || 'User',
        lastName: lastName || '.',
        email: trimmedEmail,
        phone: trimmedPhone,
        password,
      });
      navigate('/login', {
        replace: false,
        state: {
          signupNotice:
            'Account created. Sign in with your email and password (you will verify with email + SMS codes).',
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
      <AuthSplitShell mode="signup" title="Sign up" icon={<IconSignupCard />}>
        {error ? (
          <div className="auth-form-error" role="alert">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="auth-split-form-body">
          <div className="auth-form-field">
            <label htmlFor="signup-name">
              <IconUser />
              Full name
            </label>
            <div className="auth-form-input">
              <input
                id="signup-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="First and last name"
                value={fullName}
                onChange={(ev) => setFullName(ev.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="auth-form-field">
            <label htmlFor="signup-email">
              <IconEnvelope />
              Email
            </label>
            <div className="auth-form-input">
              <input
                id="signup-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(ev) => setEmail(ev.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>

          <div className="auth-form-field">
            <label htmlFor="signup-phone">
              <IconPhone />
              Phone
            </label>
            <div className="auth-form-input">
              <input
                id="signup-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="+250782000000"
                value={phone}
                onChange={(ev) => setPhone(ev.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>

          <div className="auth-form-field">
            <label htmlFor="signup-password">
              <IconLock />
              Password
            </label>
            <div className="auth-form-input">
              <input
                id="signup-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a password"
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

          <div className="auth-form-field">
            <label htmlFor="signup-confirm">
              <IconLock />
              Confirm password
            </label>
            <div className="auth-form-input">
              <input
                id="signup-confirm"
                name="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Repeat your password"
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

          <button type="submit" className="auth-form-submit" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Sign up'}
          </button>

          <div className="auth-form-divider" aria-hidden="true">
            <span>OR</span>
          </div>

          <button type="button" className="auth-form-google" disabled={submitting}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            Google
          </button>
        </form>
      </AuthSplitShell>
    </AuthLayout>
  );
}
