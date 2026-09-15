import { useId, useState } from 'react';
import { validateReturnFeedback } from '../utils/staffReportStatus';
import './staffReportReturnModal.css';

const FEEDBACK_MAX = 500;

export default function StaffReportReturnModal({
  title = 'Return report to staff',
  description = 'Explain what the staff member must change. The report will be sent back so they can revise and resubmit.',
  reportLabel = 'report',
  reviewing = false,
  onClose,
  onSubmit,
}) {
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const fieldId = useId();

  function handleSubmit(e) {
    e.preventDefault();
    const validationError = validateReturnFeedback(feedback);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError('');
    onSubmit(feedback.trim());
  }

  function handleClose() {
    if (!reviewing) onClose();
  }

  return (
    <div className="srr-overlay" role="presentation" onClick={handleClose}>
      <div
        className="srr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldId}-title`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="srr-header">
          <div className="srr-header-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="1 4 1 10 7 10" />
              <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
            </svg>
          </div>
          <div className="srr-header-text">
            <span className="srr-kicker">Return for revision</span>
            <h2 id={`${fieldId}-title`} className="srr-title">{title}</h2>
          </div>
          <button type="button" className="srr-close" aria-label="Close" onClick={handleClose} disabled={reviewing}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </header>

        <div className="srr-callout">
          <svg className="srr-callout-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p>{description}</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="srr-body">
            <label className="srr-label" htmlFor={fieldId}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
              Feedback for staff
              <span className="srr-label-required">Required</span>
            </label>
            <textarea
              id={fieldId}
              className={`srr-textarea${error ? ' is-invalid' : ''}`}
              rows={4}
              value={feedback}
              onChange={(e) => {
                setFeedback(e.target.value.slice(0, FEEDBACK_MAX));
                if (error) setError('');
              }}
              placeholder={`Describe what needs to be corrected on this ${reportLabel}…`}
              minLength={10}
              maxLength={FEEDBACK_MAX}
              required
              disabled={reviewing}
              autoFocus
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${fieldId}-error` : undefined}
            />
            <div className="srr-meta">
              {error ? (
                <p id={`${fieldId}-error`} className="srr-error" role="alert">{error}</p>
              ) : null}
              <span className="srr-char-count">{feedback.length} / {FEEDBACK_MAX}</span>
            </div>
          </div>

          <div className="srr-footer">
            <button type="button" className="srr-btn srr-btn--cancel" onClick={handleClose} disabled={reviewing}>
              Cancel
            </button>
            <button type="submit" className="srr-btn srr-btn--confirm" disabled={reviewing || !feedback.trim()}>
              {reviewing ? (
                <>
                  <span className="srr-spinner" aria-hidden="true" />
                  Returning…
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="1 4 1 10 7 10" />
                    <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
                  </svg>
                  Return to staff
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
