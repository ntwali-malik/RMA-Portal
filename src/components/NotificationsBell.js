import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppNotifications } from '../hooks/useAppNotifications';
import { notificationCategoryLabel } from '../utils/appNotifications';
import {
  countUnreadNotifications,
  getUnreadCount,
  loadSeenNotificationCounts,
  markNotificationsSeen,
  saveSeenNotificationCounts,
} from '../utils/notificationReadState';

function BellIcon({ size = 16 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
      <path
        d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8 M13.73 21a2 2 0 01-3.46 0"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatCount(n) {
  if (n > 99) return '99+';
  return String(n);
}

/**
 * Topbar notifications bell with actionable, role-scoped alerts.
 * Badge shows only unopened/new alerts; opening the panel marks the current set as read.
 */
export default function NotificationsBell({ role, userId, user = null, enabled = true }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [seenMap, setSeenMap] = useState(() => loadSeenNotificationCounts(userId));
  /** Ids that were new when this panel session opened (for "New" labels). */
  const [sessionNewIds, setSessionNewIds] = useState(() => new Set());
  const rootRef = useRef(/** @type {HTMLDivElement|null} */ (null));
  const markedOnOpenRef = useRef(false);
  const { notifications, loading, refresh } = useAppNotifications({
    role,
    userId,
    user,
    enabled,
  });

  useEffect(() => {
    setSeenMap(loadSeenNotificationCounts(userId));
    markedOnOpenRef.current = false;
    setSessionNewIds(new Set());
  }, [userId]);

  const unreadTotal = useMemo(
    () => countUnreadNotifications(notifications, seenMap),
    [notifications, seenMap],
  );

  const hasUnread = unreadTotal > 0;

  function persistSeen(next) {
    setSeenMap(next);
    saveSeenNotificationCounts(userId, next);
  }

  useEffect(() => {
    if (!open) {
      markedOnOpenRef.current = false;
      return undefined;
    }
    function onPointerDown(e) {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setSessionNewIds(new Set());
      }
    }
    function onKey(e) {
      if (e.key === 'Escape') {
        setOpen(false);
        setSessionNewIds(new Set());
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Opening the panel clears the unread badge for the current snapshot.
  useEffect(() => {
    if (!open || loading || markedOnOpenRef.current) return;

    const newIds = new Set();
    notifications.forEach((n) => {
      if (getUnreadCount(n, seenMap) > 0) newIds.add(n.id);
    });
    setSessionNewIds(newIds);

    const next = markNotificationsSeen(notifications, seenMap);
    persistSeen(next);
    markedOnOpenRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, loading, notifications]);

  function onToggle() {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        markedOnOpenRef.current = false;
        refresh();
      } else {
        setSessionNewIds(new Set());
      }
      return next;
    });
  }

  function onSelect(item) {
    setOpen(false);
    setSessionNewIds(new Set());
    if (item?.path) navigate(item.path, item.state ? { state: item.state } : undefined);
  }

  return (
    <div className={`topbar-bell-wrap${open ? ' topbar-bell-wrap--open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className={`topbar-bell${hasUnread ? ' topbar-bell--active' : ''}`}
        aria-label={hasUnread ? `Notifications, ${unreadTotal} new` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={onToggle}
      >
        <BellIcon />
        {hasUnread ? (
          <span className="topbar-bell-count" aria-hidden="true">{formatCount(unreadTotal)}</span>
        ) : null}
      </button>

      {open ? (
        <div className="topbar-bell-panel" role="dialog" aria-label="Notifications">
          <div className="topbar-bell-panel-head">
            <div>
              <strong>Notifications</strong>
              <span>
                {sessionNewIds.size > 0
                  ? `${sessionNewIds.size} opened just now`
                  : notifications.length > 0
                    ? 'No new alerts'
                    : 'You are up to date'}
              </span>
            </div>
            <button type="button" className="topbar-bell-refresh" onClick={() => refresh()} disabled={loading}>
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {loading && notifications.length === 0 ? (
            <p className="topbar-bell-empty">Checking for alerts…</p>
          ) : notifications.length === 0 ? (
            <p className="topbar-bell-empty">No pending approvals, returned items, or license alerts.</p>
          ) : (
            <ul className="topbar-bell-list">
              {notifications.map((item) => {
                const isNew = sessionNewIds.has(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`topbar-bell-item topbar-bell-item--${item.severity}${isNew ? ' topbar-bell-item--new' : ' topbar-bell-item--seen'}`}
                      onClick={() => onSelect(item)}
                    >
                      <span className="topbar-bell-item-meta">
                        <span className="topbar-bell-item-cat">
                          {notificationCategoryLabel(item.category)}
                          {isNew ? <span className="topbar-bell-item-new-tag">New</span> : null}
                        </span>
                        <span className="topbar-bell-item-count">{item.count}</span>
                      </span>
                      <span className="topbar-bell-item-title">{item.title}</span>
                      <span className="topbar-bell-item-detail">{item.detail}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
