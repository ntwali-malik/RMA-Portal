import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  cancelInvoice,
  confirmTraderPayment,
  generateInvoiceData,
  getMonthlyInvoiceSummary,
  getReceivablesSummary,
  issueInvoice,
  listPendingTraderPayments,
  recordInvoicePayment,
  rejectTraderPayment,
} from '../services/invoiceService';
import InvoiceGenerator, { buildInvoicePdfFilename, useInvoicePrint } from '../components/InvoiceGenerator';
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

/* Styled with Tailwind — shared pieces live in components/ui/tw.js.
   The printable invoice (InvoiceGenerator) keeps its own CSS and is kept outside the `tw` scope. */

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ISSUED', label: 'Invoiced' },
  { id: 'PARTIALLY_PAID', label: 'Partial' },
  { id: 'OVERDUE', label: 'Overdue' },
  { id: 'PAID', label: 'Paid' },
];

const PAYMENT_METHODS = [
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
  { value: 'CASH', label: 'Cash' },
  { value: 'MOBILE_MONEY', label: 'Mobile money' },
  { value: 'CHEQUE', label: 'Cheque' },
];

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expired. Please sign in.';
    if (error.status === 403) return 'Access denied. Contact your admin.';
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

function formatMonthDisplay(monthStr) {
  if (!monthStr) return '';
  const [year, month] = monthStr.split('-');
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthName = monthNames[parseInt(month, 10) - 1] || month;
  return `${monthName} ${year}`;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

function statusMeta(status) {
  switch (String(status || '').toUpperCase()) {
    case 'ISSUED':
      return { label: 'Invoiced', tone: 'primary', icon: 'receipt' };
    case 'PARTIALLY_PAID':
      return { label: 'Partially paid', tone: 'warning', icon: 'clock' };
    case 'PAID':
      return { label: 'Paid', tone: 'success', icon: 'tick' };
    case 'OVERDUE':
      return { label: 'Overdue', tone: 'danger', icon: 'alert' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral', icon: 'close' };
    default:
      return { label: 'Not invoiced', tone: 'neutral', icon: null };
  }
}

function rowAmounts(row) {
  const amountDue = row.amountDue ?? row.totalAmount;
  const amountPaid = row.amountPaid ?? 0;
  const balance = row.balanceDue ?? Math.max(0, amountDue - amountPaid);
  return { amountDue, amountPaid, balance };
}

function canRecordPaymentFor(row) {
  return Boolean(row.invoiceId) && row.status !== 'PAID' && row.status !== 'CANCELLED' && rowAmounts(row).balance > 0;
}

function canCancelFor(row) {
  return Boolean(row.invoiceId) && row.status !== 'PAID' && (row.amountPaid ?? 0) <= 0;
}

function matchesFilter(row, filter) {
  if (filter === 'ALL') return true;
  if (filter === 'ISSUED') return !row.status || row.status === 'ISSUED';
  return row.status === filter;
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
  amount: '',
  paymentDate: '',
  paymentMethod: 'BANK_TRANSFER',
  referenceNumber: '',
  notes: '',
};

/* ---------- small pieces ---------- */

function InvoiceStatus({ status }) {
  const meta = statusMeta(status);
  return <Badge tone={meta.tone} icon={meta.icon}>{meta.label}</Badge>;
}

function PaidProgress({ paid, due }) {
  const pct = due > 0 ? Math.min(100, Math.round((paid / due) * 100)) : 0;
  return (
    <div className="mt-1 h-1 w-full max-w-[96px] overflow-hidden rounded-full bg-canvas" aria-hidden="true">
      <div className={cx('h-full rounded-full', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
    </div>
  );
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

/* ---------- page ---------- */

export default function InvoicePage({ embedded = false }) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [tradersSummary, setTradersSummary] = useState([]);
  const [receivables, setReceivables] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [previewingTraderId, setPreviewingTraderId] = useState(null);
  const [issuingId, setIssuingId] = useState(null);
  const [viewMode, setViewMode] = useState('summary');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const invoiceRef = useRef(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [paymentError, setPaymentError] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [reviewingPaymentId, setReviewingPaymentId] = useState(null);
  const [rejectPaymentTarget, setRejectPaymentTarget] = useState(null);
  const [rejectPaymentReason, setRejectPaymentReason] = useState('');

  const { downloadInvoicePdf, printInvoicePdf } = useInvoicePrint();

  const fetchPageData = useCallback(async () => {
    if (!selectedMonth) return;
    setLoading(true);
    setError('');
    try {
      const [summary, recv, pending] = await Promise.all([
        getMonthlyInvoiceSummary(selectedMonth),
        getReceivablesSummary(selectedMonth),
        listPendingTraderPayments().catch(() => []),
      ]);
      setTradersSummary(summary || []);
      setReceivables(recv);
      setPendingPayments(pending || []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
      setTradersSummary([]);
      setReceivables(null);
      setPendingPayments([]);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, navigate]);

  async function handleConfirmPayment(paymentId) {
    setReviewingPaymentId(paymentId);
    setError('');
    setInfo('');
    try {
      await confirmTraderPayment(paymentId);
      setInfo('Trader payment confirmed and applied to the invoice.');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setReviewingPaymentId(null);
    }
  }

  async function submitRejectPayment(e) {
    e.preventDefault();
    const target = rejectPaymentTarget;
    if (!target) return;
    const reason = rejectPaymentReason.trim();
    setReviewingPaymentId(target.paymentId);
    setError('');
    setInfo('');
    try {
      await rejectTraderPayment(target.paymentId, { rejectionReason: reason || undefined });
      setRejectPaymentTarget(null);
      setRejectPaymentReason('');
      setInfo('Trader payment declaration rejected.');
      await fetchPageData();
    } catch (err) {
      setRejectPaymentTarget(null);
      setError(normalizeError(err));
    } finally {
      setReviewingPaymentId(null);
    }
  }

  useEffect(() => {
    fetchPageData();
  }, [fetchPageData]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = 0; i < 12; i += 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      options.push({ value: monthStr, label: formatMonthDisplay(monthStr) });
    }
    return options;
  }, []);

  const monthIndex = monthOptions.findIndex((o) => o.value === selectedMonth);

  const tradersWithTransactions = useMemo(
    () => tradersSummary.filter((summary) => summary.hasTransactions),
    [tradersSummary]
  );

  const filterCounts = useMemo(() => {
    const counts = {};
    STATUS_FILTERS.forEach((f) => {
      counts[f.id] = tradersWithTransactions.filter((row) => matchesFilter(row, f.id)).length;
    });
    return counts;
  }, [tradersWithTransactions]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tradersWithTransactions.filter((row) => {
      if (!matchesFilter(row, statusFilter)) return false;
      if (!q) return true;
      return [row.trader?.companyName, row.trader?.representativeName, row.invoiceReference]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [tradersWithTransactions, statusFilter, query]);

  const totalMonthlyRevenue = useMemo(
    () => tradersWithTransactions.reduce((sum, summary) => sum + summary.totalAmount, 0),
    [tradersWithTransactions]
  );

  const notInvoicedCount = useMemo(
    () => tradersWithTransactions.filter((row) => !row.invoiceId).length,
    [tradersWithTransactions]
  );

  const collected = Number(receivables?.totalCollected) || 0;
  const outstanding = Number(receivables?.totalOutstanding) || 0;
  const collectionPct = collected + outstanding > 0 ? Math.round((collected / (collected + outstanding)) * 100) : 0;

  async function handleIssue(traderId) {
    setIssuingId(traderId);
    setError('');
    setInfo('');
    try {
      await issueInvoice(traderId, selectedMonth);
      setInfo('Invoiced and added to finance tracking.');
      await fetchPageData();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    } finally {
      setIssuingId(null);
    }
  }

  async function generateInvoicePreview(traderId) {
    setGeneratingInvoice(true);
    setPreviewingTraderId(traderId);
    setError('');
    try {
      const invoiceData = await generateInvoiceData(traderId, selectedMonth);
      setPreviewInvoice(invoiceData);
      setViewMode('preview');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(normalizeError(e));
    } finally {
      setGeneratingInvoice(false);
      setPreviewingTraderId(null);
    }
  }

  function openPaymentModal(row) {
    const balance = row.balanceDue != null ? row.balanceDue : row.amountDue ?? row.totalAmount;
    setPaymentTarget(row);
    setPaymentError('');
    setPaymentForm({
      ...emptyPaymentForm,
      paymentDate: todayIso(),
      amount: balance > 0 ? String(balance) : '',
    });
  }

  function closePaymentModal() {
    if (!savingPayment) setPaymentTarget(null);
  }

  async function submitPayment(e) {
    e.preventDefault();
    if (!paymentTarget?.invoiceId) return;
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentError('Enter a valid payment amount.');
      return;
    }
    setSavingPayment(true);
    setPaymentError('');
    setError('');
    setInfo('');
    try {
      await recordInvoicePayment(paymentTarget.invoiceId, {
        amount,
        paymentDate: paymentForm.paymentDate || undefined,
        paymentMethod: paymentForm.paymentMethod || undefined,
        referenceNumber: paymentForm.referenceNumber || undefined,
        notes: paymentForm.notes || undefined,
      });
      setPaymentTarget(null);
      setPaymentForm(emptyPaymentForm);
      setInfo('Payment recorded successfully.');
      await fetchPageData();
    } catch (err) {
      setPaymentError(normalizeError(err));
    } finally {
      setSavingPayment(false);
    }
  }

  async function confirmCancel() {
    const row = cancelTarget;
    if (!row?.invoiceId) return;
    setCancelling(true);
    setError('');
    setInfo('');
    try {
      await cancelInvoice(row.invoiceId);
      setInfo('Invoice cancelled.');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setCancelling(false);
      setCancelTarget(null);
    }
  }

  async function handleDownloadPdf() {
    if (!previewInvoice) return;
    setExportingPdf(true);
    setError('');
    try {
      const filename = buildInvoicePdfFilename(previewInvoice);
      await downloadInvoicePdf(previewInvoice, filename);
    } catch (err) {
      setError(err?.message || 'Could not generate PDF. Try again.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handlePrintInvoice() {
    if (!previewInvoice) return;
    setPrintingPdf(true);
    setError('');
    try {
      await printInvoicePdf(previewInvoice);
    } catch (err) {
      setError(err?.message || 'Could not open print preview. Try downloading the PDF instead.');
    } finally {
      setPrintingPdf(false);
    }
  }

  const rootClass = cx(
    'w-full font-sans text-ink',
    // Embedded: fill the dashboard column under the top bar and scroll on its own.
    embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
  );

  /* ======================= Invoice preview ======================= */
  if (viewMode === 'preview' && previewInvoice) {
    return (
      // No `tw` on the root: the printable invoice must keep its own CSS untouched.
      <main className={rootClass}>
        <div className="mx-auto flex max-w-[1100px] flex-col gap-4">
          <header className="tw flex flex-col gap-3 rounded-rma-lg border border-border bg-surface p-4 shadow-rma-md md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <button type="button" className={btn('secondary', 'md', 'shrink-0')} onClick={() => setViewMode('summary')}>
                <Icon name="back" /> Back
              </button>
              <div className="min-w-0">
                <h2 className="m-0 truncate text-base font-bold text-ink-heading">{previewInvoice.traderName || 'Invoice preview'}</h2>
                <p className="m-0 truncate text-sm text-ink-muted">
                  <span className="font-mono">{previewInvoice.invoiceReference || '—'}</span>
                  {previewInvoice.month ? ` · ${formatMonthDisplay(previewInvoice.month)}` : ''}
                </p>
              </div>
              {previewInvoice.status ? <InvoiceStatus status={previewInvoice.status} /> : null}
            </div>
            <div className="flex gap-2">
              <button type="button" className={btn('secondary', 'md', 'flex-1 md:flex-none')} onClick={handlePrintInvoice} disabled={printingPdf || exportingPdf}>
                {printingPdf ? <Spinner className="h-4 w-4 border-ink-faint/40 border-t-primary" /> : <Icon name="file" />}
                {printingPdf ? 'Preparing…' : 'Print'}
              </button>
              <button type="button" className={btn('primary', 'md', 'flex-1 md:flex-none')} onClick={handleDownloadPdf} disabled={exportingPdf || printingPdf}>
                {exportingPdf ? <Spinner /> : <Icon name="download" />}
                {exportingPdf ? 'Generating PDF…' : 'Download PDF'}
              </button>
            </div>
          </header>

          {error ? <div className="tw"><Alert onDismiss={() => setError('')}>{error}</Alert></div> : null}

          <div className="overflow-x-auto rounded-rma-lg border border-[#dbe3ec] bg-gradient-to-b from-[#eef2f6] to-[#e8edf2] p-3 sm:p-5">
            <div className="mx-auto w-full max-w-[210mm] shadow-xl">
              <InvoiceGenerator ref={invoiceRef} {...previewInvoice} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  /* ======================= Summary ======================= */
  const thClass = 'px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted';

  return (
    <main className={cx('tw', rootClass)}>
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Monthly invoices</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">Invoice mineral traders and track payment status.</p>
          </div>
          <div className="flex items-center gap-1 self-start rounded-[10px] border border-border bg-surface p-1 shadow-rma sm:self-auto">
            <IconButton
              icon="back"
              label="Previous month"
              onClick={() => monthIndex < monthOptions.length - 1 && setSelectedMonth(monthOptions[monthIndex + 1].value)}
              disabled={monthIndex >= monthOptions.length - 1}
            />
            <label className="relative">
              <span className="sr-only">Billing month</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-8 cursor-pointer appearance-none rounded-lg border-0 bg-transparent px-2 text-center text-sm font-semibold text-ink-heading focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
              >
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <IconButton
              icon="chevron"
              label="Next month"
              onClick={() => monthIndex > 0 && setSelectedMonth(monthOptions[monthIndex - 1].value)}
              disabled={monthIndex <= 0}
            />
          </div>
        </header>

        {error ? <Alert onDismiss={() => setError('')}>{error}</Alert> : null}
        {info ? <Alert tone="success" onDismiss={() => setInfo('')}>{info}</Alert> : null}

        {/* Pending trader payments */}
        {pendingPayments.length > 0 ? (
          <section className="overflow-hidden rounded-rma-lg border border-warning-border bg-surface shadow-rma">
            <div className="flex items-start gap-3 border-b border-warning-border bg-warning-bg px-5 py-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-warning shadow-sm">
                <Icon name="clock" className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="m-0 text-base font-bold text-ink-heading">
                  {pendingPayments.length} trader payment{pendingPayments.length === 1 ? '' : 's'} awaiting verification
                </h3>
                <p className="m-0 mt-0.5 text-sm text-ink-muted">
                  Confirm after checking the bank account. Only confirmed payments update invoice balances.
                </p>
              </div>
            </div>
            <ul className="m-0 list-none divide-y divide-border p-0">
              {pendingPayments.map((row) => {
                const busy = reviewingPaymentId === row.paymentId;
                return (
                  <li key={row.paymentId} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 font-semibold text-ink-heading">{row.traderName || '—'}</p>
                      <p className="m-0 text-xs text-ink-muted">
                        <span className="font-mono">{row.invoiceReference || '—'}</span> · {formatMonthDisplay(row.billingMonth)}
                        {' · '}paid {formatDate(row.paymentDate)}
                        {row.referenceNumber ? <> · ref <span className="font-mono">{row.referenceNumber}</span></> : null}
                        {row.submittedByName ? ` · by ${row.submittedByName}` : ''}
                      </p>
                    </div>
                    <span className="text-lg font-bold tabular-nums text-ink-heading">{formatRwf(row.amount)}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={btn('dangerGhost', 'sm', 'flex-1 lg:flex-none')}
                        onClick={() => { setRejectPaymentReason(''); setRejectPaymentTarget(row); }}
                        disabled={busy}
                      >
                        <Icon name="close" /> Reject
                      </button>
                      <button type="button" className={btn('primary', 'sm', 'flex-1 lg:flex-none')} onClick={() => handleConfirmPayment(row.paymentId)} disabled={busy}>
                        {busy ? <Spinner className="h-3.5 w-3.5 border-white/40 border-t-white" /> : <Icon name="tick" />}
                        {busy ? 'Working…' : 'Confirm'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {/* Receivables */}
        <section className="rounded-rma-lg border border-border bg-surface p-5 shadow-rma">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="m-0 text-base font-bold text-ink-heading">{formatMonthDisplay(selectedMonth)} receivables</h3>
              <p className="m-0 text-sm text-ink-muted">
                Total billing <strong className="tabular-nums text-ink-heading">{loading ? '…' : formatRwf(totalMonthlyRevenue)}</strong>
                {!loading && notInvoicedCount > 0 ? ` · ${notInvoicedCount} trader${notInvoicedCount === 1 ? '' : 's'} not yet invoiced` : ''}
              </p>
            </div>
            {!loading && collected + outstanding > 0 ? (
              <span className="text-sm font-semibold text-ink-muted">
                <span className="tabular-nums text-success">{collectionPct}%</span> collected
              </span>
            ) : null}
          </div>
          {!loading && collected + outstanding > 0 ? (
            <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-warning-bg" aria-hidden="true">
              <div className="h-full bg-success transition-all" style={{ width: `${collectionPct}%` }} />
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile icon="receipt" label="Invoiced" value={loading ? '…' : receivables?.issuedCount ?? '—'} hint="Invoices issued this month" />
            <StatTile icon="check" tone="success" label="Collected" value={loading ? '…' : receivables ? formatRwf(collected) : '—'} hint="Confirmed payments" />
            <StatTile icon="clock" tone="warning" label="Outstanding" value={loading ? '…' : receivables ? formatRwf(outstanding) : '—'} hint="Still to be paid" />
            <StatTile icon="alert" tone="danger" label="Overdue" value={loading ? '…' : receivables?.overdueCount ?? '—'} hint="Past their due date" />
          </div>
        </section>

        {/* Invoices table */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Invoice status filter">
              {STATUS_FILTERS.map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    aria-pressed={active}
                    className={cx(
                      'inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                      active ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
                    )}
                  >
                    {tab.label}
                    <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
                      {loading ? '·' : filterCounts[tab.id]}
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
                placeholder="Search company or reference…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search invoices"
                className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
              />
            </div>
          </div>

          {loading ? (
            <SkeletonRows rows={6} />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              icon={tradersWithTransactions.length === 0 ? 'receipt' : 'search'}
              title={tradersWithTransactions.length === 0 ? 'Nothing to invoice' : 'No invoices match'}
              text={
                tradersWithTransactions.length === 0
                  ? `No trader has contributions recorded for ${formatMonthDisplay(selectedMonth)}.`
                  : `No invoices match this filter for ${formatMonthDisplay(selectedMonth)}.`
              }
              action={
                tradersWithTransactions.length > 0 ? (
                  <button type="button" className={btn('secondary')} onClick={() => { setStatusFilter('ALL'); setQuery(''); }}>
                    Show all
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
                      <th className={cx(thClass, 'pl-5 text-left')}>Company</th>
                      <th className={cx(thClass, 'text-left')}>Status</th>
                      <th className={cx(thClass, 'text-right')}>Amount due</th>
                      <th className={cx(thClass, 'text-right')}>Paid</th>
                      <th className={cx(thClass, 'text-right')}>Balance</th>
                      <th className={cx(thClass, 'text-left')}>Due date</th>
                      <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((summary) => {
                      const { amountDue, amountPaid, balance } = rowAmounts(summary);
                      const overdue = summary.status === 'OVERDUE';
                      return (
                        <tr key={summary.trader.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                          <td className="py-3.5 pl-5 pr-4">
                            <div className="flex items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary" aria-hidden="true">
                                {initials(summary.trader.companyName)}
                              </span>
                              <div className="min-w-0">
                                <p className="m-0 truncate font-semibold text-ink-heading">{summary.trader.companyName}</p>
                                <p className="m-0 truncate text-xs text-ink-muted">
                                  {summary.invoiceReference ? <span className="font-mono">{summary.invoiceReference}</span> : summary.trader.representativeName || '—'}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5"><InvoiceStatus status={summary.status} /></td>
                          <td className="px-4 py-3.5 text-right tabular-nums">{formatRwf(amountDue)}</td>
                          <td className="px-4 py-3.5 text-right tabular-nums">
                            <span className="text-ink-muted">{formatRwf(amountPaid)}</span>
                            {summary.invoiceId ? <div className="flex justify-end"><PaidProgress paid={amountPaid} due={amountDue} /></div> : null}
                          </td>
                          <td className={cx('px-4 py-3.5 text-right font-bold tabular-nums', balance > 0 ? 'text-ink-heading' : 'text-success')}>
                            {formatRwf(balance)}
                          </td>
                          <td className={cx('whitespace-nowrap px-4 py-3.5', overdue ? 'font-semibold text-danger' : 'text-ink-muted')}>
                            {formatDate(summary.dueDate)}
                          </td>
                          <td className="py-3.5 pl-4 pr-5">
                            <RowActions
                              summary={summary}
                              issuing={issuingId === summary.trader.id}
                              previewing={generatingInvoice && previewingTraderId === summary.trader.id}
                              disabled={generatingInvoice}
                              onIssue={() => handleIssue(summary.trader.id)}
                              onView={() => generateInvoicePreview(summary.trader.id)}
                              onPay={() => openPaymentModal(summary)}
                              onCancel={() => setCancelTarget(summary)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / tablet cards */}
              <ul className="m-0 list-none divide-y divide-border p-0 lg:hidden">
                {filteredRows.map((summary) => {
                  const { amountDue, amountPaid, balance } = rowAmounts(summary);
                  return (
                    <li key={summary.trader.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="m-0 font-semibold text-ink-heading">{summary.trader.companyName}</p>
                          <p className="m-0 text-xs text-ink-muted">
                            {summary.invoiceReference ? <span className="font-mono">{summary.invoiceReference}</span> : summary.trader.representativeName || '—'}
                            {summary.dueDate ? ` · due ${formatDate(summary.dueDate)}` : ''}
                          </p>
                        </div>
                        <InvoiceStatus status={summary.status} />
                      </div>
                      <dl className="m-0 mt-3 grid grid-cols-3 gap-2 rounded-rma bg-canvas px-3 py-2.5 text-xs">
                        <div>
                          <dt className="text-ink-muted">Due</dt>
                          <dd className="m-0 font-semibold tabular-nums text-ink-heading">{formatRwf(amountDue)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">Paid</dt>
                          <dd className="m-0 font-semibold tabular-nums text-ink-heading">{formatRwf(amountPaid)}</dd>
                        </div>
                        <div>
                          <dt className="text-ink-muted">Balance</dt>
                          <dd className={cx('m-0 font-bold tabular-nums', balance > 0 ? 'text-ink-heading' : 'text-success')}>{formatRwf(balance)}</dd>
                        </div>
                      </dl>
                      <div className="mt-3">
                        <RowActions
                          summary={summary}
                          wide
                          issuing={issuingId === summary.trader.id}
                          previewing={generatingInvoice && previewingTraderId === summary.trader.id}
                          disabled={generatingInvoice}
                          onIssue={() => handleIssue(summary.trader.id)}
                          onView={() => generateInvoicePreview(summary.trader.id)}
                          onPay={() => openPaymentModal(summary)}
                          onCancel={() => setCancelTarget(summary)}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>

      {/* ======================= Record payment ======================= */}
      <Modal open={Boolean(paymentTarget)} onClose={closePaymentModal} labelledBy="invoice-payment-title">
        {paymentTarget ? (() => {
          const { amountDue, amountPaid, balance } = rowAmounts(paymentTarget);
          const entered = Number(paymentForm.amount) || 0;
          const after = balance - entered;
          return (
            <form onSubmit={submitPayment} className="flex min-h-0 flex-1 flex-col">
              <ModalHeader
                id="invoice-payment-title"
                icon="card"
                title="Record payment"
                subtitle={`${paymentTarget.trader?.companyName || ''} · ${paymentTarget.invoiceReference || 'Invoice'}`}
                onClose={closePaymentModal}
              />
              <ModalBody>
                {paymentError ? <Alert>{paymentError}</Alert> : null}
                <div className="rounded-rma border border-border bg-canvas px-4 py-2">
                  <SummaryRow label="Amount due" value={formatRwf(amountDue)} />
                  <SummaryRow label="Already paid" value={formatRwf(amountPaid)} />
                  <SummaryRow label="Balance" value={formatRwf(balance)} strong />
                </div>
                <Field label="Amount received" required>
                  <MoneyInput
                    size="lg"
                    min="0.01"
                    step="0.01"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm((f) => ({ ...f, amount: e.target.value }))}
                    required
                    autoFocus
                  />
                </Field>
                <div className="-mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setPaymentForm((f) => ({ ...f, amount: String(balance) }))}
                    className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-primary hover:underline"
                  >
                    Pay full balance ({formatRwf(balance)})
                  </button>
                  {entered > 0 ? (
                    <span className={cx('font-semibold', after < 0 ? 'text-warning' : 'text-ink-muted')}>
                      {after <= 0 ? (after < 0 ? `Overpayment of ${formatRwf(-after)}` : 'Settles the invoice') : `Remaining after: ${formatRwf(after)}`}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Payment date">
                    <input
                      type="date"
                      value={paymentForm.paymentDate}
                      onChange={(e) => setPaymentForm((f) => ({ ...f, paymentDate: e.target.value }))}
                      className={inputMd}
                    />
                  </Field>
                  <Field label="Method">
                    <select
                      value={paymentForm.paymentMethod}
                      onChange={(e) => setPaymentForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                      className={cx(inputMd, 'cursor-pointer')}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>{m.label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Reference number">
                  <input
                    type="text"
                    value={paymentForm.referenceNumber}
                    onChange={(e) => setPaymentForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                    placeholder="Bank / receipt reference"
                    className={inputMd}
                  />
                </Field>
                <Field label="Notes">
                  <textarea
                    rows={3}
                    value={paymentForm.notes}
                    onChange={(e) => setPaymentForm((f) => ({ ...f, notes: e.target.value }))}
                    className={textareaMd}
                  />
                </Field>
              </ModalBody>
              <ModalFooter>
                <button type="button" className={btn('secondary')} onClick={closePaymentModal} disabled={savingPayment}>Close</button>
                <button type="submit" className={btn('primary')} disabled={savingPayment}>
                  {savingPayment ? <Spinner /> : <Icon name="tick" />}
                  {savingPayment ? 'Saving…' : 'Save payment'}
                </button>
              </ModalFooter>
            </form>
          );
        })() : null}
      </Modal>

      {/* ======================= Cancel invoice ======================= */}
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        busy={cancelling}
        title="Cancel this invoice?"
        message={
          cancelTarget ? (
            <>
              Invoice <span className="font-mono font-semibold text-ink-heading">{cancelTarget.invoiceReference || ''}</span> for{' '}
              <span className="font-semibold text-ink-heading">{cancelTarget.trader?.companyName}</span> will be cancelled.
            </>
          ) : ''
        }
        confirmLabel="Cancel invoice"
        onCancel={() => setCancelTarget(null)}
        onConfirm={confirmCancel}
      />

      {/* ======================= Reject trader payment ======================= */}
      <Modal
        open={Boolean(rejectPaymentTarget)}
        onClose={() => reviewingPaymentId == null && setRejectPaymentTarget(null)}
        labelledBy="invoice-reject-title"
        size="max-w-md"
      >
        {rejectPaymentTarget ? (
          <form onSubmit={submitRejectPayment} className="flex min-h-0 flex-1 flex-col">
            <ModalHeader
              id="invoice-reject-title"
              icon="alert"
              tone="danger"
              title="Reject payment declaration"
              subtitle={`${rejectPaymentTarget.traderName || ''} · ${formatRwf(rejectPaymentTarget.amount)}`}
              onClose={() => reviewingPaymentId == null && setRejectPaymentTarget(null)}
            />
            <ModalBody>
              <Field label="Reason (optional)" hint="Shared with the trader so they can correct and resubmit.">
                <textarea
                  rows={3}
                  value={rejectPaymentReason}
                  onChange={(e) => setRejectPaymentReason(e.target.value)}
                  placeholder="e.g. Payment not found on the bank statement"
                  className={textareaMd}
                  autoFocus
                />
              </Field>
            </ModalBody>
            <ModalFooter>
              <button type="button" className={btn('secondary')} onClick={() => setRejectPaymentTarget(null)} disabled={reviewingPaymentId != null}>
                Cancel
              </button>
              <button type="submit" className={btn('danger')} disabled={reviewingPaymentId != null}>
                {reviewingPaymentId != null ? <Spinner /> : <Icon name="close" />}
                {reviewingPaymentId != null ? 'Rejecting…' : 'Reject payment'}
              </button>
            </ModalFooter>
          </form>
        ) : null}
      </Modal>
    </main>
  );
}

/** Issue button for un-invoiced traders; View / Record payment / Cancel for invoiced ones. */
function RowActions({ summary, wide = false, issuing, previewing, disabled, onIssue, onView, onPay, onCancel }) {
  if (!summary.invoiceId) {
    return (
      <div className={cx('flex', wide ? '' : 'justify-end')}>
        <button type="button" className={btn('primary', 'sm', wide ? 'flex-1' : '')} onClick={onIssue} disabled={issuing}>
          {issuing ? <Spinner className="h-3.5 w-3.5 border-white/40 border-t-white" /> : <Icon name="receipt" />}
          {issuing ? 'Invoicing…' : 'Create invoice'}
        </button>
      </div>
    );
  }
  const canPay = canRecordPaymentFor(summary);
  const canCancel = canCancelFor(summary);
  if (wide) {
    return (
      <div className="flex gap-2">
        <button type="button" className={btn('secondary', 'sm', 'flex-1')} onClick={onView} disabled={disabled}>
          {previewing ? <Spinner className="h-3.5 w-3.5 border-ink-faint/40 border-t-primary" /> : <Icon name="eye" />} View
        </button>
        {canPay ? (
          <button type="button" className={btn('primary', 'sm', 'flex-1')} onClick={onPay}>
            <Icon name="card" /> Payment
          </button>
        ) : null}
        {canCancel ? (
          <button type="button" className={btn('dangerGhost', 'sm')} onClick={onCancel} aria-label="Cancel invoice">
            <Icon name="close" />
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex items-center justify-end gap-1">
      {canPay ? (
        <button type="button" className={btn('soft', 'sm')} onClick={onPay}>
          <Icon name="card" /> Payment
        </button>
      ) : null}
      {previewing ? (
        <span className="grid h-8 w-8 place-items-center"><Spinner className="h-4 w-4 border-ink-faint/40 border-t-primary" /></span>
      ) : (
        <IconButton icon="eye" label="View invoice" onClick={onView} disabled={disabled} />
      )}
      {canCancel ? <IconButton icon="close" tone="danger" label="Cancel invoice" onClick={onCancel} /> : null}
    </div>
  );
}
