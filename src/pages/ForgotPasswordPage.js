import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../auth/AuthLayout';
import { AUTH_LOGO_HEIGHT, AUTH_LOGO_SRC, AUTH_LOGO_WIDTH } from '../auth/authLogo';
import { getAuthErrorMessage } from '../auth/authErrors';
import { requestPasswordReset } from '../services/userService';
import { IconEnvelope } from '../auth/AuthIcons';
import './loginPage.css';

export default function ForgotPasswordPage() {
  const formPanelRef = useRef(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const brandBackgroundStyle = {
    backgroundImage: `linear-gradient(160deg, rgba(8, 39, 35, 0.85) 0%, rgba(18, 74, 66, 0.76) 45%, rgba(37, 104, 89, 0.66) 100%), url(${process.env.PUBLIC_URL}/login.png)`,
  };

  useEffect(() => {
    if (formPanelRef.current) {
      formPanelRef.current.scrollTop = 0;
    }
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter the email address for your account.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await requestPasswordReset({ email: trimmedEmail });
      setNotice(
        data?.message
          || 'If an account exists with that email, we sent password reset instructions.'
      );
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
            <h1>Reset your password</h1>
            <p>
              We will email you a secure link to choose a new password for your account.
            </p>
          </div>
        </aside>

        <section className="login-form-panel" ref={formPanelRef}>
          <div className="login-card">
            <header className="login-intro">
              <h2>Forgot password?</h2>
              <p>Enter your account email and we will send reset instructions.</p>
            </header>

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

            <form onSubmit={handleSubmit} noValidate className="login-form">
              <div className="login-field">
                <label htmlFor="forgot-email">Email address</label>
                <div className="login-input">
                  <span className="login-input-icon" aria-hidden="true">
                    <IconEnvelope />
                  </span>
                  <input
                    id="forgot-email"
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

              <button type="submit" className="login-submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="login-spinner" aria-hidden="true" />
                    Sending link…
                  </>
                ) : (
                  'Send reset link'
                )}
              </button>
            </form>

            <p className="login-footer">
              <Link to="/login">Back to sign in</Link>
            </p>
          </div>
        </section>
      </div>
    </AuthLayout>
  );
}
