/** Days before expiry treated as “expiring soon”. */
export const LICENSE_EXPIRING_SOON_DAYS = 60;

/**
 * @returns {'VALID'|'EXPIRING_SOON'|'EXPIRED'|'MISSING'|null}
 */
export function getLicenseExpiryStatus(expiryDate, { soonDays = LICENSE_EXPIRING_SOON_DAYS, today = new Date() } = {}) {
  if (!expiryDate) return 'MISSING';
  const expiry = parseLicenseDate(expiryDate);
  if (!expiry) return 'MISSING';

  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diffDays = Math.round((expiry.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays < 0) return 'EXPIRED';
  if (diffDays <= soonDays) return 'EXPIRING_SOON';
  return 'VALID';
}

export function formatLicenseExpiryStatus(status) {
  switch (status) {
    case 'VALID':
      return 'Valid';
    case 'EXPIRING_SOON':
      return 'Expiring soon';
    case 'EXPIRED':
      return 'Expired';
    case 'MISSING':
      return 'No expiry set';
    default:
      return '—';
  }
}

export function licenseExpiryStatusClass(status) {
  switch (status) {
    case 'VALID':
      return 'license-expiry-pill license-expiry-pill--valid';
    case 'EXPIRING_SOON':
      return 'license-expiry-pill license-expiry-pill--soon';
    case 'EXPIRED':
      return 'license-expiry-pill license-expiry-pill--expired';
    case 'MISSING':
      return 'license-expiry-pill license-expiry-pill--missing';
    default:
      return 'license-expiry-pill';
  }
}

export function formatLicenseExpiryDate(value) {
  const d = parseLicenseDate(value);
  if (!d) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getMemberLicenseEntries(member, options) {
  const roles = Array.isArray(member?.roles) ? member.roles : [];
  const entries = [];
  if (roles.includes('MINING_COMPANY')) {
    entries.push({
      kind: 'mining',
      label: 'Mining license',
      number: member.miningLicenseNumber || '',
      expiry: member.miningLicenseExpiry,
      status: getLicenseExpiryStatus(member.miningLicenseExpiry, options),
    });
  }
  if (roles.includes('MINERAL_TRADER')) {
    entries.push({
      kind: 'trader',
      label: 'Trader license',
      number: member.traderLicenseNumber || '',
      expiry: member.traderLicenseExpiry,
      status: getLicenseExpiryStatus(member.traderLicenseExpiry, options),
    });
  }
  return entries;
}

const STATUS_SEVERITY = {
  EXPIRED: 0,
  MISSING: 1,
  EXPIRING_SOON: 2,
  VALID: 3,
};

export function getWorstLicenseStatus(statuses) {
  const list = (statuses || []).filter(Boolean);
  if (!list.length) return null;
  return list.reduce((worst, status) => {
    if (worst == null) return status;
    return (STATUS_SEVERITY[status] ?? 99) < (STATUS_SEVERITY[worst] ?? 99) ? status : worst;
  }, null);
}

export function getMemberWorstLicenseStatus(member, options) {
  return getWorstLicenseStatus(getMemberLicenseEntries(member, options).map((e) => e.status));
}

export function memberHasExpiringOrExpiredLicense(member, options) {
  const status = getMemberWorstLicenseStatus(member, options);
  return status === 'EXPIRED' || status === 'EXPIRING_SOON' || status === 'MISSING';
}

export function memberMatchesLicenseFilter(member, filter, options) {
  if (!filter) return true;
  const statuses = getMemberLicenseEntries(member, options).map((e) => e.status);
  if (!statuses.length) return false;
  if (filter === 'ATTENTION') {
    return statuses.some((s) => s === 'EXPIRED' || s === 'EXPIRING_SOON' || s === 'MISSING');
  }
  if (filter === 'EXPIRED') return statuses.some((s) => s === 'EXPIRED');
  if (filter === 'EXPIRING_SOON') return statuses.some((s) => s === 'EXPIRING_SOON');
  if (filter === 'VALID') return statuses.every((s) => s === 'VALID') && statuses.length > 0;
  return true;
}

function parseLicenseDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const raw = String(value).trim();
  // ISO yyyy-mm-dd (from API LocalDate)
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) {
    return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
