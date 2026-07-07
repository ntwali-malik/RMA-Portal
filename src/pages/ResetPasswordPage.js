import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_HEIGHT, AUTH_LOGO_SRC, AUTH_LOGO_WIDTH } from '../auth/authLogo';
import { getAuthErrorMessage } from '../auth/authErrors';
import { resetPassword, validatePasswordResetToken } from '../services/userService';
import { IconEye, IconEyeOff, IconLock } from '../auth/AuthIcons';
import './loginPage.css';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const formPanelRef = useRef(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingToken, setCheckingToken] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);

  const brandBackgroundStyle = {
    backgroundImage: `linear-gradient(160deg, rgba(8, 39, 35, 0.85) 0%, rgba(18, 74, 66, 0.76) 45%, rgba(37, 104, 89, 0.66) 100%), url(${process.env.PUBLIC_URL}/login.png)`,
  };

  useEffect(() => {
    if (formPanelRef.current) {
      formPanelRef.current.scrollTop = 0;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!token) {
        setCheckingToken(false);
        setTokenValid(false);
        setError('This password reset link is invalid or incomplete.');
        return;
      }
      try {
        const data = await validatePasswordResetToken(token);
        if (!cancelled) {
          setTokenValid(Boolean(data?.valid));
          if (!data?.valid) {
            setError('This password reset link is invalid or has expired.');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setTokenValid(false);
          setError(getAuthErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setCheckingToken(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!tokenValid) {
      setError('This password reset link is invalid or has expired.');
      return;
    }
    if (!newPassword || !confirmPassword) {
      setError('Please complete both password fields.');
      return;
    }
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await resetPassword({ token, newPassword });
      setNotice(data?.message || 'Your password has been updated. You can sign in now.');
      setTimeout(() => {
        navigate('/login', {
          replace: true,
          state: {
            signupNotice: data?.message || 'Your password has been updated. Sign in with your new password.',
          },
        });
      }, 1200);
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
            <h1>Choose a new password</h1>
            <p>
              Set a new password for your account. After saving, sign in with the updated credentials.
            </p>
          </div>
        </aside>

        <section className="login-form-panel" ref={formPanelRef}>
          <div className="login-card">
            <header className="login-intro">
              <h2>Reset password</h2>
              <p>Enter and confirm your new password.</p>
            </header>

            {checkingToken ? (
              <div className="login-alert login-alert--info" role="status">
                Checking your reset link…
              </div>
            ) : null}

            {notice ? (
              <div className="login-alert login-alert--success" role="status">
                {notice}
              </div>
            ) : null}

            {error ? (
              <div className="login-alert login-alert--error" role="alert">
                {error}
              </div>
            ) : null}

            {tokenValid && !checkingToken ? (
              <form onSubmit={handleSubmit} noValidate className="login-form">
                <div className="login-field">
                  <label htmlFor="reset-new">New password</label>
                  <div className="login-input">
                    <span className="login-input-icon" aria-hidden="true">
                      <IconLock />
                    </span>
                    <input
                      id="reset-new"
                      name="newPassword"
                      type={showNew ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(ev) => setNewPassword(ev.target.value)}
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      className="login-toggle-password"
                      onClick={() => setShowNew((v) => !v)}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                      disabled={submitting}
                    >
                      {showNew ? <IconEyeOff /> : <IconEye />}
                    </button>
                  </div>
                </div>

                <div className="login-field">
                  <label htmlFor="reset-confirm">Confirm new password</label>
                  <div className="login-input">
                    <span className="login-input-icon" aria-hidden="true">
                      <IconLock />
                    </span>
                    <input
                      id="reset-confirm"
                      name="confirmPassword"
                      type={showConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Repeat your new password"
                      value={confirmPassword}
                      onChange={(ev) => setConfirmPassword(ev.target.value)}
                      disabled={submitting}
                    />
                    <button
                      type="button"
                      className="login-toggle-password"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      disabled={submitting}
                    >
                      {showConfirm ? <IconEyeOff /> : <IconEye />}
                    </button>
                  </div>
                </div>

                <button type="submit" className="login-submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <span className="login-spinner" aria-hidden="true" />
                      Updating password…
                    </>
                  ) : (
                    'Save new password'
                  )}
                </button>
              </form>
            ) : null}

            {!tokenValid && !checkingToken ? (
              <p className="login-footer">
                <Link to="/forgot-password">Request a new reset link</Link>
                {' · '}
                <Link to="/login">Back to sign in</Link>
              </p>
            ) : (
              <p className="login-footer">
                <Link to="/login">Back to sign in</Link>
              </p>
            )}
          </div>
        </section>
      </div>
    </AuthLayout>
  );
}
