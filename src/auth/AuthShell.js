import { useState } from 'react';
import { btn, cx, Icon, inputBase, Spinner } from '../components/ui/tw';
import { SIDEBAR_LOGO_HEIGHT, SIDEBAR_LOGO_SRC, SIDEBAR_LOGO_WIDTH } from './authLogo';

const photo = { backgroundImage: `url(${process.env.PUBLIC_URL || ''}/login.jpg)` };

/**
 * Shared layout for the sign-in screens: photo on the left (large screens only), form on the right.
 * @param {{ headline: string, blurb: string, title: string, subtitle?: import('react').ReactNode,
 *   children: import('react').ReactNode, footer?: import('react').ReactNode }} props
 */
export default function AuthShell({ headline, blurb, title, subtitle, children, footer }) {
  return (
    <div className="tw min-h-[100dvh] bg-surface font-sans text-ink lg:grid lg:grid-cols-[1.15fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar lg:sticky lg:top-0 lg:block lg:h-[100dvh]">
        <div className="absolute inset-0 bg-cover bg-[position:62%_center]" style={photo} aria-hidden="true" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" aria-hidden="true" />
        <div className="absolute inset-x-0 bottom-0 p-10 xl:p-14">
          <p className="m-0 max-w-[16ch] text-4xl font-bold leading-[1.12] tracking-tight text-white xl:text-5xl">{headline}</p>
          <p className="m-0 mt-4 max-w-[46ch] text-base leading-relaxed text-white/85">{blurb}</p>
        </div>
      </aside>

      <main className="flex min-h-[100dvh] flex-col items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-[400px]">
          <img
            src={SIDEBAR_LOGO_SRC}
            alt="Rwanda Mining Association"
            width={SIDEBAR_LOGO_WIDTH}
            height={SIDEBAR_LOGO_HEIGHT}
            className="block h-auto w-[132px]"
          />
          <h1 className="m-0 mt-8 text-[28px] font-bold leading-tight tracking-tight text-ink-heading">{title}</h1>
          {subtitle ? <p className="m-0 mt-2 text-[15px] leading-relaxed text-ink-muted">{subtitle}</p> : null}
          <div className="mt-7 space-y-5">{children}</div>
          {footer ? <div className="mt-8 border-t border-border pt-5 text-sm text-ink-muted">{footer}</div> : null}
        </div>
      </main>
    </div>
  );
}

export const authLinkClass =
  'rounded font-semibold text-primary no-underline hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20';

const fieldInput = cx(inputBase, 'h-12 pl-11 !text-[15px]');

function AuthField({ id, label, icon, action, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink-heading">{label}</label>
      <div className="relative">
        <Icon name={icon} className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink-faint" />
        {children}
        {action}
      </div>
    </div>
  );
}

export function EmailField({ label = 'Email address', ...props }) {
  return (
    <AuthField id={props.id} label={label} icon="mail">
      <input name="email" type="email" autoComplete="email" placeholder="you@example.com" {...props} className={cx(fieldInput, 'pr-3.5')} />
    </AuthField>
  );
}

/** Password input with a show / hide button. */
export function PasswordField({ label, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <AuthField
      id={props.id}
      label={label}
      icon="lock"
      action={(
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          disabled={props.disabled}
          className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-lg bg-transparent text-ink-muted transition hover:bg-canvas hover:text-ink-heading focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} className="h-[18px] w-[18px]" />
        </button>
      )}
    >
      <input {...props} type={visible ? 'text' : 'password'} className={cx(fieldInput, 'pr-12')} />
    </AuthField>
  );
}

export function SubmitButton({ busy, busyLabel, children }) {
  return (
    <button type="submit" className={btn('primary', 'lg', 'w-full !h-12 !text-[15px]')} disabled={busy}>
      {busy ? <><Spinner />{busyLabel}</> : children}
    </button>
  );
}
