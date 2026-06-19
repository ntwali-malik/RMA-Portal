/** @param {unknown} input */
export function txDateKey(input) {
  if (input == null || input === '') return '';
  const m = String(input).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

/** @param {string} date @param {string} from @param {string} to */
export function inDateRange(date, from, to) {
  const d = txDateKey(date);
  if (!d) return !from && !to;
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

export function defaultDateRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return {
    dateFrom: start.toISOString().slice(0, 10),
    dateTo: now.toISOString().slice(0, 10),
  };
}

/** @param {string} iso - YYYY-MM-DD */
export function formatIsoDateLabel(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).trim()}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatPeriodLabel(from, to) {
  if (from && to) return `${formatIsoDateLabel(from)} - ${formatIsoDateLabel(to)}`;
  if (from) return `From ${formatIsoDateLabel(from)}`;
  if (to) return `Until ${formatIsoDateLabel(to)}`;
  return 'All periods';
}

/** @param {Record<string, unknown>} t */
export function supplierKey(t) {
  if (t.sellerId != null && t.sellerId !== '') return `id:${t.sellerId}`;
  return `name:${String(t.sellerName || 'unknown').trim().toLowerCase()}`;
}

/** @param {Record<string, unknown>} t */
export function traderKey(t) {
  if (t.buyerId != null && t.buyerId !== '') return `id:${t.buyerId}`;
  return `name:${String(t.buyerName || 'unknown').trim().toLowerCase()}`;
}

/**
 * @param {Array<Record<string, unknown>>} transactions
 * @param {{
 *   dateFrom?: string;
 *   dateTo?: string;
 *   sellerId?: string;
 *   buyerId?: string;
 *   mineralId?: string;
 *   mineralName?: string;
 *   query?: string;
 * }} filters
 */
export function filterSupplyTransactions(transactions, filters = {}) {
  const {
    dateFrom = '',
    dateTo = '',
    sellerId = '',
    buyerId = '',
    mineralId = '',
    mineralName = '',
    query = '',
  } = filters;
  const q = query.trim().toLowerCase();

  return (Array.isArray(transactions) ? transactions : []).filter((t) => {
    const date = t.transactionDate || t.createdAt;
    if (!inDateRange(date, dateFrom, dateTo)) return false;

    if (sellerId) {
      const sid = t.sellerId ?? t.seller_id;
      if (String(sid) !== String(sellerId)) return false;
    }

    if (buyerId) {
      const bid = t.buyerId ?? t.buyer_id;
      if (String(bid) !== String(buyerId)) return false;
    }

    if (mineralId) {
      const mid = t.mineralId ?? t.mineral_id;
      if (String(mid) !== String(mineralId)) return false;
    }

    if (mineralName) {
      if (String(t.mineralName || '').trim().toLowerCase() !== mineralName.trim().toLowerCase()) {
        return false;
      }
    }

    if (q) {
      const haystack = [
        t.sellerName,
        t.buyerName,
        t.mineralName,
        t.status,
        t.saleType,
      ]
        .filter(Boolean)
        .map((v) => String(v).toLowerCase());
      if (!haystack.some((v) => v.includes(q))) return false;
    }

    return true;
  });
}

/**
 * @param {Array<Record<string, unknown>>} transactions
 */
export function buildSupplierRankings(transactions) {
  /** @type {Map<string, {
   *   key: string;
   *   sellerId: string | number | null;
   *   name: string;
   *   transactions: number;
   *   totalAmount: number;
   *   totalQuantity: number;
   *   traders: Set<string>;
   *   minerals: Set<string>;
   * }>} */
  const map = new Map();

  for (const t of transactions) {
    const key = supplierKey(t);
    const name = String(t.sellerName || 'Unknown supplier').trim() || 'Unknown supplier';
    if (!map.has(key)) {
      map.set(key, {
        key,
        sellerId: t.sellerId ?? t.seller_id ?? null,
        name,
        transactions: 0,
        totalAmount: 0,
        totalQuantity: 0,
        traders: new Set(),
        minerals: new Set(),
      });
    }
    const row = map.get(key);
    row.transactions += 1;
    row.totalAmount += Number(t.totalAmount) || 0;
    row.totalQuantity += Number(t.quantity) || 0;
    if (t.buyerName) row.traders.add(String(t.buyerName));
    if (t.mineralName) row.minerals.add(String(t.mineralName));
  }

  return Array.from(map.values())
    .map((row) => ({
      key: row.key,
      sellerId: row.sellerId,
      name: row.name,
      transactions: row.transactions,
      totalAmount: row.totalAmount,
      totalQuantity: row.totalQuantity,
      traderCount: row.traders.size,
      mineralCount: row.minerals.size,
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount || b.transactions - a.transactions);
}

/**
 * Mining company → mineral trader supply links for a period.
 * @param {Array<Record<string, unknown>>} transactions
 */
export function buildSupplyDestinations(transactions) {
  /** @type {Map<string, {
   *   supplierKey: string;
   *   supplierName: string;
   *   sellerId: string | number | null;
   *   traderKey: string;
   *   traderName: string;
   *   buyerId: string | number | null;
   *   transactions: number;
   *   totalAmount: number;
   *   totalQuantity: number;
   *   minerals: Set<string>;
   * }>} */
  const map = new Map();

  for (const t of transactions) {
    const sKey = supplierKey(t);
    const tKey = traderKey(t);
    const pairKey = `${sKey}::${tKey}`;
    if (!map.has(pairKey)) {
      map.set(pairKey, {
        supplierKey: sKey,
        supplierName: String(t.sellerName || '—').trim() || '—',
        sellerId: t.sellerId ?? t.seller_id ?? null,
        traderKey: tKey,
        traderName: String(t.buyerName || '—').trim() || '—',
        buyerId: t.buyerId ?? t.buyer_id ?? null,
        transactions: 0,
        totalAmount: 0,
        totalQuantity: 0,
        minerals: new Set(),
      });
    }
    const row = map.get(pairKey);
    row.transactions += 1;
    row.totalAmount += Number(t.totalAmount) || 0;
    row.totalQuantity += Number(t.quantity) || 0;
    if (t.mineralName) row.minerals.add(String(t.mineralName));
  }

  return Array.from(map.values())
    .map((row) => ({
      supplierKey: row.supplierKey,
      supplierName: row.supplierName,
      sellerId: row.sellerId,
      traderKey: row.traderKey,
      traderName: row.traderName,
      buyerId: row.buyerId,
      transactions: row.transactions,
      totalAmount: row.totalAmount,
      totalQuantity: row.totalQuantity,
      mineralList: Array.from(row.minerals).sort().join(', ') || '—',
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount || b.transactions - a.transactions);
}

/**
 * @param {Array<Record<string, unknown>>} transactions
 */
export function summarizeSupplyChain(transactions) {
  const rankings = buildSupplierRankings(transactions);
  const destinations = buildSupplyDestinations(transactions);
  const totalAmount = transactions.reduce((sum, t) => sum + (Number(t.totalAmount) || 0), 0);
  const totalQuantity = transactions.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0);
  const traders = new Set(destinations.map((d) => d.traderKey));
  const top = rankings[0] || null;

  return {
    transactionCount: transactions.length,
    totalAmount,
    totalQuantity,
    supplierCount: rankings.length,
    traderCount: traders.size,
    linkCount: destinations.length,
    topSupplier: top?.name || '—',
    topSupplierAmount: top?.totalAmount || 0,
    rankings,
    destinations,
  };
}

/** @param {unknown} input */
export function formatSupplyDate(input) {
  if (!input) return '-';
  const key = txDateKey(input);
  if (key) return formatIsoDateLabel(key);
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Line items for the mining-company UMUSANZU certificate (newest first).
 * @param {Array<Record<string, unknown>>} transactions
 */
export function buildUmusanzuLineItems(transactions) {
  return (Array.isArray(transactions) ? transactions : [])
    .map((t) => {
      const qty = Number(t.quantity) || 0;
      const total = Number(t.totalAmount) || 0;
      const unitPrice = Number(t.unitPrice) || 0;
      const saleType = String(t.saleType || t.sale_type || 'PRIMARY').toUpperCase();
      const isLocal = saleType === 'LOCAL';
      return {
        id: t.id,
        date: formatSupplyDate(t.transactionDate || t.createdAt),
        dateSort: txDateKey(t.transactionDate || t.createdAt),
        traderName: String(t.buyerName || '—').trim() || '—',
        mineral: String(t.mineralName || '—').trim() || '—',
        quantity: qty,
        unitPrice: isLocal ? null : unitPrice,
        totalAmount: isLocal ? null : total,
        contributionType: isLocal ? 'Local' : 'Standard',
        sellerName: String(t.sellerName || '—').trim() || '—',
      };
    })
    .sort((a, b) => String(a.dateSort).localeCompare(String(b.dateSort)));
}

/**
 * Mineral totals for UMUSANZU summary block.
 * @param {Array<ReturnType<typeof buildUmusanzuLineItems>[number]>} rows
 */
export function buildUmusanzuMineralTotals(rows) {
  /** @type {Map<string, { mineral: string; quantity: number; records: number; totalAmount: number }>} */
  const map = new Map();
  for (const row of rows) {
    const key = row.mineral;
    if (!map.has(key)) {
      map.set(key, { mineral: key, quantity: 0, records: 0, totalAmount: 0 });
    }
    const entry = map.get(key);
    entry.quantity += row.quantity;
    entry.records += 1;
    entry.totalAmount += Number(row.totalAmount) || 0;
  }
  return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity || a.mineral.localeCompare(b.mineral));
}

/**
 * @param {Array<Record<string, unknown>>} transactions
 */
export function summarizeUmusanzuReport(transactions) {
  const rows = buildUmusanzuLineItems(transactions);
  const mineralTotals = buildUmusanzuMineralTotals(rows);
  const traders = new Set(rows.map((r) => r.traderName).filter((n) => n && n !== '—'));
  const minerals = new Set(rows.map((r) => r.mineral).filter((n) => n && n !== '—'));
  const standardRows = rows.filter((r) => r.contributionType === 'Standard');
  return {
    rows,
    mineralTotals,
    transactionCount: rows.length,
    totalQuantity: rows.reduce((sum, r) => sum + r.quantity, 0),
    totalAmount: standardRows.reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0),
    traderCount: traders.size,
    mineralCount: minerals.size,
    standardCount: standardRows.length,
    localCount: rows.length - standardRows.length,
  };
}

/**
 * Monthly supply totals for one mining company (seller).
 * @param {Array<Record<string, unknown>>} transactions
 * @param {string | number} sellerId
 * @param {number} year
 */
export function sumMonthlySupplierSupply(transactions, sellerId, year) {
  const amounts = Array(12).fill(0);
  const quantities = Array(12).fill(0);
  const deliveries = Array(12).fill(0);
  const allCompanies = sellerId == null || sellerId === '' || sellerId === 'all';
  for (const t of transactions || []) {
    if (!allCompanies) {
      const sid = t.sellerId ?? t.seller_id;
      if (String(sid) !== String(sellerId)) continue;
    }
    const td = t.transactionDate;
    if (!td || typeof td !== 'string') continue;
    const y = Number(td.slice(0, 4));
    const m = Number(td.slice(5, 7)) - 1;
    if (y !== year || m < 0 || m > 11) continue;
    amounts[m] += Number(t.totalAmount) || 0;
    quantities[m] += Number(t.quantity) || 0;
    deliveries[m] += 1;
  }
  return { amounts, quantities, deliveries };
}
