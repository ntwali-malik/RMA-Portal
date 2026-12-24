/**
 * Shared Tailwind UI kit. Pages that use it put className="tw" on their root
 * (see the scoped reset in src/index.css). Colours come from tailwind.config.js → theme.css.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { FIELD_RULES, validityMessage } from '../../utils/fieldRules';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

/* ---------- Icons ---------- */

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM3.5 6.5 12 13l8.5-6.5',
  lock: 'M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1ZM8 11V7a4 4 0 0 1 8 0v4',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3 3.8M6.4 6.4A17.3 17.3 0 0 0 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.1-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  menu: 'M4 6h16M4 12h16M4 18h16',
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-9.5Z',
  gem: 'M6 3h12l4 6-10 12L2 9l4-6ZM2 9h20M12 21 8 9l4-6 4 6-4 12',
  briefcase: 'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18',
  key: 'M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM11.5 11.5 21 2M16 7l3 3',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  minus: 'M5 12h14',
  back: 'M15 18l-6-6 6-6',
  chevron: 'M9 6l6 6-6 6',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  close: 'M18 6 6 18M6 6l12 12',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3',
  userPlus: 'M15 21a7 7 0 0 0-14 0M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM19 8v6M22 11h-6',
  check: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
  tick: 'M20 6 9 17l-5-5',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2ZM16 14h.01',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
  arrowDown: 'M12 5v14M19 12l-7 7-7-7',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  cart: 'M3 3h2l2.4 12.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.6L21 7H6M10 21h.01M18 21h.01',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  phone: 'M7 2h10v20H7zM11 18h2',
  more: 'M12 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM12 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  wifi: 'M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0M12 20h.01',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z',
  tool: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z',
  bank: 'M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M12 3l9 5H3l9-5Z',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5ZM14 3v5h5M9 13h6M9 17h6',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  leaf: 'M5 21c0-9 5-15 16-16-1 11-7 16-16 16ZM5 21l8-8',
  shield: 'M12 3 4 6v6c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V6l-8-3ZM12 9v4M12 16h.01',
  refresh: 'M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  filter: 'M3 5h18l-7 8.5V19l-4 2v-7.5L3 5Z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  plane: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z',
  calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
};

export function Icon({ name, className = 'h-4 w-4', strokeWidth = 1.9 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/* ---------- Buttons ---------- */

const btnBase =
  'inline-flex items-center justify-center gap-2 rounded-[10px] border px-4 font-semibold transition cursor-pointer whitespace-nowrap ' +
  'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60';

const btnTones = {
  primary: 'border-primary bg-primary text-white shadow-sm hover:border-primary-hover hover:bg-primary-hover',
  secondary: 'border-border bg-surface text-ink-heading hover:border-border-strong hover:bg-canvas',
  danger: 'border-danger bg-danger text-white hover:brightness-95',
  dangerGhost: 'border-border bg-surface text-danger hover:border-danger-border hover:bg-danger-bg',
  soft: 'border-primary-border bg-primary-soft text-primary-hover hover:bg-primary/10',
  // No colours: pass your own in `extra` (avoids conflicting bg/text/border classes).
  custom: '',
};

const btnSizes = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-10 text-sm',
  lg: 'h-11 text-sm',
};

/** Button class string. Size and tone never overlap, so classes don't conflict. */
export function btn(tone = 'secondary', size = 'md', extra = '') {
  return cx(btnBase, btnTones[tone], btnSizes[size], extra);
}

export function IconButton({ icon, label, onClick, tone = 'default', disabled = false }) {
  const tones = {
    default: 'text-ink-muted hover:bg-primary-soft hover:text-primary',
    danger: 'text-ink-muted hover:bg-danger-bg hover:text-danger',
  };
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'grid h-8 w-8 cursor-pointer place-items-center rounded-lg border-0 bg-transparent transition',
        'focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50',
        tones[tone]
      )}
    >
      <Icon name={icon} />
    </button>
  );
}

export function Spinner({ className = 'h-4 w-4 border-white/40 border-t-white' }) {
  return <span className={cx('inline-block animate-spin rounded-full border-2', className)} aria-hidden="true" />;
}

/* ---------- Form controls ---------- */

/** Base input classes: add a height (h-10 / h-11) and horizontal padding per field. */
export const inputBase =
  'block w-full rounded-[10px] border border-border bg-surface text-sm text-ink-heading placeholder:text-ink-faint transition ' +
  'hover:border-border-strong focus:outline-none focus:border-primary focus:ring-4 focus:ring-primary/15 ' +
  'disabled:cursor-not-allowed disabled:bg-canvas';

export const inputMd = cx(inputBase, 'h-11 px-3.5');
export const textareaMd = cx(inputBase, 'min-h-[84px] resize-y px-3.5 py-2.5 leading-relaxed');

/** First invalid field of the current submit attempt (the browser fires one event per field, in page order). */
let firstInvalid = null;

function isFormControl(el) {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

/**
 * Label + control. Shows the browser's validation result as a message under the control instead of a pop-up:
 * after a submit attempt, and when leaving a filled-in field that is wrong. Without a label it only adds the message.
 */
export function Field({ label, required = false, hint, children, className = '' }) {
  const ref = useRef(null);
  const errorId = useId();
  const [error, setError] = useState('');

  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let timer;
    const show = (el) => {
      const message = validityMessage(el);
      el.setAttribute('aria-invalid', message ? 'true' : 'false');
      if (message) el.setAttribute('aria-describedby', errorId);
      setError(message);
    };
    const onInvalid = (e) => {
      if (!isFormControl(e.target)) return;
      e.preventDefault();
      show(e.target);
      if (!firstInvalid) {
        firstInvalid = e.target;
        // After the browser's own handling, which may move focus to a control outside a Field.
        window.setTimeout(() => {
          const el = firstInvalid;
          firstInvalid = null;
          if (!el?.isConnected) return;
          el.focus({ preventScroll: true });
          el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        }, 0);
      }
    };
    // React updates the value and its custom validity after this listener, so look a moment later.
    const recheck = (e) => {
      const el = e.target;
      if (!isFormControl(el)) return;
      const leaving = e.type === 'focusout';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (el.getAttribute('aria-invalid') === 'true' || (leaving && el.value !== '' && !el.validity.valid)) show(el);
      }, 0);
    };
    root.addEventListener('invalid', onInvalid, true);
    root.addEventListener('input', recheck, true);
    root.addEventListener('change', recheck, true);
    root.addEventListener('focusout', recheck, true);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener('invalid', onInvalid, true);
      root.removeEventListener('input', recheck, true);
      root.removeEventListener('change', recheck, true);
      root.removeEventListener('focusout', recheck, true);
    };
  }, [errorId]);

  // Without a label it may hold several controls (e.g. the location selects), where a <label> would misdirect clicks.
  const Tag = label ? 'label' : 'div';

  return (
    <Tag
      ref={ref}
      className={cx(
        'block [&_[aria-invalid=true]]:!border-danger [&_[aria-invalid=true]:focus]:!ring-red-500/15',
        className
      )}
    >
      {label ? (
        <span className="mb-1.5 block text-sm font-medium text-ink-heading">
          {label}
          {required ? <span className="text-danger"> *</span> : null}
        </span>
      ) : null}
      {children}
      {error ? (
        <span id={errorId} className="mt-1 flex items-start gap-1 text-xs font-medium text-danger" aria-live="polite">
          <Icon name="alert" className="mt-px h-3.5 w-3.5 shrink-0" />
          {error}
        </span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-ink-muted">{hint}</span>
      ) : null}
    </Tag>
  );
}

/**
 * Input that follows one of the rules in utils/fieldRules (tin, phone, email, personName, digits):
 * cleans what is typed, and refuses to submit until the value fits. Extra props go to the <input>.
 */
export function RuleInput({ rule, value, onChange, className = inputMd, ...props }) {
  const spec = FIELD_RULES[rule];
  const ref = useRef(null);
  const text = value == null ? '' : String(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useLayoutEffect(() => {
    ref.current?.setCustomValidity(text ? spec.check(text) : '');
  }, [text, spec]);

  // Saved values in an older format (e.g. "+250 788 123 456") are brought into the current one.
  useEffect(() => {
    if (!text) return;
    const cleaned = spec.clean(text);
    if (cleaned !== text && !spec.check(cleaned)) {
      onChangeRef.current?.({ target: { name: props.name, value: cleaned, type: 'text' } });
    }
  }, [text, spec, props.name]);

  return (
    <input
      {...spec.attrs}
      {...props}
      ref={ref}
      value={text}
      onChange={(e) => {
        const cleaned = spec.clean(e.target.value);
        if (cleaned !== e.target.value) e.target.value = cleaned;
        onChange?.(e);
      }}
      className={className}
    />
  );
}

/** Number input with an "Rwf" suffix. Extra props go to the <input>. */
export function MoneyInput({ className = '', size = 'md', ...props }) {
  const height = size === 'lg' ? 'h-14 text-lg font-semibold' : 'h-11';
  return (
    <span className="relative block">
      <input
        type="number"
        inputMode="decimal"
        placeholder="0"
        {...props}
        className={cx(inputBase, height, 'pl-3.5 pr-14 text-right tabular-nums', className)}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs font-semibold text-ink-faint">
        Rwf
      </span>
    </span>
  );
}

export function SectionLabel({ children, action }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{children}</span>
      {action}
    </div>
  );
}

/* ---------- Feedback ---------- */

export function Alert({ tone = 'danger', children, onDismiss }) {
  const tones = {
    danger: 'border-danger-border bg-danger-bg text-danger',
    warning: 'border-warning-border bg-warning-bg text-warning',
    info: 'border-primary-border bg-primary-soft text-primary-hover',
    success: 'border-success-border bg-success-bg text-success',
  };
  const isSuccess = tone === 'success';
  const ref = useRef(null);

  // Errors can appear above the visible part of a long form; bring them into view.
  useEffect(() => {
    if (tone === 'danger') ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [tone, children]);

  return (
    <div
      ref={ref}
      role={isSuccess ? 'status' : 'alert'}
      className={cx('flex items-start gap-3 rounded-rma border px-4 py-3 text-sm', tones[tone])}
    >
      <Icon name={isSuccess ? 'check' : 'alert'} className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="flex-1">{children}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="cursor-pointer border-0 bg-transparent p-0 text-current">
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  );
}

const badgeTones = {
  success: 'border-success-border bg-success-bg text-success',
  danger: 'border-danger-border bg-danger-bg text-danger',
  warning: 'border-warning-border bg-warning-bg text-warning',
  neutral: 'border-border bg-canvas text-ink-muted',
  primary: 'border-primary-border bg-primary-soft text-primary-hover',
};

export function Badge({ tone = 'neutral', icon, dot = false, children, className = '' }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        badgeTones[tone],
        className
      )}
    >
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {icon ? <Icon name={icon} className="h-3 w-3" strokeWidth={2.4} /> : null}
      {children}
    </span>
  );
}

export function EmptyState({ icon = 'list', title, text, action }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-primary-soft text-primary">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <p className="m-0 text-base font-semibold text-ink-heading">{title}</p>
      {text ? <p className="m-0 mt-1 max-w-sm text-sm text-ink-muted">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }) {
  return (
    <ul className="m-0 list-none divide-y divide-border p-0" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex animate-pulse items-center gap-3 px-5 py-4">
          <span className="h-9 w-9 rounded-full bg-canvas" />
          <span className="flex-1 space-y-2">
            <span className="block h-3 w-1/3 rounded bg-canvas" />
            <span className="block h-2.5 w-1/5 rounded bg-canvas" />
          </span>
          <span className="hidden h-3 w-24 rounded bg-canvas sm:block" />
        </li>
      ))}
    </ul>
  );
}

/* ---------- Dialogs ---------- */

/** Centered dialog with backdrop; Escape and backdrop click call onClose. Bottom sheet on phones. */
export function Modal({ open, onClose, labelledBy, size = 'max-w-lg', role = 'dialog', children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="tw fixed inset-0 z-[600] flex items-end justify-center bg-slate-900/45 font-sans backdrop-blur-[2px] sm:items-center sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        className={cx('flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface text-ink shadow-2xl sm:rounded-2xl', size)}
      >
        {children}
      </div>
    </div>
  );
}

const headerIconTones = {
  primary: 'bg-primary-soft text-primary',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  success: 'bg-success-bg text-success',
};

export function ModalHeader({ id, icon, tone = 'primary', title, subtitle, onClose, aside }) {
  return (
    <div className="flex items-start gap-3 border-b border-border px-6 py-5">
      {icon ? (
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', headerIconTones[tone])}>
          <Icon name={icon} className="h-5 w-5" />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <h3 id={id} className="m-0 text-lg font-bold text-ink-heading">{title}</h3>
        {subtitle ? <p className="m-0 mt-0.5 text-sm text-ink-muted">{subtitle}</p> : null}
      </div>
      {aside}
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-muted transition hover:bg-canvas hover:text-ink-heading"
        >
          <Icon name="close" className="h-5 w-5" />
        </button>
      ) : null}
    </div>
  );
}

export function ModalBody({ children, className = '' }) {
  return <div className={cx('flex-1 space-y-5 overflow-y-auto px-6 py-5', className)}>{children}</div>;
}

export function ModalFooter({ children, className = '' }) {
  return (
    <div className={cx('flex flex-col-reverse gap-2 border-t border-border bg-canvas px-6 py-4 sm:flex-row sm:justify-end', className)}>
      {children}
    </div>
  );
}

/** Simple confirm dialog (replaces window.confirm). */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', icon = 'trash', busy = false, onConfirm, onCancel }) {
  return (
    <Modal open={open} onClose={() => !busy && onCancel()} labelledBy="tw-confirm-title" size="max-w-md" role="alertdialog">
      <div className="px-6 pb-2 pt-6 text-center">
        <span className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full bg-danger-bg text-danger">
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <h3 id="tw-confirm-title" className="m-0 text-lg font-bold text-ink-heading">{title}</h3>
        <div className="mt-2 text-sm text-ink-muted">{message}</div>
      </div>
      <div className="flex flex-col-reverse gap-2 px-6 pb-6 pt-4 sm:flex-row">
        <button type="button" className={btn('secondary', 'md', 'flex-1')} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className={btn('danger', 'md', 'flex-1')} onClick={onConfirm} disabled={busy}>
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/** Label / value rows, e.g. totals. */
export function SummaryRow({ label, value, strong = false, tone }) {
  const toneClass = tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : strong ? 'text-ink-heading' : 'text-ink';
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
      <span className={strong ? 'font-semibold text-ink-heading' : 'text-ink-muted'}>{label}</span>
      <span className={cx('tabular-nums', strong ? 'font-bold' : 'font-medium', toneClass)}>{value}</span>
    </div>
  );
}
