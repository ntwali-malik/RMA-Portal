import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listMembers } from '../services/memberService';
import { listMinerals } from '../services/mineralService';
import { createTransactionBatch } from '../services/transactionBatchService';
import {
  createMineralTransaction,
  deleteMineralTransaction,
  listMineralTransactions,
  updateMineralTransaction,
} from '../services/mineralTransactionService';
import { canRecordMineralContributionsFor, canViewMineralTransactionsFor, getCurrentRole, isMineralTraderUser, parseJwtPayload } from '../auth/authSession';
import {
  filterTransactionsForTrader,
  findMineralTraderMemberByEmail,
  getTraderMemberId,
} from '../utils/traderMember';
import { memberHasRole } from '../utils/memberRoles';
import { clearStoredToken, getStoredToken } from '../auth/authStorage';
import { ApiError, getCurrentUser } from '../services/userService';
import { formatRwf } from '../utils/currencyFormat';
import {
  SALE_TYPE_LOCAL,
  SALE_TYPE_PRIMARY,
  isBillableSale,
  normalizeSaleType,
  saleTypeLabel,
  saleTypeShortLabel,
  showsPricing,
} from '../utils/mineralSaleType';
import { todayIso } from '../utils/fieldRules';
import './mineralTransactionsPage.css';

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expired. Please sign in.';
    if (error.status === 403) {
      return 'Access denied. Contact your admin.';
    }
    return typeof error.body === 'string' && error.body ? error.body : error.message || 'Request failed';
  }
  return 'Something went wrong. Try again.';
}

function formatQuantity(n) {
  if (n == null || n === '') return '—';
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n);
  return num.toLocaleString('en-RW', { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}

function formatMoneyForSale(rowOrSaleType, amount) {
  if (!showsPricing(rowOrSaleType)) return '—';
  if (amount == null || amount === '') return '—';
  return formatRwf(amount);
}

const UNDATED_MONTH = '_undated';
const NODATE_DAY = '_nodate';

/** @param {unknown} input */
function txDayKey(input) {
  if (input == null || input === '') return '';
  const s = String(input).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function formatHistoryTableDate(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatMonthGroupCompact(monthKey) {
  if (monthKey === UNDATED_MONTH) return 'Undated';
  const [y, mo] = monthKey.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(mo)) return String(monthKey);
  return new Date(y, mo - 1, 1).toLocaleString(undefined, { month: 'short', year: 'numeric' });
}

function formatDayGroupCompact(dayKey) {
  if (dayKey === NODATE_DAY) return 'No date';
  const [y, mo, d] = dayKey.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return String(dayKey);
  return new Date(y, mo - 1, d, 12, 0, 0).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function TruncateCell({ text, className = '' }) {
  const value = text || '—';
  return (
    <span className={`mtb-truncate${className ? ` ${className}` : ''}`} title={value !== '—' ? value : undefined}>
      {value}
    </span>
  );
}

function HistoryPartiesCell({ sellerName, buyerName, saleType }) {
  const isLocal = String(saleType || '').toUpperCase() === SALE_TYPE_LOCAL;
  const fromRole = isLocal ? 'Seller' : 'Mining Company';
  const toRole = 'Mineral Trader';
  return (
    <div className="mtb-party-flow">
      <div className="mtb-party-block">
        <span className="mtb-party-role">{fromRole}</span>
        <TruncateCell text={sellerName} className="mtb-party-from" />
      </div>
      <span className="mtb-party-arrow" aria-hidden="true">→</span>
      <div className="mtb-party-block">
        <span className="mtb-party-role">{toRole}</span>
        <TruncateCell text={buyerName} className="mtb-party-to" />
      </div>
    </div>
  );
}

function rowTemplate(batchDate) {
  return {
    sellerId: '',
    mineralId: '',
    quantity: '',
    unitPrice: '',
    transactionDate: batchDate || new Date().toISOString().slice(0, 10),
  };
}

function SaleTypeBadge({ saleType }) {
  const type = normalizeSaleType({ saleType });
  const local = type === SALE_TYPE_LOCAL;
  return (
    <span
      className={`mtb-sale-badge${local ? ' mtb-sale-badge--local' : ' mtb-sale-badge--primary'}`}
      title={local ? 'Trader-to-trader resale — not on RMA invoice' : 'Mining company to trader — on monthly RMA invoice'}
    >
      {saleTypeShortLabel(type)}
    </span>
  );
}

export default function MineralTransactionsPage({ embedded = false, readOnly = false, profileUser = null }) {
  const navigate = useNavigate();
  const [sessionUser, setSessionUser] = useState(profileUser);
  const canRecordContributions = useMemo(
    () => canRecordMineralContributionsFor(getCurrentRole(), sessionUser),
    [sessionUser]
  );
  const effectiveReadOnly = readOnly && !canRecordContributions;
  const [rows, setRows] = useState([]);
  const [members, setMembers] = useState([]);
  const [minerals, setMinerals] = useState([]);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState(effectiveReadOnly ? 'history' : 'record');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterBuyerId, setFilterBuyerId] = useState('');
  const [filterSellerId, setFilterSellerId] = useState('');
  const [filterMineralId, setFilterMineralId] = useState('');
  const [filterSaleType, setFilterSaleType] = useState('');
  const [recordSaleMode, setRecordSaleMode] = useState(SALE_TYPE_PRIMARY);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [editingRowId, setEditingRowId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [currentUserName, setCurrentUserName] = useState('');

  const authPayload = useMemo(() => parseJwtPayload(getStoredToken()), []);
  const isTraderUser = isMineralTraderUser();
  const userEmail = typeof authPayload?.email === 'string' ? authPayload.email : '';
  const currentUserId = Number(authPayload?.sub);
  const tokenFullName = `${authPayload?.firstName || ''} ${authPayload?.lastName || ''}`.trim();
  const currentUserLabel = useMemo(() => {
    if (currentUserName) return currentUserName;
    if (tokenFullName) return tokenFullName;
    if (typeof authPayload?.name === 'string' && authPayload.name.trim()) return authPayload.name.trim();
    if (typeof authPayload?.preferred_username === 'string' && authPayload.preferred_username.trim()) {
      return authPayload.preferred_username.trim();
    }
    if (typeof authPayload?.email === 'string' && authPayload.email.trim()) return authPayload.email.trim();
    return Number.isFinite(currentUserId) ? `User #${currentUserId}` : 'Current user';
  }, [authPayload?.email, authPayload?.name, authPayload?.preferred_username, currentUserId, currentUserName, tokenFullName]);

  const [batchForm, setBatchForm] = useState({
    buyerId: '',
    batchDate: new Date().toISOString().slice(0, 10),
  });
  const [draftRows, setDraftRows] = useState([rowTemplate(new Date().toISOString().slice(0, 10))]);
  const [fieldErrors, setFieldErrors] = useState({ buyerId: '', batchDate: '', rows: '' });
  const [rowErrors, setRowErrors] = useState([]);
  const historyColSpan = effectiveReadOnly ? 7 : 8;

  const sellerOptions = useMemo(
    () => members.filter((m) => memberHasRole(m, 'MINING_COMPANY')),
    [members]
  );
  const buyerOptions = useMemo(
    () => members.filter((m) => memberHasRole(m, 'MINERAL_TRADER')),
    [members]
  );

  const traderMember = useMemo(
    () => (isTraderUser ? findMineralTraderMemberByEmail(members, userEmail) : null),
    [isTraderUser, members, userEmail]
  );
  const traderMemberId = getTraderMemberId(traderMember);
  const traderCompanyName = traderMember?.companyName || '';

  const scopedRows = useMemo(() => {
    if (!isTraderUser) return rows;
    if (!traderMember) return [];
    return filterTransactionsForTrader(rows, traderMember);
  }, [rows, isTraderUser, traderMember]);

  const draftSellerOptions = useMemo(() => {
    if (recordSaleMode === SALE_TYPE_LOCAL) {
      const buyerId = batchForm.buyerId;
      return buyerOptions.filter((m) => String(m.id) !== String(buyerId));
    }
    return sellerOptions;
  }, [recordSaleMode, batchForm.buyerId, buyerOptions, sellerOptions]);

  const historySellerFilterOptions = useMemo(() => {
    const byId = new Map();
    for (const m of sellerOptions) byId.set(String(m.id), m);
    for (const m of buyerOptions) byId.set(String(m.id), m);
    return [...byId.values()].sort((a, b) =>
      String(a.companyName || '').localeCompare(String(b.companyName || ''), undefined, { sensitivity: 'base' })
    );
  }, [sellerOptions, buyerOptions]);

  /** Only treat 401 on the main transactions API as session expiry (not members/minerals). */
  function handleSessionExpired(error) {
    if (!(error instanceof ApiError) || error.status !== 401) {
      return false;
    }
    if (embedded) {
      setError('Session expired. Please sign in again.');
      return true;
    }
    clearStoredToken();
    navigate('/login', { replace: true });
    return true;
  }

  function handleApiError(error, fallbackMessage) {
    if (error instanceof ApiError && error.status === 401) {
      return normalizeError(error);
    }
    if (error instanceof ApiError) {
      return normalizeError(error);
    }
    return fallbackMessage;
  }

  async function fetchPage() {
    setLoading(true);
    setError('');
    const messages = [];

    try {
      try {
        const txData = await listMineralTransactions();
        setRows(Array.isArray(txData) ? txData : []);
      } catch (e) {
        setRows([]);
        if (handleSessionExpired(e)) {
          return;
        }
        messages.push(handleApiError(e, 'Could not load RMA contributions.'));
      }

      try {
        const memberData = await listMembers();
        setMembers(Array.isArray(memberData) ? memberData : []);
      } catch (e) {
        setMembers([]);
        if (!(e instanceof ApiError && e.status === 401)) {
          messages.push(
            handleApiError(
              e,
              'Could not load members for buyer and seller selection. You may need an administrator to grant access.'
            )
          );
        }
      }

      try {
        const mineralData = await listMinerals();
        setMinerals(Array.isArray(mineralData) ? mineralData : []);
      } catch (e) {
        setMinerals([]);
        if (!(e instanceof ApiError && e.status === 401)) {
          messages.push(handleApiError(e, 'Could not load minerals for contribution lines.'));
        }
      }

      try {
        const me = await getCurrentUser();
        setSessionUser(me?.user ?? null);
        const name = me?.user
          ? `${me.user.firstName || ''} ${me.user.lastName || ''}`.trim()
          : '';
        setCurrentUserName(name || '');
      } catch {
        setSessionUser(profileUser);
        setCurrentUserName('');
      }

      if (messages.length > 0) {
        setError(messages[0]);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (embedded) {
      fetchPage();
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const me = await getCurrentUser();
        if (!canViewMineralTransactionsFor(getCurrentRole(), me?.user)) {
          navigate('/dashboard', { replace: true });
          return;
        }
        if (!cancelled) await fetchPage();
      } catch {
        if (!cancelled) navigate('/dashboard', { replace: true });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, navigate]);

  useEffect(() => {
    if (profileUser) setSessionUser(profileUser);
  }, [profileUser]);

  useEffect(() => {
    if (effectiveReadOnly && activeTab !== 'history') {
      setActiveTab('history');
    }
  }, [effectiveReadOnly, activeTab]);

  useEffect(() => {
    if (!isTraderUser || traderMemberId == null) return;
    setBatchForm((prev) => {
      if (String(prev.buyerId) === String(traderMemberId)) return prev;
      return { ...prev, buyerId: String(traderMemberId) };
    });
  }, [isTraderUser, traderMemberId]);

  const historyStructuredFiltered = useMemo(() => {
    return scopedRows.filter((r) => {
      const day = txDayKey(r.transactionDate);
      if (filterDateFrom && (!day || day < filterDateFrom)) return false;
      if (filterDateTo && (!day || day > filterDateTo)) return false;

      if (filterBuyerId) {
        const rid = r.buyerId ?? r.buyer_id;
        if (rid != null && rid !== '') {
          if (String(rid) !== filterBuyerId) return false;
        } else {
          const b = buyerOptions.find((x) => String(x.id) === filterBuyerId);
          if (!b) return false;
          if (String(r.buyerName || '').trim().toLowerCase() !== String(b.companyName || '').trim().toLowerCase()) {
            return false;
          }
        }
      }

      if (filterSellerId) {
        const rid = r.sellerId ?? r.seller_id;
        if (rid != null && rid !== '') {
          if (String(rid) !== filterSellerId) return false;
        } else {
          const s = historySellerFilterOptions.find((x) => String(x.id) === filterSellerId);
          if (!s) return false;
          if (String(r.sellerName || '').trim().toLowerCase() !== String(s.companyName || '').trim().toLowerCase()) {
            return false;
          }
        }
      }

      if (filterMineralId) {
        const mid = r.mineralId ?? r.mineral_id;
        if (mid != null && mid !== '') {
          if (String(mid) !== filterMineralId) return false;
        } else {
          const m = minerals.find((x) => String(x.id) === filterMineralId);
          if (!m) return false;
          if (String(r.mineralName || '').trim().toLowerCase() !== String(m.name || '').trim().toLowerCase()) {
            return false;
          }
        }
      }

      if (filterSaleType && normalizeSaleType(r) !== filterSaleType) {
        return false;
      }

      return true;
    });
  }, [
    scopedRows,
    filterDateFrom,
    filterDateTo,
    filterBuyerId,
    filterSellerId,
    filterMineralId,
    filterSaleType,
    buyerOptions,
    historySellerFilterOptions,
    minerals,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return historyStructuredFiltered;
    return historyStructuredFiltered.filter((r) =>
      [
        r.sellerName,
        r.buyerName,
        r.mineralName,
        r.transactionDate,
        r.quantity,
        r.unitPrice,
        r.totalAmount,
        saleTypeLabel(r.saleType),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [historyStructuredFiltered, query]);

  const hasActiveHistoryFilters = Boolean(
    filterDateFrom ||
      filterDateTo ||
      filterBuyerId ||
      filterSellerId ||
      filterMineralId ||
      filterSaleType
  );
  const draftLineCount = draftRows.length;

  function clearHistoryFilters() {
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterBuyerId('');
    setFilterSellerId('');
    setFilterMineralId('');
    setFilterSaleType('');
    setQuery('');
  }

  function onRecordSaleModeChange(mode) {
    setRecordSaleMode(mode);
    setDraftRows((prev) => prev.map((r) => ({ ...r, sellerId: '', unitPrice: '' })));
    setSuccessMessage('');
  }

  const isLocalRecord = recordSaleMode === SALE_TYPE_LOCAL;

  function resolveMemberIdByName(name, options) {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return '';
    const match = options.find((m) => String(m.companyName || '').trim().toLowerCase() === target);
    return match ? String(match.id) : '';
  }

  function resolveMineralIdByName(name) {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return '';
    const match = minerals.find((m) => String(m.name || '').trim().toLowerCase() === target);
    return match ? String(match.id) : '';
  }

  function beginEditRow(row) {
    if (effectiveReadOnly) return;
    const rowSaleType = normalizeSaleType(row);
    const sellerLookup = rowSaleType === SALE_TYPE_LOCAL ? buyerOptions : sellerOptions;
    const sellerId = row.sellerId != null ? String(row.sellerId) : resolveMemberIdByName(row.sellerName, sellerLookup);
    const buyerId = row.buyerId != null ? String(row.buyerId) : resolveMemberIdByName(row.buyerName, buyerOptions);
    const mineralId = row.mineralId != null ? String(row.mineralId) : resolveMineralIdByName(row.mineralName);
    setEditingRowId(row.id);
    setEditForm({
      saleType: normalizeSaleType(row),
      sellerId,
      buyerId,
      mineralId,
      quantity: row.quantity != null ? String(row.quantity) : '',
      unitPrice: row.unitPrice != null ? String(row.unitPrice) : '',
      transactionDate: txDayKey(row.transactionDate) || '',
    });
    setEditError('');
    setError('');
    setSuccessMessage('');
  }

  function cancelEditRow() {
    setEditingRowId(null);
    setEditForm(null);
    setEditError('');
  }

  function setEditField(name, value) {
    setEditForm((prev) => {
      if (!prev) return prev;
      if (name === 'mineralId') {
        const picked = minerals.find((m) => String(m.id) === value);
        const next = { ...prev, mineralId: value };
        if (showsPricing(prev.saleType) && picked) {
          next.unitPrice = String(picked.price);
        }
        return next;
      }
      if (name === 'buyerId' && prev.saleType === SALE_TYPE_LOCAL && String(prev.sellerId) === String(value)) {
        return { ...prev, buyerId: value, sellerId: '' };
      }
      return { ...prev, [name]: value };
    });
    setEditError('');
  }

  async function saveEditedRow() {
    if (!editingRowId || !editForm) return;
    if (!editForm.sellerId || !editForm.buyerId || !editForm.mineralId || !editForm.transactionDate) {
      setEditError('Mining company, mineral trader, mineral and date are required.');
      return;
    }
    if (!(Number(editForm.quantity) > 0)) {
      setEditError('Weight must be greater than zero.');
      return;
    }
    if (showsPricing(editForm.saleType) && !(Number(editForm.unitPrice) > 0)) {
      setEditError('Price per kg must be greater than zero for standard contributions.');
      return;
    }
    setEditSaving(true);
    setEditError('');
    setError('');
    try {
      const payload = {
        saleType: editForm.saleType || SALE_TYPE_PRIMARY,
        sellerId: Number(editForm.sellerId),
        buyerId: Number(editForm.buyerId),
        mineralId: Number(editForm.mineralId),
        quantity: Number(editForm.quantity),
        ...(showsPricing(editForm.saleType) ? { unitPrice: Number(editForm.unitPrice) } : {}),
        transactionDate: editForm.transactionDate,
      };
      await updateMineralTransaction(editingRowId, payload);
      setSuccessMessage('Record updated successfully.');
      cancelEditRow();
      await fetchPage();
    } catch (err) {
      if (!handleSessionExpired(err)) {
        setEditError(normalizeError(err));
      }
    } finally {
      setEditSaving(false);
    }
  }

  const groupedTransactionHistory = useMemo(() => {
    /** @type {Map<string, Map<string, typeof filtered>>} */
    const monthToDays = new Map();

    for (const r of filtered) {
      const dayKey = txDayKey(r.transactionDate);
      const monthKey = dayKey ? dayKey.slice(0, 7) : UNDATED_MONTH;
      if (!monthToDays.has(monthKey)) monthToDays.set(monthKey, new Map());
      const daysMap = monthToDays.get(monthKey);
      const dKey = dayKey || NODATE_DAY;
      if (!daysMap.has(dKey)) daysMap.set(dKey, []);
      daysMap.get(dKey).push(r);
    }

    const sortedMonthKeys = [...monthToDays.keys()]
      .filter((k) => k !== UNDATED_MONTH)
      .sort((a, b) => b.localeCompare(a));
    if (monthToDays.has(UNDATED_MONTH)) sortedMonthKeys.push(UNDATED_MONTH);

    return sortedMonthKeys.map((monthKey) => {
      const daysMap = monthToDays.get(monthKey);
      const dayKeys = [...daysMap.keys()]
        .filter((k) => k !== NODATE_DAY)
        .sort((a, b) => b.localeCompare(a));
      if (daysMap.has(NODATE_DAY)) dayKeys.push(NODATE_DAY);

      let monthCount = 0;
      let monthTotal = 0;
      const days = dayKeys.map((dKey) => {
        const list = [...(daysMap.get(dKey) || [])];
        list.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        const dayTotal = list.reduce(
          (acc, x) => (isBillableSale(x) ? acc + (Number(x.totalAmount) || 0) : acc),
          0
        );
        monthCount += list.length;
        monthTotal += dayTotal;
        return { dayKey: dKey, rows: list, dayTotal, rowCount: list.length };
      });

      return { monthKey, monthCount, monthTotal, days };
    });
  }, [filtered]);

  const draftTotals = useMemo(
    () => draftRows.map((r) => (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0)),
    [draftRows]
  );
  const batchTotal = useMemo(
    () => draftTotals.reduce((acc, n) => acc + n, 0),
    [draftTotals]
  );

  function setBatchField(name, value) {
    setBatchForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    setSuccessMessage('');
    if (name === 'batchDate') {
      setDraftRows((prev) => prev.map((r) => ({ ...r, transactionDate: r.transactionDate || value })));
    }
    if (name === 'buyerId' && recordSaleMode === SALE_TYPE_LOCAL) {
      setDraftRows((prev) =>
        prev.map((r) => (String(r.sellerId) === String(value) ? { ...r, sellerId: '' } : r))
      );
    }
  }

  const editSellerOptions = useMemo(() => {
    if (!editForm) return sellerOptions;
    if (editForm.saleType === SALE_TYPE_LOCAL) {
      return buyerOptions.filter((m) => String(m.id) !== String(editForm.buyerId));
    }
    return sellerOptions;
  }, [editForm, buyerOptions, sellerOptions]);

  function setDraftField(index, name, value) {
    setDraftRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        if (name === 'mineralId') {
          const picked = minerals.find((m) => String(m.id) === value);
          const next = { ...r, mineralId: value };
          if (!isLocalRecord && picked) {
            next.unitPrice = String(picked.price);
          }
          return next;
        }
        return { ...r, [name]: value };
      })
    );
    setSuccessMessage('');
    setFieldErrors((prev) => ({ ...prev, rows: '' }));
    setRowErrors((prev) => prev.map((e, i) => (i === index ? { ...e, [name]: '' } : e)));
  }

  function addRow() {
    setDraftRows((prev) => [...prev, rowTemplate(batchForm.batchDate)]);
    setRowErrors((prev) => [...prev, {}]);
    setSuccessMessage('');
  }

  function removeRow(index) {
    setDraftRows((prev) => prev.filter((_, i) => i !== index));
    setRowErrors((prev) => prev.filter((_, i) => i !== index));
    setSuccessMessage('');
  }

  async function onDelete(row) {
    const ok = window.confirm(
      `Remove this record?\n${row.sellerName} — ${row.mineralName} — ${row.transactionDate}`
    );
    if (!ok) return;
    setError('');
    try {
      await deleteMineralTransaction(row.id);
      await fetchPage();
    } catch (err) {
      if (!handleSessionExpired(err)) {
        setError(normalizeError(err));
      }
    }
  }

  function validateDraft() {
    const nextFieldErrors = { buyerId: '', batchDate: '', rows: '' };
    if (!batchForm.buyerId) nextFieldErrors.buyerId = 'Choose the mineral trader.';
    if (!batchForm.batchDate) nextFieldErrors.batchDate = 'Choose a date.';

    const perRowErrors = draftRows.map((r) => {
      const e = {};
      if (!r.sellerId) {
        e.sellerId = recordSaleMode === SALE_TYPE_LOCAL ? 'Choose selling trader' : 'Choose company';
      }
      if (!r.mineralId) e.mineralId = 'Choose mineral';
      if (!r.transactionDate) e.transactionDate = 'Choose date';
      if (!(Number(r.quantity) > 0)) e.quantity = 'Enter weight sold';
      if (!isLocalRecord && !(Number(r.unitPrice) > 0)) e.unitPrice = 'Enter price';
      return e;
    });

    if (draftRows.length === 0) nextFieldErrors.rows = 'Add at least one row.';
    if (perRowErrors.some((e) => Object.keys(e).length > 0) && !nextFieldErrors.rows) {
      nextFieldErrors.rows = 'Complete all rows before saving.';
    }

    setFieldErrors(nextFieldErrors);
    setRowErrors(perRowErrors);
    return !nextFieldErrors.buyerId && !nextFieldErrors.batchDate && !nextFieldErrors.rows;
  }

  async function saveBatchWithTransactions() {
    setSuccessMessage('');
    setError('');
    if (!Number.isFinite(currentUserId)) {
      setError('Cannot detect current logged-in user. Please sign in again.');
      return;
    }
    if (!validateDraft()) return;

    setSaving(true);
    try {
      const batchPayload = {
        buyerId: Number(batchForm.buyerId),
        batchDate: batchForm.batchDate,
        totalAmount: isLocalRecord ? 0 : batchTotal,
      };
      const createdBatch = await createTransactionBatch(batchPayload);
      const batchId = createdBatch?.id ?? createdBatch?.batchId ?? null;

      for (const r of draftRows) {
        const txPayload = {
          saleType: recordSaleMode,
          sellerId: Number(r.sellerId),
          buyerId: Number(batchForm.buyerId),
          mineralId: Number(r.mineralId),
          quantity: Number(r.quantity),
          transactionDate: r.transactionDate,
          ...(batchId != null ? { batchId: Number(batchId) } : {}),
          ...(!isLocalRecord ? { unitPrice: Number(r.unitPrice) } : {}),
        };
        await createMineralTransaction(txPayload);
      }

      setSuccessMessage(`Saved ${draftRows.length} contribution line(s) successfully.`);
      setBatchForm({
        buyerId: isTraderUser && traderMemberId != null ? String(traderMemberId) : '',
        batchDate: new Date().toISOString().slice(0, 10),
      });
      setDraftRows([rowTemplate(new Date().toISOString().slice(0, 10))]);
      setRowErrors([]);
      setFieldErrors({ buyerId: '', batchDate: '', rows: '' });
      await fetchPage();
      setActiveTab('history');
    } catch (e) {
      if (!handleSessionExpired(e)) {
        setError(normalizeError(e));
      }
    } finally {
      setSaving(false);
    }
  }

  const partyColumnLabel = recordSaleMode === SALE_TYPE_LOCAL ? 'Seller' : 'Company';

  return (
    <main className={`mtb-page${embedded ? ' mtb-page--embedded' : ''}`}>
      <div className="mtb-shell">

        <div className="mtb-tabs" role="tablist" aria-label="RMA contribution sections">
          {!effectiveReadOnly ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'record'}
              className={`mtb-tab${activeTab === 'record' ? ' mtb-tab--active' : ''}`}
              onClick={() => setActiveTab('record')}
            >
              <span className="mtb-tab-title">New record</span>
              {draftLineCount > 0 ? <span className="mtb-tab-badge">{draftLineCount}</span> : null}
            </button>
          ) : null}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`mtb-tab${activeTab === 'history' ? ' mtb-tab--active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <span className="mtb-tab-title">History</span>
            {scopedRows.length > 0 ? <span className="mtb-tab-badge">{scopedRows.length}</span> : null}
          </button>
        </div>

        {!effectiveReadOnly && activeTab === 'record' && isTraderUser && !loading && !traderMember ? (
          <div className="mtb-banner mtb-banner--error mtb-banner--inset">
            Your portal account is not linked to a mineral trader profile. Contact your administrator.
          </div>
        ) : null}

        {!effectiveReadOnly && activeTab === 'record' && (
          <>
        <div className="mtb-sale-mode" role="group" aria-label="Contribution type">
          <button
            type="button"
            className={`mtb-sale-mode-btn${recordSaleMode === SALE_TYPE_PRIMARY ? ' mtb-sale-mode-btn--active' : ''}`}
            onClick={() => onRecordSaleModeChange(SALE_TYPE_PRIMARY)}
          >
            <span className="mtb-sale-mode-title">Standard</span>
            <span className="mtb-sale-mode-desc">Company → trader · on invoice</span>
          </button>
          <button
            type="button"
            className={`mtb-sale-mode-btn${recordSaleMode === SALE_TYPE_LOCAL ? ' mtb-sale-mode-btn--active' : ''}`}
            onClick={() => onRecordSaleModeChange(SALE_TYPE_LOCAL)}
          >
            <span className="mtb-sale-mode-title">Local</span>
            <span className="mtb-sale-mode-desc">Trader → trader · not invoiced</span>
          </button>
        </div>

        {/* ── Section A: Who bought & when (header) ── */}
        <section className="mtb-create-card">
          <div className="mtb-create-header">
            <div className="mtb-create-icon">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
            <div className="mtb-create-heading">
              <h3 className="mtb-create-title">
                {recordSaleMode === SALE_TYPE_LOCAL ? 'Buyer & date' : 'Trader & date'}
              </h3>
              <p className="mtb-create-meta">Recorded by {currentUserLabel}</p>
            </div>
          </div>

          <div className="mtb-batch-fields mtb-batch-fields--compact">
            {/* Buyer */}
            <div className="mtb-field">
              <span className="mtb-field-label">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
                Mineral trader
              </span>
              <select
                className={`mtb-input mtb-input--select${isTraderUser && traderMemberId != null ? ' mtb-input--locked' : ''}${fieldErrors.buyerId ? ' mtb-inline-input--err' : ''}`}
                value={batchForm.buyerId}
                onChange={(e) => setBatchField('buyerId', e.target.value)}
                disabled={isTraderUser && traderMemberId != null}
                aria-readonly={isTraderUser && traderMemberId != null ? true : undefined}
              >
                <option value="">Choose trader…</option>
                {buyerOptions.map((m) => (
                  <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                ))}
              </select>
              {isTraderUser && traderCompanyName ? (
                <span className="mtb-field-hint">Locked to your company: {traderCompanyName}</span>
              ) : null}
              {fieldErrors.buyerId && <span className="mtb-field-error">{fieldErrors.buyerId}</span>}
            </div>

            {/* Main purchase date for this buyer */}
            <div className="mtb-field">
              <span className="mtb-field-label">
                <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                Date
              </span>
              <input
                type="date"
                max={todayIso()}
                className={`mtb-input${fieldErrors.batchDate ? ' mtb-inline-input--err' : ''}`}
                value={batchForm.batchDate}
                onChange={(e) => setBatchField('batchDate', e.target.value)}
              />
              {fieldErrors.batchDate && <span className="mtb-field-error">{fieldErrors.batchDate}</span>}
            </div>
          </div>
        </section>

        {/* ── Section B: Each sale from a seller ── */}
        <section className="mtb-tx-card">
          <div className="mtb-tx-header">
            <div className="mtb-tx-header-left">
              <p className="mtb-tx-title">What was sold</p>
              <p className="mtb-tx-subtitle">
                {draftRows.length} line{draftRows.length !== 1 ? 's' : ''}
                {isLocalRecord ? ' · weight only' : ''}
              </p>
            </div>
            <div className="mtb-tx-header-actions">
              <span className="mtb-total-pill">
                {formatRwf(batchTotal)}
              </span>
              <button type="button" className="mtb-add-row-btn" onClick={addRow}>
                <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Add row
              </button>
            </div>
          </div>

          {fieldErrors.rows && (
            <div className="mtb-banner mtb-banner--error">{fieldErrors.rows}</div>
          )}
          {error && (
            <div className="mtb-banner mtb-banner--error">{error}</div>
          )}
          {successMessage && (
            <div className="mtb-banner mtb-banner--success">
              <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {successMessage}
            </div>
          )}

          <div className="mtb-table-wrap mtb-entry-table-wrap">
            <table className="mtb-tx-table mtb-responsive-table">
              <thead>
                <tr>
                  <th className="mtb-entry-col-num">#</th>
                  <th className="mtb-entry-col-party">{partyColumnLabel}</th>
                  <th className="mtb-entry-col-mineral">Mineral</th>
                  <th className="mtb-entry-col-qty">Kg</th>
                  {!isLocalRecord ? <th className="mtb-entry-col-price">/kg</th> : null}
                  {!isLocalRecord ? <th className="mtb-entry-col-total">Total</th> : null}
                  <th className="mtb-entry-col-date">Date</th>
                  <th className="mtb-entry-col-remove" aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {draftRows.map((r, index) => (
                  <tr key={`draft-${index}`} className="mtb-entry-row">
                    <td data-label="Line" className="mtb-m-cell-num">
                      <span className="mtb-row-num">{index + 1}</span>
                    </td>

                    <td data-label={partyColumnLabel}>
                      <div className="mtb-cell-wrap">
                        <select
                          className={`mtb-inline-input mtb-inline-select${rowErrors[index]?.sellerId ? ' mtb-inline-input--err' : ''}`}
                          value={r.sellerId}
                          onChange={(e) => setDraftField(index, 'sellerId', e.target.value)}
                        >
                          <option value="">
                            {recordSaleMode === SALE_TYPE_LOCAL ? 'Choose trader…' : 'Choose company…'}
                          </option>
                          {draftSellerOptions.map((m) => (
                            <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                          ))}
                        </select>
                        {rowErrors[index]?.sellerId && (
                          <span className="mtb-cell-error">{rowErrors[index].sellerId}</span>
                        )}
                      </div>
                    </td>

                    <td data-label="Mineral">
                      <div className="mtb-cell-wrap">
                        <select
                          className={`mtb-inline-input mtb-inline-select${rowErrors[index]?.mineralId ? ' mtb-inline-input--err' : ''}`}
                          value={r.mineralId}
                          onChange={(e) => setDraftField(index, 'mineralId', e.target.value)}
                        >
                          <option value="">Choose mineral…</option>
                          {minerals.map((m) => (
                            <option key={m.id} value={String(m.id)}>{m.name}</option>
                          ))}
                        </select>
                        {rowErrors[index]?.mineralId && (
                          <span className="mtb-cell-error">{rowErrors[index].mineralId}</span>
                        )}
                      </div>
                    </td>

                    <td data-label="Kg">
                      <div className="mtb-cell-wrap">
                        <input
                          type="number"
                          min="0.0001"
                          step="0.0001"
                          placeholder="kg"
                          className={`mtb-inline-input${rowErrors[index]?.quantity ? ' mtb-inline-input--err' : ''}`}
                          value={r.quantity}
                          onChange={(e) => setDraftField(index, 'quantity', e.target.value)}
                        />
                        {rowErrors[index]?.quantity && (
                          <span className="mtb-cell-error">{rowErrors[index].quantity}</span>
                        )}
                      </div>
                    </td>

                    {!isLocalRecord ? (
                      <td data-label="/kg">
                        <div className="mtb-cell-wrap">
                          <input
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            placeholder="Rwf"
                            className={`mtb-inline-input${rowErrors[index]?.unitPrice ? ' mtb-inline-input--err' : ''}`}
                            value={r.unitPrice}
                            onChange={(e) => setDraftField(index, 'unitPrice', e.target.value)}
                          />
                          {r.mineralId ? (
                            <span className="mtb-cell-hint">Auto-filled — change if needed</span>
                          ) : null}
                          {rowErrors[index]?.unitPrice && (
                            <span className="mtb-cell-error">{rowErrors[index].unitPrice}</span>
                          )}
                        </div>
                      </td>
                    ) : null}

                    {!isLocalRecord ? (
                      <td data-label="Total">
                        <span className={`mtb-row-total${draftTotals[index] === 0 ? ' mtb-row-total--zero' : ''}`}>
                          {draftTotals[index] === 0 ? '—' : formatRwf(draftTotals[index])}
                        </span>
                      </td>
                    ) : null}

                    <td data-label="Date">
                      <div className="mtb-cell-wrap">
                        <input
                          type="date"
                          max={todayIso()}
                          className={`mtb-inline-input${rowErrors[index]?.transactionDate ? ' mtb-inline-input--err' : ''}`}
                          value={r.transactionDate}
                          onChange={(e) => setDraftField(index, 'transactionDate', e.target.value)}
                        />
                        {rowErrors[index]?.transactionDate && (
                          <span className="mtb-cell-error">{rowErrors[index].transactionDate}</span>
                        )}
                      </div>
                    </td>

                    <td className="mtb-m-cell-actions" data-label="">
                      <button
                        type="button"
                        className="mtb-remove-btn"
                        onClick={() => removeRow(index)}
                        disabled={draftRows.length === 1}
                        title="Remove this line"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none"
                          stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                          <path d="M10 11v6" /><path d="M14 11v6" />
                          <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Sticky save bar */}
          <div className="mtb-save-bar">
            <div className="mtb-save-bar-summary">
              <span className="mtb-save-bar-label">Total</span>
              <span className="mtb-save-bar-total">{formatRwf(batchTotal)}</span>
            </div>
            <button
              type="button"
              className="mtb-save-btn"
              onClick={saveBatchWithTransactions}
              disabled={saving}
            >
              {saving ? (
                <>
                  <span className="mtb-save-spinner" />
                  Saving…
                </>
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                    <polyline points="17 21 17 13 7 13 7 21" />
                    <polyline points="7 3 7 8 15 8" />
                  </svg>
                  Save
                </>
              )}
            </button>
          </div>
        </section>
          </>
        )}

        {activeTab === 'history' && (
        <section className="mtb-history-panel">
          {successMessage ? (
            <div className="mtb-banner mtb-banner--success mtb-banner--inset">{successMessage}</div>
          ) : null}
          {error ? (
            <div className="mtb-banner mtb-banner--error mtb-banner--inset">{error}</div>
          ) : null}
          <div className="mtb-history-header">
            <div className="mtb-history-heading">
              <span className="mtb-history-title">History</span>
              <span className="mtb-history-sub">
                {loading
                  ? 'Loading…'
                  : filtered.length === 0
                    ? hasActiveHistoryFilters || query.trim()
                      ? 'Nothing found.'
                      : 'No records yet.'
                    : `${filtered.length} of ${scopedRows.length} record${scopedRows.length !== 1 ? 's' : ''}`}
              </span>
            </div>
            <input
              type="search"
              className="mtb-search"
              placeholder="Search…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search transactions"
            />
          </div>

          <div className="mtb-filters">
            <div className="mtb-filters-row">
              <label className="mtb-filter-field">
                <span>From</span>
                <input
                  type="date"
                  className="mtb-filter-input"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                />
              </label>
              <label className="mtb-filter-field">
                <span>To</span>
                <input
                  type="date"
                  className="mtb-filter-input"
                  min={filterDateFrom || undefined}
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                />
              </label>
              {!isTraderUser ? (
                <label className="mtb-filter-field">
                  <span>Mineral Trader</span>
                  <select
                    className="mtb-filter-input mtb-filter-select"
                    value={filterBuyerId}
                    onChange={(e) => setFilterBuyerId(e.target.value)}
                  >
                    <option value="">All mineral traders</option>
                    {buyerOptions.map((m) => (
                      <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className="mtb-filter-field">
                <span>Type</span>
                <select
                  className="mtb-filter-input mtb-filter-select"
                  value={filterSaleType}
                  onChange={(e) => setFilterSaleType(e.target.value)}
                >
                  <option value="">All types</option>
                  <option value={SALE_TYPE_PRIMARY}>Standard</option>
                  <option value={SALE_TYPE_LOCAL}>Local</option>
                </select>
              </label>
            </div>
            {showAdvancedFilters ? (
              <div className="mtb-filters-row mtb-filters-row--advanced">
                <label className="mtb-filter-field">
                  <span>Mining Company</span>
                  <select
                    className="mtb-filter-input mtb-filter-select"
                    value={filterSellerId}
                    onChange={(e) => setFilterSellerId(e.target.value)}
                  >
                    <option value="">All mining companies</option>
                    {historySellerFilterOptions.map((m) => (
                      <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                    ))}
                  </select>
                </label>
                <label className="mtb-filter-field">
                  <span>Mineral</span>
                  <select
                    className="mtb-filter-input mtb-filter-select"
                    value={filterMineralId}
                    onChange={(e) => setFilterMineralId(e.target.value)}
                  >
                    <option value="">All minerals</option>
                    {minerals.map((m) => (
                      <option key={m.id} value={String(m.id)}>{m.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
            <div className="mtb-filters-actions">
              <button
                type="button"
                className="mtb-filter-advanced-btn"
                onClick={() => setShowAdvancedFilters((v) => !v)}
              >
                {showAdvancedFilters ? 'Hide advanced filters' : 'More filters'}
              </button>
              <button type="button" className="mtb-filter-clear" onClick={clearHistoryFilters}>
                Clear all
              </button>
            </div>
          </div>

          <div className="mtb-table-wrap mtb-history-table-wrap">
            {loading ? (
              <p className="mtb-loading">Loading RMA contributions…</p>
            ) : (
              <table className="mtb-history-table mtb-responsive-table">
                <thead>
                  <tr>
                    <th className="mtb-col-type">Type</th>
                    <th className="mtb-col-date">Date</th>
                    <th className="mtb-col-parties">Parties</th>
                    <th className="mtb-col-mineral">Mineral</th>
                    <th className="mtb-col-qty">Kg</th>
                    <th className="mtb-col-price">/kg</th>
                    <th className="mtb-col-money">Total</th>
                    {!effectiveReadOnly ? <th className="mtb-col-actions" aria-label="Actions" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={historyColSpan} className="mtb-empty">No RMA contributions found.</td>
                    </tr>
                  ) : (
                    groupedTransactionHistory.flatMap((month) => {
                      const blocks = [];
                      blocks.push(
                        <tr key={`grp-m-${month.monthKey}`} className="mtb-history-group mtb-history-group--month">
                          <td colSpan={historyColSpan}>
                            <div className="mtb-history-group-strip">
                              <strong className="mtb-history-group-title">
                                {formatMonthGroupCompact(month.monthKey)}
                              </strong>
                              <span className="mtb-history-group-meta">
                                <span className="mtb-history-count">{month.monthCount}</span>
                                {month.monthTotal > 0 ? (
                                  <span className="mtb-history-group-total">{formatRwf(month.monthTotal)}</span>
                                ) : null}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                      for (const day of month.days) {
                        blocks.push(
                          <tr key={`grp-d-${month.monthKey}-${day.dayKey}`} className="mtb-history-group mtb-history-group--day">
                            <td colSpan={historyColSpan}>
                              <div className="mtb-history-group-strip mtb-history-group-strip--day">
                                <span className="mtb-history-day-label">{formatDayGroupCompact(day.dayKey)}</span>
                                <span className="mtb-history-group-meta">
                                  <span className="mtb-history-count">{day.rowCount}</span>
                                  {day.dayTotal > 0 ? (
                                    <span className="mtb-history-group-total">{formatRwf(day.dayTotal)}</span>
                                  ) : null}
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                        for (const r of day.rows) {
                          const isEditing = !effectiveReadOnly && editingRowId === r.id && editForm;
                          blocks.push(
                            <tr
                              key={r.id}
                              className={`mtb-history-row${!isBillableSale(r) ? ' mtb-history-row--local' : ''}`}
                            >
                              <td data-label="Type">
                                {isEditing ? (
                                  <select
                                    className="mtb-inline-input mtb-inline-select"
                                    value={editForm.saleType}
                                    onChange={(e) => {
                                      const nextType = e.target.value;
                                      setEditForm((prev) => {
                                        if (!prev) return prev;
                                        const next = { ...prev, saleType: nextType };
                                        if (nextType === SALE_TYPE_LOCAL) {
                                          if (String(prev.sellerId) === String(prev.buyerId)) {
                                            next.sellerId = '';
                                          }
                                          next.unitPrice = '';
                                        }
                                        return next;
                                      });
                                      setEditError('');
                                    }}
                                  >
                                    <option value={SALE_TYPE_PRIMARY}>Standard</option>
                                    <option value={SALE_TYPE_LOCAL}>Local</option>
                                  </select>
                                ) : (
                                  <SaleTypeBadge saleType={r.saleType} />
                                )}
                              </td>
                              <td data-label="Date">{isEditing ? (
                                <input
                                  type="date"
                                  max={todayIso()}
                                  className="mtb-inline-input"
                                  value={editForm.transactionDate}
                                  onChange={(e) => setEditField('transactionDate', e.target.value)}
                                />
                              ) : (
                                <span className="mtb-td-date">{formatHistoryTableDate(r.transactionDate)}</span>
                              )}</td>
                              <td className="mtb-td-parties" data-label="Parties">
                                {isEditing ? (
                                  <div className="mtb-party-edit">
                                    <select
                                      className="mtb-inline-input mtb-inline-select"
                                      value={editForm.sellerId}
                                      onChange={(e) => setEditField('sellerId', e.target.value)}
                                    >
                                      <option value="">
                                        {editForm.saleType === SALE_TYPE_LOCAL ? 'Selling trader…' : 'Mining company…'}
                                      </option>
                                      {editSellerOptions.map((m) => (
                                        <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                                      ))}
                                    </select>
                                    <select
                                      className={`mtb-inline-input mtb-inline-select${isTraderUser && traderMemberId != null ? ' mtb-input--locked' : ''}`}
                                      value={editForm.buyerId}
                                      onChange={(e) => setEditField('buyerId', e.target.value)}
                                      disabled={isTraderUser && traderMemberId != null}
                                    >
                                      <option value="">Mineral trader…</option>
                                      {buyerOptions.map((m) => (
                                        <option key={m.id} value={String(m.id)}>{m.companyName}</option>
                                      ))}
                                    </select>
                                  </div>
                                ) : (
                                  <HistoryPartiesCell
                                    sellerName={r.sellerName}
                                    buyerName={r.buyerName}
                                    saleType={r.saleType}
                                  />
                                )}
                              </td>
                              <td className="mtb-td-mineral" data-label="Mineral">{isEditing ? (
                                <select
                                  className="mtb-inline-input mtb-inline-select"
                                  value={editForm.mineralId}
                                  onChange={(e) => setEditField('mineralId', e.target.value)}
                                >
                                  <option value="">Choose mineral…</option>
                                  {minerals.map((m) => (
                                    <option key={m.id} value={String(m.id)}>{m.name}</option>
                                  ))}
                                </select>
                              ) : (
                                <TruncateCell text={r.mineralName} />
                              )}</td>
                              <td className="mtb-td-qty" data-label="Kg">{isEditing ? (
                                <input
                                  type="number"
                                  min="0.0001"
                                  step="0.0001"
                                  className="mtb-inline-input"
                                  value={editForm.quantity}
                                  onChange={(e) => setEditField('quantity', e.target.value)}
                                />
                              ) : (
                                <span className="mtb-td-num">{formatQuantity(r.quantity)}</span>
                              )}</td>
                              <td className="mtb-td-price" data-label="/kg">
                                {isEditing && showsPricing(editForm.saleType) ? (
                                  <input
                                    type="number"
                                    min="0.0001"
                                    step="0.0001"
                                    className="mtb-inline-input"
                                    value={editForm.unitPrice}
                                    onChange={(e) => setEditField('unitPrice', e.target.value)}
                                  />
                                ) : (
                                  formatMoneyForSale(r, r.unitPrice)
                                )}
                              </td>
                              <td className="mtb-td-amount" data-label="Total">
                                {isEditing && showsPricing(editForm.saleType)
                                  ? formatRwf((Number(editForm.quantity) || 0) * (Number(editForm.unitPrice) || 0))
                                  : formatMoneyForSale(r, r.totalAmount)}
                              </td>
                              {!effectiveReadOnly ? (
                                <td className="mtb-td-actions mtb-m-cell-actions" data-label="">
                                  <div className="mtb-history-actions">
                                    {isEditing ? (
                                      <>
                                        <button type="button" className="mtb-edit-btn" onClick={saveEditedRow} disabled={editSaving} title="Save">
                                          {editSaving ? '…' : 'Save'}
                                        </button>
                                        <button type="button" className="mtb-cancel-btn" onClick={cancelEditRow} disabled={editSaving} title="Cancel">
                                          ✕
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button type="button" className="mtb-edit-btn mtb-edit-btn--icon" onClick={() => beginEditRow(r)} title="Edit">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                                        </button>
                                        <button type="button" className="mtb-delete-btn mtb-delete-btn--icon" onClick={() => onDelete(r)} title="Delete">
                                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none"
                                            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <polyline points="3 6 5 6 21 6" />
                                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                            <path d="M10 11v6" /><path d="M14 11v6" />
                                            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                                          </svg>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                  {isEditing && editError ? <div className="mtb-edit-error">{editError}</div> : null}
                                </td>
                              ) : null}
                            </tr>
                          );
                        }
                      }
                      return blocks;
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </section>
        )}

      </div>
    </main>
  );
}
