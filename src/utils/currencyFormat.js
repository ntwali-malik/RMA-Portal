/** Rwanda locale for grouping; expense amounts are always shown in RWF. */
const LOCALE = 'en-RW';
const RWF_LABEL = 'RWF';

/** Legacy / narrow symbols some APIs or Intl may emit — always show RWF in the UI. */
const RWF_ALIASES = new Set(['RF', 'FRW', 'RWF']);

/**
 * @param {string | null | undefined} currency
 */
export function normalizeCurrencyCode(currency) {
  const c = String(currency || RWF_LABEL).trim().toUpperCase();
  if (RWF_ALIASES.has(c)) return RWF_LABEL;
  return c;
}

/**
 * @param {unknown} amount
 * @param {{ maximumFractionDigits?: number; minimumFractionDigits?: number }} [options]
 */
export function formatRwf(amount, options = {}) {
  const { maximumFractionDigits = 4, minimumFractionDigits = 0 } = options;
  if (amount == null || amount === '') return '—';
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  try {
    const core = new Intl.NumberFormat(LOCALE, {
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(n);
    return `${core} ${RWF_LABEL}`;
  } catch {
    return `${n.toLocaleString(LOCALE)} ${RWF_LABEL}`;
  }
}

/** Full RWF labels for totals (e.g., 40,000 RWF). */
export function formatCompactRwf(amount) {
  if (amount == null || amount === '') return '—';
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  return formatRwf(n, { maximumFractionDigits: 0, minimumFractionDigits: 0 });
}

/**
 * Expense amounts are always Rwandan Francs.
 * @param {unknown} amount
 * @param {string | null | undefined} [_currency] ignored — kept for call-site compatibility
 */
export function formatExpenseAmount(amount, _currency) {
  if (amount == null || amount === '') return '—';
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  return formatRwf(n, { maximumFractionDigits: 0, minimumFractionDigits: 0 });
}

/** Same as {@link formatRwf} — kept for older call sites. */
export const formatMoney = formatRwf;

/** @deprecated Use {@link formatCompactRwf} */
export const formatCompactMoney = formatCompactRwf;
