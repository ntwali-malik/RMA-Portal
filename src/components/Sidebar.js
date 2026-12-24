import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { SIDEBAR_LOGO_HEIGHT, SIDEBAR_LOGO_SRC, SIDEBAR_LOGO_WIDTH } from '../auth/authLogo';
import { cx, Icon } from './ui/tw';

/** With this many links or fewer, every group starts open: nothing is worth hiding. */
const OPEN_ALL_LIMIT = 10;

const focusRing = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70';

/**
 * Main navigation: fixed column on desktop, slide-in drawer below 901px.
 * @param {{ groups: { label: string, items: { label: string, path: string, icon: string }[] }[],
 *   pathname: string, open: boolean, onClose: () => void, name: string, email?: string,
 *   initials: string, role?: string, onSignOut: () => void }} props
 */
export default function Sidebar({ groups, pathname, open, onClose, name, email, initials, role, onSignOut }) {
  /** Only groups the user has toggled are in here; the rest follow the default. */
  const [toggled, setToggled] = useState({});
  const totalItems = groups.reduce((sum, group) => sum + group.items.length, 0);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const isActive = (item) => pathname === item.path || (item.path === '/dashboard' && pathname === '/home');

  return (
    // display: contents keeps the aside a direct cell of the page grid
    <div className="tw contents font-sans">
      {open ? (
        <div className="fixed inset-0 z-[190] bg-slate-900/50 min-[901px]:hidden" onClick={onClose} role="presentation" />
      ) : null}

      <aside
        aria-label="Sidebar"
        className={cx(
          'flex min-h-0 min-w-0 flex-col border-r border-black/10 bg-sidebar text-white',
          'max-[900px]:fixed max-[900px]:inset-y-0 max-[900px]:left-0 max-[900px]:z-[200] max-[900px]:w-[280px] max-[900px]:max-w-[86vw]',
          'max-[900px]:transition-[transform,visibility] max-[900px]:duration-200',
          open ? 'max-[900px]:shadow-2xl' : 'max-[900px]:invisible max-[900px]:-translate-x-full'
        )}
      >
        <div className="relative flex shrink-0 items-center gap-3 px-4 pb-4 pt-5">
          <img
            src={SIDEBAR_LOGO_SRC}
            alt=""
            width={SIDEBAR_LOGO_WIDTH}
            height={SIDEBAR_LOGO_HEIGHT}
            decoding="async"
            className="block h-auto w-[56px] shrink-0"
          />
          <span className="min-w-0">
            <span className="block text-[15px] font-bold leading-tight tracking-tight text-white">RMA Portal</span>
            <span className="mt-0.5 block whitespace-nowrap text-[10.5px] leading-tight text-white/60">Rwanda Mining Association</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className={cx('absolute right-2 top-2 grid h-9 w-9 cursor-pointer place-items-center rounded-lg bg-transparent text-white/70 transition hover:bg-white/10 hover:text-white min-[901px]:hidden', focusRing)}
          >
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-4 h-px shrink-0 bg-white/10" aria-hidden="true" />

        <nav
          aria-label="Main"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4 [scrollbar-color:rgba(255,255,255,0.2)_transparent] [scrollbar-width:thin]"
        >
          {groups.map((group) => {
            const hasActive = group.items.some(isActive);
            const isOpen = toggled[group.label] ?? (hasActive || totalItems <= OPEN_ALL_LIMIT);
            const listId = `nav-${group.label.toLowerCase().replace(/\s+/g, '-')}`;
            return (
              <div key={group.label}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={listId}
                  onClick={() => setToggled((prev) => ({ ...prev, [group.label]: !isOpen }))}
                  className={cx(
                    'flex w-full cursor-pointer items-center gap-2 rounded-md bg-transparent px-3 py-1.5 text-left font-sans text-[11px] font-semibold uppercase tracking-[0.08em] transition hover:text-white',
                    hasActive || isOpen ? 'text-white/55' : 'text-white/45',
                    focusRing
                  )}
                >
                  <span className="flex-1">{group.label}</span>
                  {/* The current page is inside a closed group */}
                  {hasActive && !isOpen ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" /> : null}
                  <Icon name="chevron" className={cx('h-3 w-3 transition-transform duration-200', isOpen && 'rotate-90')} strokeWidth={2.4} />
                </button>

                <div
                  className={cx(
                    'grid transition-[grid-template-rows,visibility] duration-200',
                    isOpen ? 'grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
                  )}
                >
                  <ul id={listId} className="m-0 min-h-0 list-none space-y-0.5 overflow-hidden p-0">
                    {group.items.map((item) => {
                      const active = isActive(item);
                      return (
                        <li key={item.path} className="first:pt-1">
                          <Link
                            to={item.path}
                            onClick={onClose}
                            aria-current={active ? 'page' : undefined}
                            className={cx(
                              'relative flex min-h-[40px] items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] leading-snug no-underline transition-colors',
                              active
                                ? 'bg-white/[0.12] font-semibold text-white'
                                : 'font-medium text-white/75 hover:bg-white/[0.06] hover:text-white',
                              focusRing
                            )}
                          >
                            {active ? (
                              <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-emerald-300" aria-hidden="true" />
                            ) : null}
                            <Icon
                              name={item.icon}
                              className={cx('h-[18px] w-[18px] shrink-0', active ? 'text-emerald-300' : 'text-white/60')}
                            />
                            <span className="min-w-0">{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="shrink-0 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-black/15 p-2.5 ring-1 ring-inset ring-white/10">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-300 text-xs font-bold text-sidebar" aria-hidden="true">
              {initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold leading-tight text-white" title={name}>{name}</span>
              <span className="mt-0.5 block truncate text-[11.5px] leading-tight text-white/60" title={email || undefined}>
                {role || (email !== name ? email : '')}
              </span>
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              aria-label="Sign out"
              className={cx('grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-lg bg-transparent text-white/65 transition hover:bg-white/10 hover:text-white', focusRing)}
            >
              <Icon name="logout" className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
