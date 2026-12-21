import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  clearTraderMonthlyContribution,
  getTraderMonthlyContributionSummary,
  listTraderMonthlyContributionFees,
  recordTraderMonthlyContribution,
} from '../services/traderMonthlyContributionFeeService';
import { formatRwf } from '../utils/currencyFormat';
import {
  Alert,
  Badge,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  IconButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  MoneyInput,
  SkeletonRows,
  Spinner,
  SummaryRow,
  btn,
  cx,
  inputBase,
  inputMd,
  textareaMd,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const FEE_LABEL = 'Traders Monthly Contribution Fee';
const DEFAULT_FEE = 100000;

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'UNPAID', label: 'Unpaid' },
  { id: 'PARTIALLY_PAID', label: 'Partial' },
  { id: 'PAID', label: 'Paid' },
];

const PAYMENT_METHODS = [
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'CASH', label: 'Cash' },
  { value: 'MOBILE_MONEY', label: 'Mobile money' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'OTHER', label: 'Other' },
];

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expired. Please sign in.';
    if (error.status === 403) return 'Access denied. Only Finance can manage contribution fees.';
    return typeof error.body === 'string' && error.body ? error.body : error.message || 'Request failed';
  }
  return 'Something went wrong. Try again.';
}

/** Today as yyyy-mm-dd in the user's local time zone (toISOString would use UTC). */
function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** "2026-12" + delta months → "2027-01". */
function shiftMonth(monthStr, delta) {
  const [y, m] = String(monthStr).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthDisplay(monthStr) {
  if (!monthStr) return '';
  const [year, month] = String(monthStr).split('-');
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${monthNames[parseInt(month, 10) - 1] || month} ${year}`;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

function rwf(value) {
  return formatRwf(value, { maximumFractionDigits: 0 });
}

function statusMeta(status) {
  switch (String(status || '').toUpperCase()) {
    case 'PAID':
      return { label: 'Paid', tone: 'success', icon: 'tick' };
    case 'PARTIALLY_PAID':
      return { label: 'Partial', tone: 'warning', icon: 'clock' };
    default:
      return { label: 'Unpaid', tone: 'danger', icon: 'alert' };
  }
}

function methodLabel(method) {
  return String(method || '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function initials(name) {
  return (
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?'
  );
}

const emptyPaymentForm = {
  amount: String(DEFAULT_FEE),
  paymentDate: '',
  paymentMethod: 'BANK_TRANSFER',
  referenceNumber: '',
  notes: '',
};

/* ---------- small pieces ---------- */

function FeeStatus({ status }) {
  const meta = statusMeta(status);
  return <Badge tone={meta.tone} icon={meta.icon}>{meta.label}</Badge>;
}

function StatTile({ label, value, hint, tone = 'default', icon }) {
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-primary-soft text-primary' },
    success: { value: 'text-success', icon: 'bg-success-bg text-success' },
    warning: { value: 'text-warning', icon: 'bg-warning-bg text-warning' },
    danger: { value: 'text-danger', icon: 'bg-danger-bg text-danger' },
  }[tone];
  return (
    <div className="flex items-center gap-3 rounded-rma border border-border bg-surface p-4 shadow-rma">
      <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones.icon)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        <p className={cx('m-0 mt-0.5 truncate text-lg font-bold tabular-nums', tones.value)}>{value}</p>
        {hint ? <p className="m-0 truncate text-xs text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}

function LastPayment({ row }) {
  if (!row.paymentDate) return <span className="text-sm italic text-ink-faint">Not recorded</span>;
  const meta = [methodLabel(row.paymentMethod), row.referenceNumber].filter(Boolean).join(' · ');
  return (
    <div className="min-w-0">
      <p className="m-0 text-sm text-ink-heading">{formatDate(row.paymentDate)}</p>
      {meta ? <p className="m-0 truncate text-xs text-ink-muted">{meta}</p> : null}
    </div>
  );
}

/* ---------- page ---------- */

export default function TraderMonthlyContributionFeesPage({ embedded = false }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [info, setInfo] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [clearTarget, setClearTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, sum] = await Promise.all([
        listTraderMonthlyContributionFees(selectedMonth),
        getTraderMonthlyContributionSummary(selectedMonth),
      ]);
      setRows(Array.isArray(list) ? list : []);
      setSummary(sum || null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
      setRows([]);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [navigate, selectedMonth]);

  useEffect(() => {
    load();
  }, [load]);

  const statusCounts = useMemo(() => {
    const counts = { ALL: rows.length, UNPAID: 0, PARTIALLY_PAID: 0, PAID: 0 };
    rows.forEach((r) => {
      const key = String(r.status || '').toUpperCase();
      if (counts[key] != null) counts[key] += 1;
    });
    return counts;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      const statusOk = statusFilter === 'ALL' || String(row.status || '').toUpperCase() === statusFilter;
      const queryOk = !q || [
        row.traderName,
        row.traderTin,
        row.traderLicenseNumber,
        row.district,
        row.referenceNumber,
      ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
      return statusOk && queryOk;
    });
  }, [rows, statusFilter, query]);

  const collected = useMemo(() => rows.reduce((s, r) => s + (Number(r.amountPaid) || 0), 0), [rows]);

  function openRecord(row) {
    const balance = Number(row.balanceDue != null ? row.balanceDue : DEFAULT_FEE) || DEFAULT_FEE;
    setPaymentTarget(row);
    setPaymentForm({
      ...emptyPaymentForm,
      amount: String(balance),
      paymentDate: todayIso(),
    });
    setPaymentError('');
    setInfo('');
    setError('');
  }

  function closePayment() {
    if (!saving) setPaymentTarget(null);
  }

  async function submitPayment(e) {
    e.preventDefault();
    if (!paymentTarget?.traderId) return;
    setSaving(true);
    setPaymentError('');
    setError('');
    setInfo('');
    try {
      await recordTraderMonthlyContribution(paymentTarget.traderId, selectedMonth, {
        amount: Number(paymentForm.amount),
        paymentDate: paymentForm.paymentDate || undefined,
        paymentMethod: paymentForm.paymentMethod || undefined,
        referenceNumber: paymentForm.referenceNumber || undefined,
        notes: paymentForm.notes || undefined,
      });
      setPaymentTarget(null);
      setInfo(`Recorded contribution for ${paymentTarget.traderName}.`);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setPaymentError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function confirmClear() {
    if (!clearTarget?.id) return;
    const target = clearTarget;
    setSaving(true);
    setError('');
    try {
      await clearTraderMonthlyContribution(target.id);
      setClearTarget(null);
      setInfo(`Cleared contribution record for ${target.traderName}.`);
      await load();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setClearTarget(null);
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  const feeAmount = Number(summary?.feeAmount) || DEFAULT_FEE;
  const traderCount = Number(summary?.traderCount || 0);
  const paidCount = Number(summary?.paidCount || 0);
  const unpaidCount = Number(summary?.unpaidCount || 0);
  const outstanding = Number(summary?.totalOutstanding) || 0;
  const paidPct = traderCount > 0 ? Math.round((paidCount / traderCount) * 100) : 0;
  const isCurrentMonth = selectedMonth === currentMonth();
  const hasFilters = query.trim() !== '' || statusFilter !== 'ALL';
  const thClass = 'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted';

  return (
    <main
      className={cx(
        'tw w-full font-sans text-ink',
        // Embedded: fill the dashboard column under the top bar and scroll on its own.
        embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
      )}
    >
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">{FEE_LABEL}</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">
              Every active mineral trader contributes <strong className="text-ink-heading">{rwf(feeAmount)}</strong> each month.
              Finance records payments for {formatMonthDisplay(selectedMonth)}.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1 self-start rounded-[10px] border border-border bg-surface p-1 shadow-rma sm:self-auto">
            <IconButton icon="back" label="Previous month" onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))} />
            <label className="relative">
              <span className="sr-only">Month</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
                className="h-8 cursor-pointer rounded-lg border-0 bg-transparent px-2 text-sm font-semibold text-ink-heading focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
              />
            </label>
            <IconButton icon="chevron" label="Next month" onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))} />
            {!isCurrentMonth ? (
              <button type="button" className={btn('soft', 'sm', 'ml-1')} onClick={() => setSelectedMonth(currentMonth())}>
                Today
              </button>
            ) : null}
          </div>
        </header>

        {error ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}
        {info ? <Alert tone="success" onDismiss={() => setInfo('')}>{info}</Alert> : null}

        {/* Summary */}
        <section className="rounded-rma-lg border border-border bg-surface p-5 shadow-rma">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="m-0 text-base font-bold text-ink-heading">{formatMonthDisplay(selectedMonth)}</h3>
              <p className="m-0 text-sm text-ink-muted">
                {loading ? 'Loading…' : `${paidCount} of ${traderCount} trader${traderCount === 1 ? '' : 's'} paid · ${rwf(collected)} collected`}
              </p>
            </div>
            {!loading && traderCount > 0 ? (
              <span className="text-sm font-semibold text-ink-muted">
                <span className="tabular-nums text-success">{paidPct}%</span> paid
              </span>
            ) : null}
          </div>
          <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-danger-bg" aria-hidden="true">
            <div className="h-full rounded-full bg-success transition-all" style={{ width: `${loading ? 0 : paidPct}%` }} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile icon="users" label="Traders" value={loading ? '…' : traderCount.toLocaleString()} hint="Active mineral traders" />
            <StatTile icon="check" tone="success" label="Paid" value={loading ? '…' : paidCount.toLocaleString()} hint="Fully paid this month" />
            <StatTile icon="clock" tone="warning" label="Unpaid" value={loading ? '…' : unpaidCount.toLocaleString()} hint="Still to pay" />
            <StatTile icon="wallet" tone="danger" label="Outstanding" value={loading ? '…' : rwf(outstanding)} hint="Balance across all traders" />
          </div>
        </section>

        {/* Table */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
              {STATUS_FILTERS.map((f) => {
                const active = statusFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    aria-pressed={active}
                    className={cx(
                      'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                      active ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                    )}
                  >
                    {f.label}
                    <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
                      {loading ? '·' : statusCounts[f.id]}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative w-full md:max-w-xs">
              <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                <Icon name="search" />
              </span>
              <input
                type="search"
                placeholder="Search trader, TIN, license, district…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search traders"
                className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
              />
            </div>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              icon={hasFilters ? 'search' : 'users'}
              title={hasFilters ? 'No traders match your filters' : 'No mineral traders found'}
              text={hasFilters ? 'Try a different search or status.' : `There are no active traders for ${formatMonthDisplay(selectedMonth)}.`}
              action={
                hasFilters ? (
                  <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
                    Clear filters
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-canvas">
                      <th className={cx(thClass, 'pl-5 text-left')}>Trader</th>
                      <th className={cx(thClass, 'text-left')}>TIN / License</th>
                      <th className={cx(thClass, 'text-right')}>Fee</th>
                      <th className={cx(thClass, 'text-right')}>Paid</th>
                      <th className={cx(thClass, 'text-right')}>Balance</th>
                      <th className={cx(thClass, 'text-left')}>Status</th>
                      <th className={cx(thClass, 'text-left')}>Last payment</th>
                      <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((row) => {
                      const unpaid = String(row.status || '').toUpperCase() !== 'PAID';
                      const balance = Number(row.balanceDue) || 0;
                      return (
                        <tr key={row.traderId} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                          <td className="py-3.5 pl-5 pr-4">
                            <div className="flex items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
                                {initials(row.traderName)}
                              </span>
                              <div className="min-w-0">
                                <p className="m-0 truncate font-semibold text-ink-heading">{row.traderName || '—'}</p>
                                <p className="m-0 truncate text-xs text-ink-muted">{row.district || 'No district'}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="m-0 font-mono text-xs text-ink-heading">{row.traderTin || '—'}</p>
                            <p className="m-0 font-mono text-xs text-ink-muted">{row.traderLicenseNumber || '—'}</p>
                          </td>
                          <td className="px-4 py-3.5 text-right tabular-nums text-ink-muted">{rwf(Number(row.amountDue) || feeAmount)}</td>
                          <td className="px-4 py-3.5 text-right tabular-nums">{rwf(Number(row.amountPaid) || 0)}</td>
                          <td className={cx('px-4 py-3.5 text-right font-bold tabular-nums', balance > 0 ? 'text-ink-heading' : 'text-success')}>
                            {rwf(balance)}
                          </td>
                          <td className="px-4 py-3.5"><FeeStatus status={row.status} /></td>
                          <td className="max-w-[180px] px-4 py-3.5"><LastPayment row={row} /></td>
                          <td className="py-3.5 pl-4 pr-5 text-right">
                            {unpaid ? (
                              <button type="button" className={btn('primary', 'sm')} onClick={() => openRecord(row)}>
                                <Icon name="plus" /> Record
                              </button>
                            ) : (
                              <button type="button" className={btn('dangerGhost', 'sm')} onClick={() => setClearTarget(row)} disabled={!row.id}>
                                <Icon name="close" /> Clear
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / tablet cards */}
              <ul className="m-0 list-none divide-y divide-border p-0 lg:hidden">
                {filteredRows.map((row) => {
                  const unpaid = String(row.status || '').toUpperCase() !== 'PAID';
                  const balance = Number(row.balanceDue) || 0;
                  return (
                    <li key={row.traderId} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="m-0 font-semibold text-ink-heading">{row.traderName || '—'}</p>
                          <p className="m-0 text-xs text-ink-muted">
                            {row.district || 'No district'}
                            {row.traderTin ? <> · TIN <span className="font-mono">{row.traderTin}</span></> : null}
                          </p>
                        </div>
                        <FeeStatus status={row.status} />
                      </div>
                      <dl className="m-0 mt-3 grid grid-cols-3 gap-2 rounded-rma bg-canvas px-3 py-2.5 text-xs">
                        <div>
                          <dt className="text-ink-muted">Fee</dt>
                          <dd className="m-0 font-semibold tabular-nums text-ink-heading">{rwf(Number(row.amountDue) || feeAmount)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">Paid</dt>
                          <dd className="m-0 font-semibold tabular-nums text-ink-heading">{rwf(Number(row.amountPaid) || 0)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">Balance</dt>
                          <dd className={cx('m-0 font-bold tabular-nums', balance > 0 ? 'text-ink-heading' : 'text-success')}>{rwf(balance)}</dd>
                        </div>
                      </dl>
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <LastPayment row={row} />
                        {unpaid ? (
                          <button type="button" className={btn('primary', 'sm', 'shrink-0')} onClick={() => openRecord(row)}>
                            <Icon name="plus" /> Record
                          </button>
                        ) : (
                          <button type="button" className={btn('dangerGhost', 'sm', 'shrink-0')} onClick={() => setClearTarget(row)} disabled={!row.id}>
                            <Icon name="close" /> Clear
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>

      {/* ======================= Record contribution ======================= */}
      <Modal open={Boolean(paymentTarget)} onClose={closePayment} labelledBy="tmcf-record-title">
        {paymentTarget ? (() => {
          const due = Number(paymentTarget.amountDue) || feeAmount;
          const paid = Number(paymentTarget.amountPaid) || 0;
          const balance = Number(paymentTarget.balanceDue != null ? paymentTarget.balanceDue : due - paid) || 0;
          const entered = Number(paymentForm.amount) || 0;
          const after = balance - entered;
          return (
            <form onSubmit={submitPayment} className="flex min-h-0 flex-1 flex-col">
              <ModalHeader
                id="tmcf-record-title"
                icon="wallet"
                title="Record contribution"
                subtitle={`${paymentTarget.traderName} · ${formatMonthDisplay(selectedMonth)}`}
                onClose={closePayment}
              />
              <ModalBody>
                {paymentError ? <Alert>{paymentError}</Alert> : null}
                <div className="rounded-rma border border-border bg-canvas px-4 py-2">
                  <SummaryRow label="Monthly fee" value={rwf(due)} />
                  {paid > 0 ? <SummaryRow label="Already paid" value={rwf(paid)} /> : null}
                  <SummaryRow label="Balance" value={rwf(balance)} strong />
                </div>
                <Field label="Amount received" required>
                  <MoneyInput
                    size="lg"
                    min="1"
                    step="1"
                    required
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm((p) => ({ ...p, amount: e.target.value }))}
                    autoFocus
                  />
                </Field>
                <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {balance > 0 ? (
                    <button
                      type="button"
                      onClick={() => setPaymentForm((p) => ({ ...p, amount: String(balance) }))}
                      className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-primary hover:underline"
                    >
                      Pay full balance ({rwf(balance)})
                    </button>
                  ) : <span />}
                  {entered > 0 ? (
                    <span className={cx('font-semibold', after < 0 ? 'text-warning' : 'text-ink-muted')}>
                      {after <= 0 ? (after < 0 ? `Overpayment of ${rwf(-after)}` : 'Marks the trader as paid') : `Remaining after: ${rwf(after)}`}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Payment date" required>
                    <input
                      type="date"
                      required
                      value={paymentForm.paymentDate}
                      onChange={(e) => setPaymentForm((p) => ({ ...p, paymentDate: e.target.value }))}
                      className={inputMd}
                    />
                  </Field>
                  <Field label="Payment method">
                    <select
                      value={paymentForm.paymentMethod}
                      onChange={(e) => setPaymentForm((p) => ({ ...p, paymentMethod: e.target.value }))}
                      className={cx(inputMd, 'cursor-pointer')}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Reference">
                  <input
                    value={paymentForm.referenceNumber}
                    onChange={(e) => setPaymentForm((p) => ({ ...p, referenceNumber: e.target.value }))}
                    maxLength={100}
                    placeholder="Optional receipt / bank ref"
                    className={inputMd}
                  />
                </Field>
                <Field label="Notes">
                  <textarea
                    rows={3}
                    value={paymentForm.notes}
                    onChange={(e) => setPaymentForm((p) => ({ ...p, notes: e.target.value }))}
                    maxLength={500}
                    placeholder="Optional notes"
                    className={textareaMd}
                  />
                </Field>
              </ModalBody>
              <ModalFooter>
                <button type="button" className={btn('secondary')} onClick={closePayment} disabled={saving}>Cancel</button>
                <button type="submit" className={btn('primary')} disabled={saving}>
                  {saving ? <Spinner /> : <Icon name="tick" />}
                  {saving ? 'Saving…' : 'Save payment'}
                </button>
              </ModalFooter>
            </form>
          );
        })() : null}
      </Modal>

      {/* ======================= Clear payment record ======================= */}
      <ConfirmDialog
        open={Boolean(clearTarget)}
        busy={saving}
        title="Clear payment record?"
        message={
          clearTarget ? (
            <>
              The recorded contribution for <span className="font-semibold text-ink-heading">{clearTarget.traderName}</span>{' '}
              ({formatMonthDisplay(selectedMonth)}) will be removed and the trader marked as unpaid again.
            </>
          ) : ''
        }
        confirmLabel="Clear record"
        onCancel={() => setClearTarget(null)}
        onConfirm={confirmClear}
      />
    </main>
  );
}
