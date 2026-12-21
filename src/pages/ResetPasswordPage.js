import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import AuthShell, { authLinkClass, PasswordField, SubmitButton } from '../auth/AuthShell';
import { getAuthErrorMessage } from '../auth/authErrors';
import { resetPassword, validatePasswordResetToken } from '../services/userService';
import { Alert, btn, cx, Icon } from '../components/ui/tw';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingToken, setCheckingToken] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);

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

  const linkFailed = !tokenValid && !checkingToken;

  return (
    <AuthShell
      headline="Choose a new password"
      blurb="After saving, sign in with your new password."
      title={linkFailed ? 'This link no longer works' : 'Set a new password'}
      subtitle={linkFailed ? null : 'Use at least 8 characters.'}
      footer={(
        <Link to="/login" className={cx(authLinkClass, 'inline-flex items-center gap-1.5')}>
          <Icon name="back" className="h-4 w-4" />
          Back to sign in
        </Link>
      )}
    >
      {checkingToken ? <Alert tone="info">Checking your reset link…</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert>{error}</Alert> : null}

      {tokenValid && !checkingToken && !notice ? (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <PasswordField
            id="reset-new"
            label="New password"
            name="newPassword"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={newPassword}
            onChange={(ev) => setNewPassword(ev.target.value)}
            disabled={submitting}
          />
          <PasswordField
            id="reset-confirm"
            label="Confirm new password"
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Repeat your new password"
            value={confirmPassword}
            onChange={(ev) => setConfirmPassword(ev.target.value)}
            disabled={submitting}
          />
          <SubmitButton busy={submitting} busyLabel="Updating password…">Save new password</SubmitButton>
        </form>
      ) : null}

      {linkFailed ? (
        <Link to="/forgot-password" className={btn('primary', 'lg', 'w-full !h-12 !text-[15px] no-underline')}>
          Request a new reset link
        </Link>
      ) : null}
    </AuthShell>
  );
}
