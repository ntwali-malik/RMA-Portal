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
import './membersPage.css';
import './invoicePage.css';

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'ISSUED', label: 'Invoiced' },
  { id: 'PARTIALLY_PAID', label: 'Partial' },
  { id: 'OVERDUE', label: 'Overdue' },
  { id: 'PAID', label: 'Paid' },
];

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Session expired. Please sign in.';
    if (error.status === 403) return 'Access denied. Contact your admin.';
    return typeof error.body === 'string' && error.body ? error.body : error.message || 'Request failed';
  }
  return 'Something went wrong. Try again.';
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
      return { label: 'Invoiced', tone: 'issued' };
    case 'PARTIALLY_PAID':
      return { label: 'Partially paid', tone: 'partial' };
    case 'PAID':
      return { label: 'Paid', tone: 'paid' };
    case 'OVERDUE':
      return { label: 'Overdue', tone: 'overdue' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'cancelled' };
    default:
      return { label: 'Not invoiced', tone: 'draft' };
  }
}

const emptyPaymentForm = {
  amount: '',
  paymentDate: new Date().toISOString().slice(0, 10),
  paymentMethod: 'BANK_TRANSFER',
  referenceNumber: '',
  notes: '',
};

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
  const [tradersSummary, setTradersSummary] = useState([]);
  const [receivables, setReceivables] = useState(null);
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [issuingId, setIssuingId] = useState(null);
  const [viewMode, setViewMode] = useState('summary');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const invoiceRef = useRef(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [savingPayment, setSavingPayment] = useState(false);
  const [actionRow, setActionRow] = useState(null);
  const [pendingPayments, setPendingPayments] = useState([]);
  const [reviewingPaymentId, setReviewingPaymentId] = useState(null);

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

  async function handleRejectPayment(paymentId) {
    const reason = window.prompt('Reason for rejection (optional):') ?? '';
    setReviewingPaymentId(paymentId);
    setError('');
    setInfo('');
    try {
      await rejectTraderPayment(paymentId, { rejectionReason: reason || undefined });
      setInfo('Trader payment declaration rejected.');
      await fetchPageData();
    } catch (err) {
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

  const tradersWithTransactions = useMemo(
    () => tradersSummary.filter((summary) => summary.hasTransactions),
    [tradersSummary]
  );

  const filteredRows = useMemo(() => {
    if (statusFilter === 'ALL') return tradersWithTransactions;
    if (statusFilter === 'ISSUED') {
      return tradersWithTransactions.filter((row) => !row.status || row.status === 'ISSUED');
    }
    return tradersWithTransactions.filter((row) => row.status === statusFilter);
  }, [tradersWithTransactions, statusFilter]);

  const totalMonthlyRevenue = useMemo(
    () => tradersWithTransactions.reduce((sum, summary) => sum + summary.totalAmount, 0),
    [tradersWithTransactions]
  );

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
    }
  }

  function openPaymentModal(row) {
    const balance = row.balanceDue != null ? row.balanceDue : row.amountDue ?? row.totalAmount;
    setPaymentTarget(row);
    setPaymentForm({
      ...emptyPaymentForm,
      amount: balance > 0 ? String(balance) : '',
    });
  }

  async function submitPayment(e) {
    e.preventDefault();
    if (!paymentTarget?.invoiceId) return;
    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a valid payment amount.');
      return;
    }
    setSavingPayment(true);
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
      setError(normalizeError(err));
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleCancel(row) {
    if (!row.invoiceId) return;
    if (!window.confirm(`Cancel invoice ${row.invoiceReference || ''}?`)) return;
    setError('');
    setInfo('');
    try {
      await cancelInvoice(row.invoiceId);
      setInfo('Invoice cancelled.');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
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

  if (viewMode === 'preview' && previewInvoice) {
    const previewMeta = statusMeta(previewInvoice.status);
    return (
      <main className={`members-page invoice-page invoice-page--preview${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell invoice-preview-shell">
          <header className="invoice-preview-toolbar">
            <div className="invoice-preview-toolbar-left">
              <button type="button" className="btn-secondary invoice-back-btn" onClick={() => setViewMode('summary')}>
                ← Back to invoices
              </button>
              <div className="invoice-preview-meta">
                <h2>{previewInvoice.traderName || 'Invoice preview'}</h2>
                <p>
                  {previewInvoice.invoiceReference || '—'}
                  {previewInvoice.month ? ` · ${formatMonthDisplay(previewInvoice.month)}` : ''}
                </p>
              </div>
            </div>
            <div className="invoice-preview-toolbar-right">
              {previewInvoice.status ? (
                <span className={`invoice-status-badge invoice-status-badge--${previewMeta.tone}`}>
                  {previewMeta.label}
                </span>
              ) : null}
              <button
                type="button"
                className="btn-secondary"
                onClick={handlePrintInvoice}
                disabled={printingPdf || exportingPdf}
              >
                {printingPdf ? 'Preparing…' : 'Print'}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleDownloadPdf}
                disabled={exportingPdf || printingPdf}
              >
                {exportingPdf ? 'Generating PDF…' : 'Download PDF'}
              </button>
            </div>
          </header>

          {error ? <p className="members-error" role="alert">{error}</p> : null}

          <div className="invoice-preview-stage">
            <div className="invoice-preview-container">
              <InvoiceGenerator ref={invoiceRef} {...previewInvoice} />
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`members-page invoice-page${embedded ? ' members-embedded' : ''}`}>
      <div className="members-shell">
        <header className="members-header">
          <div className="invoice-header-summary">
            <h2>Monthly Invoices</h2>
            <p>Invoice mineral traders and track payment status</p>
          </div>
          <div className="members-header-actions">
            <select
              className="month-selector"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            >
              {monthOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
        </header>

        {error && <p className="members-error" role="alert">{error}</p>}
        {info && <p className="invoice-info" role="status">{info}</p>}

        {pendingPayments.length > 0 ? (
          <section className="invoice-pending-card">
            <div className="invoice-pending-head">
              <div>
                <h3>Trader payments awaiting verification</h3>
                <p>Confirm after checking the bank account. Only confirmed payments update invoice balances.</p>
              </div>
              <span className="invoice-pending-count">{pendingPayments.length}</span>
            </div>
            <div className="members-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Trader</th>
                    <th>Invoice</th>
                    <th>Period</th>
                    <th>Amount</th>
                    <th>Payment date</th>
                    <th>Reference</th>
                    <th>Submitted by</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPayments.map((row) => (
                    <tr key={row.paymentId}>
                      <td data-label="Trader">{row.traderName || '—'}</td>
                      <td data-label="Invoice">{row.invoiceReference || '—'}</td>
                      <td data-label="Period">{formatMonthDisplay(row.billingMonth)}</td>
                      <td data-label="Amount" className="text-right">{formatRwf(row.amount)}</td>
                      <td data-label="Payment date">{formatDate(row.paymentDate)}</td>
                      <td data-label="Reference">{row.referenceNumber || '—'}</td>
                      <td data-label="Submitted by">{row.submittedByName || '—'}</td>
                      <td data-label="Actions" className="actions-cell">
                        <div className="invoice-pending-actions">
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => handleConfirmPayment(row.paymentId)}
                            disabled={reviewingPaymentId === row.paymentId}
                          >
                            {reviewingPaymentId === row.paymentId ? 'Working…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            className="btn-secondary btn-sm"
                            onClick={() => handleRejectPayment(row.paymentId)}
                            disabled={reviewingPaymentId === row.paymentId}
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <section className="invoice-stats-card">
          <h3>{formatMonthDisplay(selectedMonth)} Receivables</h3>
          <div className="invoice-stats-grid">
            <div className="invoice-stat">
              <span className="invoice-stat-label">Invoiced</span>
              <span className="invoice-stat-value">{receivables?.issuedCount ?? '—'}</span>
            </div>
            <div className="invoice-stat">
              <span className="invoice-stat-label">Outstanding</span>
              <span className="invoice-stat-value invoice-stat-value--warn">
                {receivables ? formatRwf(receivables.totalOutstanding) : '—'}
              </span>
            </div>
            <div className="invoice-stat">
              <span className="invoice-stat-label">Collected</span>
              <span className="invoice-stat-value invoice-stat-value--good">
                {receivables ? formatRwf(receivables.totalCollected) : '—'}
              </span>
            </div>
            <div className="invoice-stat">
              <span className="invoice-stat-label">Overdue</span>
              <span className="invoice-stat-value">{receivables?.overdueCount ?? '—'}</span>
            </div>
            <div className="invoice-stat">
              <span className="invoice-stat-label">Total Billing</span>
              <span className="invoice-stat-value">{formatRwf(totalMonthlyRevenue)}</span>
            </div>
          </div>
        </section>

        <nav className="invoice-status-tabs" aria-label="Invoice status filter">
          {STATUS_FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`invoice-status-tab${statusFilter === tab.id ? ' is-active' : ''}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <section className="members-table-card">
          {loading ? (
            <p className="members-loading">Loading invoice data...</p>
          ) : (
            <div className="members-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Company</th>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Amount due</th>
                    <th>Paid</th>
                    <th>Balance</th>
                    <th>Due date</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="members-empty">
                        No invoices match this filter for {formatMonthDisplay(selectedMonth)}.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((summary) => {
                      const meta = statusMeta(summary.status);
                      const amountDue = summary.amountDue ?? summary.totalAmount;
                      const amountPaid = summary.amountPaid ?? 0;
                      const balance = summary.balanceDue ?? Math.max(0, amountDue - amountPaid);
                      const canIssue = !summary.invoiceId;
                      return (
                        <tr key={summary.trader.id}>
                          <td data-label="Company">
                            <div className="trader-company-info">
                              <span className="trader-company-name">{summary.trader.companyName}</span>
                              <span className="trader-representative">{summary.trader.representativeName}</span>
                            </div>
                          </td>
                          <td data-label="Reference">{summary.invoiceReference || '—'}</td>
                          <td data-label="Status">
                            <span className={`invoice-status-badge invoice-status-badge--${meta.tone}`}>
                              {meta.label}
                            </span>
                          </td>
                          <td data-label="Amount due" className="text-right">{formatRwf(amountDue)}</td>
                          <td data-label="Paid" className="text-right">{formatRwf(amountPaid)}</td>
                          <td data-label="Balance" className="text-right">
                            <strong className="amount-value">{formatRwf(balance)}</strong>
                          </td>
                          <td data-label="Due date">{formatDate(summary.dueDate)}</td>
                          <td data-label="Actions" className="actions-cell">
                            {canIssue ? (
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                onClick={() => handleIssue(summary.trader.id)}
                                disabled={issuingId === summary.trader.id}
                              >
                                {issuingId === summary.trader.id ? 'Invoicing…' : 'Invoice'}
                              </button>
                            ) : summary.invoiceId ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open actions for ${summary.trader.companyName}`}
                                onClick={() => setActionRow(summary)}
                              >
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                                  <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                </svg>
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {actionRow ? (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionRow(null)}>
          <div
            className="row-action-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-action-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="invoice-action-title">Choose action</h3>
            <p>
              {actionRow.trader?.companyName}
              {actionRow.invoiceReference ? ` · ${actionRow.invoiceReference}` : ''}
            </p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-view"
                onClick={() => {
                  setActionRow(null);
                  generateInvoicePreview(actionRow.trader.id);
                }}
                disabled={generatingInvoice}
              >
                View
              </button>
              {actionRow.invoiceId
                && actionRow.status !== 'PAID'
                && actionRow.status !== 'CANCELLED'
                && (actionRow.balanceDue ?? Math.max(0, (actionRow.amountDue ?? actionRow.totalAmount) - (actionRow.amountPaid ?? 0))) > 0 ? (
                <button
                  type="button"
                  className="btn-edit"
                  onClick={() => {
                    setActionRow(null);
                    openPaymentModal(actionRow);
                  }}
                >
                  Record payment
                </button>
              ) : null}
              {actionRow.invoiceId
                && actionRow.status !== 'PAID'
                && (actionRow.amountPaid ?? 0) <= 0 ? (
                <button
                  type="button"
                  className="btn-delete"
                  onClick={() => {
                    const row = actionRow;
                    setActionRow(null);
                    handleCancel(row);
                  }}
                >
                  Cancel
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {paymentTarget ? (
        <div className="invoice-modal-overlay" role="presentation" onClick={() => setPaymentTarget(null)}>
          <div
            className="invoice-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invoice-payment-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="invoice-modal-head">
              <h3 id="invoice-payment-title">Record payment</h3>
              <p>
                {paymentTarget.trader?.companyName} · {paymentTarget.invoiceReference || 'Invoice'}
              </p>
            </header>
            <form className="invoice-modal-form" onSubmit={submitPayment}>
              <label>
                Amount (RWF)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, amount: e.target.value }))}
                  required
                />
              </label>
              <label>
                Payment date
                <input
                  type="date"
                  value={paymentForm.paymentDate}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, paymentDate: e.target.value }))}
                />
              </label>
              <label>
                Method
                <select
                  value={paymentForm.paymentMethod}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                >
                  <option value="BANK_TRANSFER">Bank transfer</option>
                  <option value="CASH">Cash</option>
                  <option value="MOBILE_MONEY">Mobile money</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </label>
              <label>
                Reference number
                <input
                  type="text"
                  value={paymentForm.referenceNumber}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                  placeholder="Bank / receipt reference"
                />
              </label>
              <label>
                Notes
                <textarea
                  rows={3}
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
              <div className="invoice-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setPaymentTarget(null)}>
                  Close
                </button>
                <button type="submit" className="btn-primary" disabled={savingPayment}>
                  {savingPayment ? 'Saving…' : 'Save payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
