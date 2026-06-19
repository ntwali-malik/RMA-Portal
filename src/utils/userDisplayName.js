/** @param {{ firstName?: string, lastName?: string, name?: string, displayName?: string, email?: string } | null | undefined} user */
export function formatPortalUserName(user) {
  if (!user) return '';
  const first = String(user.firstName || '').trim();
  const last = String(user.lastName || '').trim();
  const full = `${first} ${last}`.trim();
  if (full) return full;
  if (user.name) return String(user.name).trim();
  if (user.displayName) return String(user.displayName).trim();
  if (user.email) return String(user.email).trim();
  return '';
}
