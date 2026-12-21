import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell, { authLinkClass, EmailField, SubmitButton } from '../auth/AuthShell';
import { getAuthErrorMessage } from '../auth/authErrors';
import { requestPasswordReset } from '../services/userService';
import { Alert, btn, cx, Icon } from '../components/ui/tw';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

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
    <AuthShell
      headline="Get back into your account"
      blurb="We will email you a secure link to choose a new password."
      title={notice ? 'Check your email' : 'Forgot your password?'}
      subtitle={notice ? null : 'Enter the email address you sign in with and we will send you a reset link.'}
      footer={(
        <Link to="/login" className={cx(authLinkClass, 'inline-flex items-center gap-1.5')}>
          <Icon name="back" className="h-4 w-4" />
          Back to sign in
        </Link>
      )}
    >
      {notice ? (
        <>
          <Alert tone="success">{notice}</Alert>
          <p className="m-0 text-sm leading-relaxed text-ink-muted">
            We used <strong className="break-all text-ink-heading">{email.trim()}</strong>. If nothing arrives in a few
            minutes, check your spam folder or try again.
          </p>
          <button type="button" className={btn('secondary', 'lg', 'w-full !h-12 !text-[15px]')} onClick={() => setNotice('')}>
            Try again
          </button>
        </>
      ) : (
        <>
          {error ? <Alert>{error}</Alert> : null}
          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <EmailField
              id="forgot-email"
              value={email}
              onChange={(ev) => setEmail(ev.target.value)}
              disabled={submitting}
              autoFocus
            />
            <SubmitButton busy={submitting} busyLabel="Sending link…">Send reset link</SubmitButton>
          </form>
        </>
      )}
    </AuthShell>
  );
}
