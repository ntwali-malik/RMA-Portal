import { useEffect } from 'react';
import './feedbackModal.css';

const VARIANT_META = {
  error: {
    title: 'Action required',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.72 3h16.92a2 2 0 0 0 1.72-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  warning: {
    title: 'Please review',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 8v5m0 3h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.72 3h16.92a2 2 0 0 0 1.72-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  success: {
    title: 'Success',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M20 6 9 17l-5-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  info: {
    title: 'Notice',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.9" />
        <path d="M12 10v6M12 7h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
};

export default function FeedbackModal({
  open = false,
  title,
  message,
  variant = 'error',
  confirmLabel = 'OK',
  onClose,
}) {
  const meta = VARIANT_META[variant] || VARIANT_META.error;
  const heading = title || meta.title;
  const titleId = 'feedback-modal-title';
  const messageId = 'feedback-modal-message';

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !message) return null;

  return (
    <div className="feedback-modal-backdrop" role="presentation" onClick={() => onClose?.()}>
      <div
        className={`feedback-modal feedback-modal--${variant}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="feedback-modal-icon" aria-hidden="true">
          {meta.icon}
        </div>
        <h3 id={titleId}>{heading}</h3>
        <p id={messageId}>{message}</p>
        <div className="feedback-modal-actions">
          <button type="button" className="feedback-modal-btn" onClick={() => onClose?.()}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
