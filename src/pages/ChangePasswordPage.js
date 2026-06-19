import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_HEIGHT, AUTH_LOGO_SRC, AUTH_LOGO_WIDTH } from '../auth/authLogo';
import { getAuthErrorMessage } from '../auth/authErrors';
import { applyAuthResponse } from '../auth/authSessionHelpers';
import { getStoredToken } from '../auth/authStorage';
import { changePassword } from '../services/userService';
import { IconEye, IconEyeOff, IconLock } from '../auth/AuthIcons';
import './loginPage.css';

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const formPanelRef = useRef(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const brandBackgroundStyle = {
    backgroundImage: `linear-gradient(160deg, rgba(8, 39, 35, 0.85) 0%, rgba(18, 74, 66, 0.76) 45%, rgba(37, 104, 89, 0.66) 100%), url(${process.env.PUBLIC_URL}/login.png)`,
  };

  useEffect(() => {
    if (!getStoredToken()) {
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (formPanelRef.current) {
      formPanelRef.current.scrollTop = 0;
    }
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please complete all password fields.');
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
    if (newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await changePassword({
        currentPassword,
        newPassword,
      });
      applyAuthResponse(data);
      navigate('/dashboard', { replace: true });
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
            <h1>Secure your account</h1>
            <p>
              Your administrator provided a temporary password. Choose a new password
              before accessing the system.
            </p>
          </div>
        </aside>

        <section className="login-form-panel" ref={formPanelRef}>
          <div className="login-card">
            <header className="login-intro">
              <h2>Change your password</h2>
              <p>This is required on your first sign-in.</p>
            </header>

            {error ? (
              <div className="login-alert login-alert--error" role="alert">
                {error}
              </div>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="login-form">
              <div className="login-field">
                <label htmlFor="cp-current">Current password</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconLock />
                  </span>
                  <input
                    id="cp-current"
                    name="currentPassword"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Password from your administrator"
                    value={currentPassword}
                    onChange={(ev) => setCurrentPassword(ev.target.value)}
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    className="login-toggle-password"
                    onClick={() => setShowCurrent((v) => !v)}
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                    disabled={submitting}
                  >
                    {showCurrent ? <IconEyeOff /> : <IconEye />}
                  </button>
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="cp-new">New password</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconLock />
                  </span>
                  <input
                    id="cp-new"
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
                <label htmlFor="cp-confirm">Confirm new password</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconLock />
                  </span>
                  <input
                    id="cp-confirm"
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
          </div>
        </section>
      </div>
    </AuthLayout>
  );
}
