import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthShell, { PasswordField, SubmitButton } from '../auth/AuthShell';
import { getAuthErrorMessage } from '../auth/authErrors';
import { applyAuthResponse } from '../auth/authSessionHelpers';
import { getStoredToken } from '../auth/authStorage';
import { changePassword } from '../services/userService';
import { Alert } from '../components/ui/tw';

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!getStoredToken()) {
      navigate('/login', { replace: true });
    }
  }, [navigate]);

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
    <AuthShell
      headline="Secure your account"
      blurb="Your administrator provided a temporary password. Choose a new password before accessing the system."
      title="Change your password"
      subtitle="This is required on your first sign-in. Use at least 8 characters."
    >
      {error ? <Alert>{error}</Alert> : null}
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <PasswordField
          id="cp-current"
          label="Current password"
          name="currentPassword"
          autoComplete="current-password"
          placeholder="Password from your administrator"
          value={currentPassword}
          onChange={(ev) => setCurrentPassword(ev.target.value)}
          disabled={submitting}
        />
        <PasswordField
          id="cp-new"
          label="New password"
          name="newPassword"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={newPassword}
          onChange={(ev) => setNewPassword(ev.target.value)}
          disabled={submitting}
        />
        <PasswordField
          id="cp-confirm"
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
    </AuthShell>
  );
}
