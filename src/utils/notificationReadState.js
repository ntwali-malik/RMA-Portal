const STORAGE_PREFIX = 'rma.notifications.seen.v1';

function storageKey(userId) {
  const id = userId != null && Number.isFinite(Number(userId)) ? String(userId) : 'anon';
  return `${STORAGE_PREFIX}.${id}`;
}

/**
 * @returns {Record<string, number>}
 */
export function loadSeenNotificationCounts(userId) {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    /** @type {Record<string, number>} */
    const next = {};
    Object.entries(parsed).forEach(([id, count]) => {
      const n = Number(count);
      if (id && Number.isFinite(n) && n >= 0) next[id] = n;
    });
    return next;
  } catch {
    return {};
  }
}

/**
 * @param {number|string|null|undefined} userId
 * @param {Record<string, number>} seenMap
 */
export function saveSeenNotificationCounts(userId, seenMap) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(seenMap || {}));
  } catch {
    /* ignore quota / private mode */
  }
}

/**
 * How many items in this alert are still unread for the badge.
 * @param {{ id: string, count: number }} notification
 * @param {Record<string, number>} seenMap
 */
export function getUnreadCount(notification, seenMap) {
  const count = Number(notification?.count) || 0;
  if (count <= 0) return 0;
  const seen = Number(seenMap?.[notification.id]);
  if (!Number.isFinite(seen)) return count;
  return Math.max(0, count - seen);
}

/**
 * @param {Array<{ id: string, count: number }>} notifications
 * @param {Record<string, number>} seenMap
 */
export function countUnreadNotifications(notifications, seenMap) {
  if (!Array.isArray(notifications)) return 0;
  return notifications.reduce((sum, n) => sum + getUnreadCount(n, seenMap), 0);
}

/**
 * Mark the current alert snapshot as read.
 * @param {Array<{ id: string, count: number }>} notifications
 * @param {Record<string, number>} previousSeen
 */
export function markNotificationsSeen(notifications, previousSeen = {}) {
  /** @type {Record<string, number>} */
  const next = { ...previousSeen };
  const activeIds = new Set();
  (notifications || []).forEach((n) => {
    if (!n?.id) return;
    activeIds.add(n.id);
    next[n.id] = Number(n.count) || 0;
  });
  // Drop stale ids that are no longer active so old tallies don't linger forever.
  Object.keys(next).forEach((id) => {
    if (!activeIds.has(id) && !((notifications || []).some((n) => n.id === id))) {
      // keep only ids we just wrote; remove others
    }
  });
  const pruned = {};
  activeIds.forEach((id) => {
    pruned[id] = next[id];
  });
  return pruned;
}
