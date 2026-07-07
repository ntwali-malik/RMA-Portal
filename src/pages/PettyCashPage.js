import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../services/userService';
import {
  deletePettyCashLedgerEntry,
  disburseFromRequest,
  fundPettyCash,
  getPettyCashWallet,
  listAwaitingDisbursement,
  listPettyCashLedger,
  recordPettyCashSpending,
  updatePettyCashLedgerEntry,
} from '../services/pettyCashService';
import { formatExpenseAmount, formatRwf } from '../utils/currencyFormat';
import { ES_LABEL } from '../utils/roleLabels';
import './pettyCashPage.css';

function formatDateShort(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function categoryLabel(category) {
  return String(category || '').replace(/_/g, ' ') || '—';
}

function ledgerEntryKind(entry) {
  const isFunding = entry?.entryType === 'FUNDING';
  const hasItems = Array.isArray(entry?.items) && entry.items.length > 0;
  const isDirectSpending = !isFunding && !entry?.expenseId && (hasItems || entry?.spendingDate);
  if (isFunding) return { key: 'in', label: 'Top-up' };
  if (isDirectSpending) return { key: 'out', label: 'Spending' };
  return { key: 'out', label: 'Payment' };
}

function isLedgerFunding(entry) {
  return entry?.entryType === 'FUNDING';
}

function isLedgerExpensePayment(entry) {
  return entry?.entryType === 'DISBURSEMENT' && entry?.expenseId;
}

function spendingFormFromLedgerEntry(entry) {
  const items = Array.isArray(entry?.items) && entry.items.length > 0
    ? entry.items.map((line) => ({
        label: line.label || '',
        amount: line.amount != null ? String(line.amount) : '',
      }))
    : [emptySpendingLine()];
  const spendingDate = entry?.spendingDate
    ? String(entry.spendingDate).slice(0, 10)
    : entry?.createdAt
      ? new Date(entry.createdAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const mtn = entryMtnCharges(entry);
  return {
    spendingDate,
    description: '',
    notes: entry?.description || '',
    paidTo: entry?.paidTo || '',
    momoCode: entry?.momoCode || '',
    mtnCharges: mtn > 0 ? String(mtn) : '',
    items,
  };
}

function parseMtnCharges(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function entryMtnCharges(entry) {
  const n = Number(entry?.mtnCharges);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function ledgerSummary(entry) {
  const kind = ledgerEntryKind(entry);
  const mtn = entryMtnCharges(entry);
  const mtnNote = mtn > 0 ? ` · MTN ${formatRwf(mtn, { maximumFractionDigits: 0 })}` : '';
  const payeeNote = entry?.paidTo ? ` · Paid to ${entry.paidTo}` : '';
  const momoNote = entry?.momoCode ? ` · MoMo ${entry.momoCode}` : '';
  if (kind.label === 'Top-up') {
    return (entry.description || 'Daily expenses top-up') + mtnNote;
  }
  if (kind.label === 'Payment') {
    const staff = entry.expenseStaffName ? ` · ${entry.expenseStaffName}` : '';
    return `Request #${entry.expenseId || '—'}${staff}${payeeNote}${momoNote}${mtnNote}`;
  }
  const items = Array.isArray(entry.items) ? entry.items : [];
  if (items.length === 1) {
    return (items[0].label || entry.description || 'Direct spending') + payeeNote + momoNote + mtnNote;
  }
  if (items.length > 1) {
    return `${items.length} items${entry.description ? ` · ${entry.description}` : ''}${payeeNote}${momoNote}${mtnNote}`;
  }
  return (entry.description || 'Direct spending') + payeeNote + momoNote + mtnNote;
}

function queueRequestLabel(row) {
  const name = row.staffName || 'Staff';
  return `#${row.id} · ${name}`;
}

function queueSummary(row) {
  const parts = [];
  if (row.description?.trim()) parts.push(row.description.trim());
  else if (row.itemCount > 0) parts.push(`${row.itemCount} line item${row.itemCount === 1 ? '' : 's'}`);
  return parts.join(' · ') || 'Approved expense request';
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You are not allowed to manage daily expenses.';
    if (error.status === 404) return 'Daily expenses service is unavailable. Restart the backend and try again.';
    const body = error.body;
    if (body && typeof body === 'object') {
      if (Array.isArray(body.errors) && body.errors.length > 0) {
        return body.errors.map((e) => e.defaultMessage || e.message || String(e)).join(' ');
      }
      if (body.message) return String(body.message);
    }
    return (typeof body === 'string' && body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function isInsufficientFundsError(error) {
  return normalizeError(error).toLowerCase().includes('insufficient petty cash');
}

function emptySpendingLine() {
  return { label: '', amount: '' };
}

const emptySpendingForm = {
  spendingDate: new Date().toISOString().slice(0, 10),
  description: '',
  notes: '',
  paidTo: '',
  momoCode: '',
  mtnCharges: '',
  items: [emptySpendingLine()],
};

function buildSpendingPayload(form) {
  const items = form.items
    .map((line) => ({
      label: String(line.label || '').trim(),
      amount: Number(line.amount),
    }))
    .filter((line) => line.label && Number.isFinite(line.amount) && line.amount > 0);
  const mtnCharges = parseMtnCharges(form.mtnCharges);
  const paidTo = String(form.paidTo || '').trim();
  const momoCode = String(form.momoCode || '').trim();

  return {
    spendingDate: form.spendingDate,
    description: form.description.trim() || null,
    notes: form.notes.trim() || null,
    paidTo: paidTo || null,
    momoCode: momoCode || null,
    mtnCharges: mtnCharges > 0 ? mtnCharges : null,
    items,
  };
}

export default function PettyCashPage({ embedded = false }) {
  const [activeTab, setActiveTab] = useState('queue');
  const [wallet, setWallet] = useState(null);
  const [queue, setQueue] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [fundOpen, setFundOpen] = useState(false);
  const [fundAmount, setFundAmount] = useState('');
  const [fundNotes, setFundNotes] = useState('');
  const [disburseTarget, setDisburseTarget] = useState(null);
  const [disburseNotes, setDisburseNotes] = useState('');
  const [disbursePaidTo, setDisbursePaidTo] = useState('');
  const [disburseMomoCode, setDisburseMomoCode] = useState('');
  const [disburseMtnCharges, setDisburseMtnCharges] = useState('');
  const [insufficientFundsTarget, setInsufficientFundsTarget] = useState(null);
  const [spendingOpen, setSpendingOpen] = useState(false);
  const [spendingForm, setSpendingForm] = useState(emptySpendingForm);
  const [spendingShortfall, setSpendingShortfall] = useState(null);
  const [ledgerDetail, setLedgerDetail] = useState(null);
  const [queueDetail, setQueueDetail] = useState(null);
  const [spendingError, setSpendingError] = useState('');
  const [editingLedgerEntry, setEditingLedgerEntry] = useState(null);
  const [ledgerPaymentEdit, setLedgerPaymentEdit] = useState(null);
  const ledgerPanelRef = useRef(null);

  const fetchPageData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [walletData, queueData, ledgerData] = await Promise.all([
        getPettyCashWallet(),
        listAwaitingDisbursement(),
        listPettyCashLedger(),
      ]);
      setWallet(walletData);
      setQueue(Array.isArray(queueData) ? queueData : []);
      setLedger(Array.isArray(ledgerData) ? ledgerData : []);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPageData();
  }, [fetchPageData]);

  const queueTotal = useMemo(
    () => queue.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [queue]
  );

  async function onFundSubmit(e) {
    e.preventDefault();
    const amount = Number(fundAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a valid top-up amount.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editingLedgerEntry) {
        await updatePettyCashLedgerEntry(editingLedgerEntry.id, {
          amount,
          notes: fundNotes.trim() || null,
        });
        setEditingLedgerEntry(null);
      } else {
        await fundPettyCash({
          amount,
          notes: fundNotes.trim() || null,
        });
      }
      setFundOpen(false);
      setFundAmount('');
      setFundNotes('');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDisburseConfirm() {
    if (!disburseTarget) return;
    const target = disburseTarget;
    const mtnCharges = parseMtnCharges(disburseMtnCharges);
    const paymentAmount = Number(target.amount) || 0;
    const totalDeduction = paymentAmount + mtnCharges;
    if (balance < totalDeduction) {
      setDisburseTarget(null);
      setDisburseNotes('');
      setDisbursePaidTo('');
      setDisburseMomoCode('');
      setDisburseMtnCharges('');
      setInsufficientFundsTarget({ ...target, mtnCharges, totalDeduction });
      return;
    }
    const paidTo = disbursePaidTo.trim();
    if (!paidTo) {
      setError('Enter who received the payment (e.g. supermarket, supplier, or staff name).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await disburseFromRequest(target.id, {
        notes: disburseNotes.trim() || null,
        paidTo,
        momoCode: disburseMomoCode.trim() || null,
        mtnCharges: mtnCharges > 0 ? mtnCharges : null,
      });
      setDisburseTarget(null);
      setDisburseNotes('');
      setDisbursePaidTo('');
      setDisburseMomoCode('');
      setDisburseMtnCharges('');
      await fetchPageData();
    } catch (err) {
      if (isInsufficientFundsError(err)) {
        setDisburseTarget(null);
        setDisburseNotes('');
        setDisbursePaidTo('');
        setDisburseMomoCode('');
        setDisburseMtnCharges('');
        setInsufficientFundsTarget({ ...target, mtnCharges, totalDeduction });
      } else {
        setError(normalizeError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  const balance = Number(wallet?.balance) || 0;

  function tryRecordPayment(row) {
    const paymentAmount = Number(row.amount) || 0;
    if (balance < paymentAmount) {
      setInsufficientFundsTarget(row);
      return;
    }
    setDisburseTarget(row);
    setDisburseNotes('');
    setDisbursePaidTo('');
    setDisburseMomoCode('');
    setDisburseMtnCharges('');
  }

  function openTopUpForShortfall() {
    const row = insufficientFundsTarget;
    const paymentAmount = Number(row?.amount) || 0;
    const shortfall = Math.max(0, Math.ceil(paymentAmount - balance));
    setInsufficientFundsTarget(null);
    setFundAmount(shortfall > 0 ? String(shortfall) : '');
    setFundNotes(row?.id ? `Top-up to pay request #${row.id}` : 'Daily expenses top-up');
    setFundOpen(true);
  }

  const balanceTone = balance <= 0 ? 'empty' : queueTotal > balance ? 'low' : 'ok';

  const spendingLineTotal = useMemo(
    () =>
      spendingForm.items.reduce((sum, line) => {
        const n = Number(line.amount);
        return sum + (Number.isFinite(n) ? n : 0);
      }, 0),
    [spendingForm.items]
  );

  const spendingMtnCharges = useMemo(
    () => parseMtnCharges(spendingForm.mtnCharges),
    [spendingForm.mtnCharges]
  );

  const spendingGrandTotal = spendingLineTotal + spendingMtnCharges;

  function openSpendingForm() {
    setEditingLedgerEntry(null);
    setSpendingForm({ ...emptySpendingForm, items: [emptySpendingLine()] });
    setSpendingError('');
    setSpendingOpen(true);
  }

  function openNewFundModal() {
    setEditingLedgerEntry(null);
    setFundAmount('');
    setFundNotes('');
    setFundOpen(true);
  }

  function openLedgerEdit(entry) {
    setLedgerDetail(null);
    setError('');
    if (isLedgerFunding(entry)) {
      setEditingLedgerEntry(entry);
      setFundAmount(String(entry.amount ?? ''));
      setFundNotes(entry.description || '');
      setFundOpen(true);
      return;
    }
    if (isLedgerExpensePayment(entry)) {
      setLedgerPaymentEdit({
        entry,
        notes: entry.description || '',
        paidTo: entry.paidTo || '',
        momoCode: entry.momoCode || '',
        mtnCharges: entryMtnCharges(entry) > 0 ? String(entryMtnCharges(entry)) : '',
      });
      return;
    }
    setEditingLedgerEntry(entry);
    setSpendingForm(spendingFormFromLedgerEntry(entry));
    setSpendingError('');
    setSpendingOpen(true);
  }

  async function onLedgerPaymentEditConfirm() {
    if (!ledgerPaymentEdit?.entry) return;
    const mtnCharges = parseMtnCharges(ledgerPaymentEdit.mtnCharges);
    const paidTo = String(ledgerPaymentEdit.paidTo || '').trim();
    if (!paidTo) {
      setError('Enter who received the payment.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updatePettyCashLedgerEntry(ledgerPaymentEdit.entry.id, {
        notes: ledgerPaymentEdit.notes.trim() || null,
        paidTo,
        momoCode: String(ledgerPaymentEdit.momoCode || '').trim() || null,
        mtnCharges: mtnCharges > 0 ? mtnCharges : null,
      });
      setLedgerPaymentEdit(null);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDeleteLedgerEntry(entry) {
    const kind = ledgerEntryKind(entry);
    const message = entry.expenseId
      ? `Delete this ${kind.label.toLowerCase()}? Expense request #${entry.expenseId} will return to awaiting payment.`
      : `Delete this ${kind.label.toLowerCase()}? The daily expenses balance will be recalculated.`;
    if (!window.confirm(message)) return;
    setSaving(true);
    setError('');
    try {
      await deletePettyCashLedgerEntry(entry.id);
      if (ledgerDetail?.id === entry.id) setLedgerDetail(null);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  function setSpendingField(name, value) {
    setSpendingForm((prev) => ({ ...prev, [name]: value }));
  }

  function setSpendingLineField(index, field, value) {
    setSpendingForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => (i === index ? { ...line, [field]: value } : line)),
    }));
  }

  function addSpendingLine() {
    setSpendingForm((prev) => ({ ...prev, items: [...prev.items, emptySpendingLine()] }));
  }

  function removeSpendingLine(index) {
    setSpendingForm((prev) => ({
      ...prev,
      items: prev.items.length <= 1 ? prev.items : prev.items.filter((_, i) => i !== index),
    }));
  }

  async function onSpendingSubmit(e) {
    e.preventDefault();
    const payload = buildSpendingPayload(spendingForm);
    if (payload.items.length === 0) {
      setSpendingError('Add at least one line item with a name and amount.');
      return;
    }
    if (!String(spendingForm.paidTo || '').trim()) {
      setSpendingError('Enter who received the payment (e.g. supermarket, shop, or supplier).');
      return;
    }
    const total = payload.items.reduce((sum, line) => sum + line.amount, 0) + parseMtnCharges(spendingForm.mtnCharges);
    if (!editingLedgerEntry && balance < total) {
      setSpendingShortfall({ total, payload });
      return;
    }
    setSaving(true);
    setSpendingError('');
    setError('');
    try {
      if (editingLedgerEntry) {
        await updatePettyCashLedgerEntry(editingLedgerEntry.id, payload);
        setEditingLedgerEntry(null);
      } else {
        await recordPettyCashSpending(payload);
        setActiveTab('ledger');
        window.requestAnimationFrame(() => {
          ledgerPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
      setSpendingOpen(false);
      setSpendingForm({ ...emptySpendingForm, items: [emptySpendingLine()] });
      await fetchPageData();
    } catch (err) {
      if (!editingLedgerEntry && isInsufficientFundsError(err)) {
        setSpendingShortfall({ total, payload });
      } else {
        setSpendingError(normalizeError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  function openTopUpForSpendingShortfall() {
    const shortfall = Math.max(0, Math.ceil((spendingShortfall?.total || 0) - balance));
    setSpendingShortfall(null);
    setFundAmount(shortfall > 0 ? String(shortfall) : '');
    setFundNotes('Top-up before recording daily spending');
    setFundOpen(true);
  }

  return (
    <main className={`petty-cash-page${embedded ? ' petty-cash-embedded' : ''}`}>
      <section className="pc-shell">
        {error ? <p className="pc-error">{error}</p> : null}

        <header className="pc-wallet-card">
          <div className="pc-wallet-main">
            <span className="pc-wallet-kicker">Daily expenses balance</span>
            <h2 className={`pc-wallet-balance pc-wallet-balance--${balanceTone}`}>
              {formatRwf(balance, { maximumFractionDigits: 0 })}
            </h2>
            <p className="pc-wallet-meta">
              {wallet?.name || 'Office daily expenses'}
              {' · '}
              {queue.length} request{queue.length === 1 ? '' : 's'} awaiting payment
              {queueTotal > 0 ? ` (${formatRwf(queueTotal, { maximumFractionDigits: 0 })} total)` : ''}
            </p>
          </div>
          <div className="pc-wallet-actions">
            <button type="button" className="btn-secondary" onClick={openSpendingForm}>
              Record spending
            </button>
            <button type="button" className="btn-primary" onClick={openNewFundModal}>
              Top up balance
            </button>
          </div>
        </header>

        <section className="pc-tabs-shell">
          <div className="pc-tabs" role="tablist" aria-label="Daily expenses sections">
            <button
              type="button"
              id="pc-tab-queue"
              className={`pc-tab${activeTab === 'queue' ? ' pc-tab--active' : ''}`}
              role="tab"
              aria-selected={activeTab === 'queue'}
              aria-controls="pc-tabpanel-queue"
              onClick={() => setActiveTab('queue')}
            >
              <span className="pc-tab-label">Approved requests</span>
              <span className="pc-tab-badge">{queue.length}</span>
            </button>
            <button
              type="button"
              id="pc-tab-ledger"
              className={`pc-tab${activeTab === 'ledger' ? ' pc-tab--active' : ''}`}
              role="tab"
              aria-selected={activeTab === 'ledger'}
              aria-controls="pc-tabpanel-ledger"
              onClick={() => setActiveTab('ledger')}
            >
              <span className="pc-tab-label">Ledger</span>
              <span className="pc-tab-badge">{ledger.length}</span>
            </button>
          </div>
        </section>

        {activeTab === 'queue' ? (
        <section
          className="pc-panel pc-panel--queue"
          id="pc-tabpanel-queue"
          role="tabpanel"
          aria-labelledby="pc-tab-queue"
        >
          <div className="pc-panel-head">
            <div className="pc-panel-head-text">
              <h3>Approved requests awaiting payment</h3>
              <p>Record payment from daily expenses once cash has been handed to the requester.</p>
            </div>
            {!loading && queue.length > 0 ? (
              <div className="pc-queue-stats" aria-label="Awaiting payment summary">
                <span className="pc-queue-stat">
                  {queue.length} request{queue.length === 1 ? '' : 's'}
                </span>
                <span className="pc-queue-stat pc-queue-stat--amount">
                  {formatRwf(queueTotal, { maximumFractionDigits: 0 })} due
                </span>
              </div>
            ) : null}
          </div>
          <div className="pc-panel-body">
          {loading ? (
            <p className="pc-loading">Loading…</p>
          ) : queue.length === 0 ? (
            <div className="pc-queue-empty">
              <span className="pc-queue-empty-icon" aria-hidden="true">✓</span>
              <p>No approved requests waiting for daily expenses payment.</p>
            </div>
          ) : (
            <div className="pc-table-wrap pc-table-wrap--queue pc-table-wrap--scroll">
              <table className="pc-table pc-table--queue">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Amount</th>
                    <th aria-label="Actions"> </th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((row) => (
                    <tr key={row.id}>
                      <td className="pc-queue-request" data-label="Request">
                        <span className="pc-queue-request-title">{queueRequestLabel(row)}</span>
                        <span className="pc-queue-request-meta" title={queueSummary(row)}>
                          {row.category ? (
                            <span className="pc-category-pill">{categoryLabel(row.category)}</span>
                          ) : null}
                          <span className="pc-queue-request-summary">{queueSummary(row)}</span>
                        </span>
                      </td>
                      <td className="pc-cell-amount pc-cell-amount--due" data-label="Amount">
                        {formatExpenseAmount(row.amount, row.currency)}
                      </td>
                      <td className="pc-cell-actions pc-cell-actions--queue" data-label="Actions">
                        <div className="pc-cell-actions-inner">
                          <button
                            type="button"
                            className="pc-ledger-view-btn"
                            onClick={() => setQueueDetail(row)}
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="pc-queue-pay-btn"
                            disabled={saving}
                            onClick={() => tryRecordPayment(row)}
                          >
                            Pay
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </section>
        ) : null}

        {activeTab === 'ledger' ? (
        <section
          className="pc-panel pc-panel--ledger"
          id="pc-tabpanel-ledger"
          role="tabpanel"
          aria-labelledby="pc-tab-ledger"
          ref={ledgerPanelRef}
        >
          <div className="pc-panel-head">
            <div className="pc-panel-head-text">
              <h3>Ledger</h3>
              <p>Top-ups and payments recorded against the daily expenses float.</p>
            </div>
          </div>
          <div className="pc-panel-body">
          {loading ? (
            <p className="pc-loading">Loading…</p>
          ) : ledger.length === 0 ? (
            <p className="pc-empty">No daily expenses activity yet.</p>
          ) : (
            <div className="pc-table-wrap pc-table-wrap--ledger pc-table-wrap--scroll">
              <table className="pc-table pc-table--ledger">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Summary</th>
                    <th>Amount</th>
                    <th aria-label="Actions"> </th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => {
                    const isFunding = entry.entryType === 'FUNDING';
                    const kind = ledgerEntryKind(entry);
                    return (
                      <tr key={entry.id}>
                        <td className="pc-cell-date" data-label="Date">{formatDateShort(entry.createdAt)}</td>
                        <td data-label="Type">
                          <span className={`pc-entry-pill pc-entry-pill--${kind.key}`}>
                            {kind.label}
                          </span>
                        </td>
                        <td className="pc-cell-summary" data-label="Summary" title={ledgerSummary(entry)}>
                          {ledgerSummary(entry)}
                        </td>
                        <td
                          className={`pc-cell-amount${isFunding ? ' pc-cell-amount--in' : ' pc-cell-amount--out'}`}
                          data-label="Amount"
                        >
                          {isFunding ? '+' : '−'}
                          {formatRwf(entry.amount, { maximumFractionDigits: 0 })}
                        </td>
                        <td className="pc-cell-actions" data-label="Actions">
                          <div className="pc-cell-actions-inner">
                            <button
                              type="button"
                              className="pc-ledger-view-btn"
                              onClick={() => setLedgerDetail(entry)}
                            >
                              View
                            </button>
                            <button
                              type="button"
                              className="pc-ledger-edit-btn"
                              disabled={saving}
                              onClick={() => openLedgerEdit(entry)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="pc-ledger-delete-btn"
                              disabled={saving}
                              onClick={() => onDeleteLedgerEntry(entry)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </section>
        ) : null}
      </section>

      {fundOpen ? (
        <div className="pc-modal-overlay" role="presentation" onClick={() => !saving && setFundOpen(false)}>
          <div className="pc-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="pc-modal-head">
              <h3>{editingLedgerEntry ? 'Edit top-up' : 'Top up daily expenses'}</h3>
              <p>{editingLedgerEntry ? 'Update this ledger top-up entry.' : 'Add money to the office daily expenses float.'}</p>
            </header>
            <form onSubmit={onFundSubmit}>
              <div className="pc-modal-body">
                <label className="pc-field">
                  <span>Amount (Rwf)</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={fundAmount}
                    onChange={(e) => setFundAmount(e.target.value)}
                    required
                    autoFocus
                  />
                </label>
                <label className="pc-field">
                  <span>Notes (optional)</span>
                  <textarea
                    rows={3}
                    value={fundNotes}
                    onChange={(e) => setFundNotes(e.target.value)}
                    placeholder="e.g. Withdrawn from main account"
                  />
                </label>
              </div>
              <footer className="pc-modal-foot">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setFundOpen(false);
                    setEditingLedgerEntry(null);
                  }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editingLedgerEntry ? 'Save changes' : 'Add to balance'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      ) : null}

      {insufficientFundsTarget ? (() => {
        const paymentAmount = Number(insufficientFundsTarget.amount) || 0;
        const mtnCharges = parseMtnCharges(insufficientFundsTarget.mtnCharges);
        const totalRequired = insufficientFundsTarget.totalDeduction || paymentAmount + mtnCharges;
        const shortfall = Math.max(0, totalRequired - balance);
        return (
          <div
            className="pc-modal-overlay"
            role="presentation"
            onClick={() => !saving && setInsufficientFundsTarget(null)}
          >
            <div
              className="pc-modal pc-modal--warning"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="pc-insufficient-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="pc-modal-head pc-modal-head--warning">
                <span className="pc-warning-icon" aria-hidden="true">!</span>
                <div>
                  <h3 id="pc-insufficient-title">Insufficient daily expenses balance</h3>
                  <p>
                    Request #{insufficientFundsTarget.id} cannot be paid until more funds are added.
                  </p>
                </div>
              </header>
              <div className="pc-modal-body">
                <p className="pc-insufficient-lead">
                  The current balance is lower than the approved payment amount.
                  Top up the float before recording this payment.
                </p>
                <dl className="pc-insufficient-stats">
                  <div>
                    <dt>Current balance</dt>
                    <dd>{formatRwf(balance, { maximumFractionDigits: 0 })}</dd>
                  </div>
                  <div>
                    <dt>Payment required</dt>
                    <dd>{formatExpenseAmount(insufficientFundsTarget.amount, insufficientFundsTarget.currency)}</dd>
                  </div>
                  {mtnCharges > 0 ? (
                    <div>
                      <dt>MTN charges</dt>
                      <dd>{formatRwf(mtnCharges, { maximumFractionDigits: 0 })}</dd>
                    </div>
                  ) : null}
                  <div className="pc-insufficient-stats-highlight">
                    <dt>Total required</dt>
                    <dd>{formatRwf(totalRequired, { maximumFractionDigits: 0 })}</dd>
                  </div>
                  <div className="pc-insufficient-stats-highlight">
                    <dt>Additional funds needed</dt>
                    <dd>{formatRwf(shortfall, { maximumFractionDigits: 0 })}</dd>
                  </div>
                </dl>
              </div>
              <footer className="pc-modal-foot">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setInsufficientFundsTarget(null)}
                  disabled={saving}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={openTopUpForShortfall}
                  disabled={saving}
                >
                  Top up balance
                </button>
              </footer>
            </div>
          </div>
        );
      })() : null}

      {disburseTarget ? (() => {
        const paymentAmount = Number(disburseTarget.amount) || 0;
        const mtnCharges = parseMtnCharges(disburseMtnCharges);
        const totalDeduction = paymentAmount + mtnCharges;
        return (
        <div className="pc-modal-overlay" role="presentation" onClick={() => !saving && setDisburseTarget(null)}>
          <div className="pc-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="pc-modal-head">
              <h3>Record payment from daily expenses</h3>
              <p>
                Request #{disburseTarget.id} · {disburseTarget.staffName || 'Staff'}
                {' · '}
                {formatExpenseAmount(disburseTarget.amount, disburseTarget.currency)}
              </p>
            </header>
            <div className="pc-modal-body">
              <p className="pc-disburse-summary">
                Payment amount:{' '}
                <strong>{formatExpenseAmount(disburseTarget.amount, disburseTarget.currency)}</strong>
                {mtnCharges > 0 ? (
                  <>
                    {' · '}MTN charges: <strong>{formatRwf(mtnCharges, { maximumFractionDigits: 0 })}</strong>
                  </>
                ) : null}
              </p>
              <p className="pc-disburse-summary">
                Total deducted from daily expenses:{' '}
                <strong>{formatRwf(totalDeduction, { maximumFractionDigits: 0 })}</strong>
              </p>
              <p className="pc-disburse-balance">
                Balance after payment:{' '}
                <strong>
                  {formatRwf(balance - totalDeduction, { maximumFractionDigits: 0 })}
                </strong>
              </p>
              {balance < totalDeduction ? (
                <p className="pc-disburse-warning">
                  Current balance is too low. Close this dialog and top up first.
                </p>
              ) : null}
              <label className="pc-field">
                <span>Paid to <span className="pc-field-required">*</span></span>
                <input
                  type="text"
                  value={disbursePaidTo}
                  onChange={(e) => setDisbursePaidTo(e.target.value)}
                  placeholder="e.g. Nakumatt supermarket, John Doe"
                  maxLength={200}
                  required
                />
              </label>
              <label className="pc-field">
                <span>MTN MoMo code</span>
                <input
                  type="text"
                  value={disburseMomoCode}
                  onChange={(e) => setDisburseMomoCode(e.target.value)}
                  placeholder="Merchant or payment code used"
                  maxLength={64}
                />
              </label>
              <label className="pc-field">
                <span>MTN transaction charges (Rwf)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={disburseMtnCharges}
                  onChange={(e) => setDisburseMtnCharges(e.target.value)}
                  placeholder="0"
                />
              </label>
              <label className="pc-field">
                <span>Notes (optional)</span>
                <textarea
                  rows={3}
                  value={disburseNotes}
                  onChange={(e) => setDisburseNotes(e.target.value)}
                  placeholder="Any extra payment details"
                />
              </label>
            </div>
            <footer className="pc-modal-foot">
              <button type="button" className="btn-secondary" onClick={() => setDisburseTarget(null)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={onDisburseConfirm}
                disabled={saving || balance < totalDeduction}
              >
                {saving ? 'Recording…' : 'Confirm payment'}
              </button>
            </footer>
          </div>
        </div>
        );
      })() : null}

      {spendingOpen ? (
        <div
          className="pc-modal-overlay"
          role="presentation"
          onClick={() => {
            if (!saving) {
              setSpendingOpen(false);
              setEditingLedgerEntry(null);
            }
          }}
        >
          <div
            className="pc-modal pc-modal--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pc-spending-title"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="pc-modal-head">
              <h3 id="pc-spending-title">{editingLedgerEntry ? 'Edit spending' : 'Record daily spending'}</h3>
              <p>
                {editingLedgerEntry
                  ? 'Update this direct spending ledger entry.'
                  : 'Log what was purchased directly from the daily expenses float.'}
              </p>
            </header>
            <form onSubmit={onSpendingSubmit}>
              <div className="pc-modal-body">
                <label className="pc-field">
                  <span>Purchase date</span>
                  <input
                    type="date"
                    value={spendingForm.spendingDate}
                    onChange={(e) => setSpendingField('spendingDate', e.target.value)}
                    required
                  />
                </label>

                <div className="pc-spending-items">
                  <div className="pc-spending-items-head">
                    <span className="pc-spending-items-label">Line items</span>
                    <button type="button" className="pc-spending-add-btn" onClick={addSpendingLine} disabled={saving}>
                      Add line
                    </button>
                  </div>
                  <div className="pc-spending-table-wrap">
                    <table className="pc-spending-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Item</th>
                          <th>Amount (Rwf)</th>
                          <th aria-label="Remove" />
                        </tr>
                      </thead>
                      <tbody>
                        {spendingForm.items.map((line, index) => (
                          <tr key={`spending-line-${index}`}>
                            <td>{index + 1}</td>
                            <td>
                              <input
                                value={line.label}
                                onChange={(e) => setSpendingLineField(index, 'label', e.target.value)}
                                placeholder="e.g. Water, Milk, Pens"
                                maxLength={200}
                                required
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={line.amount}
                                onChange={(e) => setSpendingLineField(index, 'amount', e.target.value)}
                                required
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="pc-spending-remove-btn"
                                onClick={() => removeSpendingLine(index)}
                                disabled={spendingForm.items.length <= 1 || saving}
                                aria-label="Remove line"
                              >
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2} className="pc-spending-total-label">
                            <strong>Subtotal</strong>
                          </td>
                          <td colSpan={2} className="pc-spending-total-value">
                            <strong>{formatRwf(spendingLineTotal, { maximumFractionDigits: 0 })}</strong>
                          </td>
                        </tr>
                        {spendingMtnCharges > 0 ? (
                          <tr>
                            <td colSpan={2} className="pc-spending-total-label">
                              MTN charges
                            </td>
                            <td colSpan={2} className="pc-spending-total-value">
                              {formatRwf(spendingMtnCharges, { maximumFractionDigits: 0 })}
                            </td>
                          </tr>
                        ) : null}
                        <tr>
                          <td colSpan={2} className="pc-spending-total-label">
                            <strong>Total deducted</strong>
                          </td>
                          <td colSpan={2} className="pc-spending-total-value">
                            <strong>{formatRwf(spendingGrandTotal, { maximumFractionDigits: 0 })}</strong>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                <label className="pc-field">
                  <span>Paid to <span className="pc-field-required">*</span></span>
                  <input
                    type="text"
                    value={spendingForm.paidTo}
                    onChange={(e) => setSpendingField('paidTo', e.target.value)}
                    placeholder="e.g. Simba supermarket, fuel station"
                    maxLength={200}
                    required
                  />
                </label>

                <label className="pc-field">
                  <span>MTN MoMo code</span>
                  <input
                    type="text"
                    value={spendingForm.momoCode}
                    onChange={(e) => setSpendingField('momoCode', e.target.value)}
                    placeholder="Merchant or payment code if paid by mobile money"
                    maxLength={64}
                  />
                </label>

                <label className="pc-field">
                  <span>MTN transaction charges (Rwf)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={spendingForm.mtnCharges}
                    onChange={(e) => setSpendingField('mtnCharges', e.target.value)}
                    placeholder="Mobile money transaction fee, if any"
                  />
                </label>

                <label className="pc-field">
                  <span>Description</span>
                  <textarea
                    rows={2}
                    value={spendingForm.description}
                    onChange={(e) => setSpendingField('description', e.target.value)}
                    maxLength={500}
                    placeholder="Briefly describe the purchase…"
                  />
                </label>
                <label className="pc-field">
                  <span>Notes (optional)</span>
                  <textarea
                    rows={2}
                    value={spendingForm.notes}
                    onChange={(e) => setSpendingField('notes', e.target.value)}
                    maxLength={500}
                    placeholder="Internal note for finance records"
                  />
                </label>
                <p className="pc-spending-balance-hint">
                  Current balance: <strong>{formatRwf(balance, { maximumFractionDigits: 0 })}</strong>
                  {spendingGrandTotal > 0 ? (
                    <>
                      {' · '}After this spending:{' '}
                      <strong>{formatRwf(balance - spendingGrandTotal, { maximumFractionDigits: 0 })}</strong>
                    </>
                  ) : null}
                </p>
                {spendingError ? <p className="pc-modal-error">{spendingError}</p> : null}
              </div>
              <footer className="pc-modal-foot">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSpendingOpen(false);
                    setEditingLedgerEntry(null);
                  }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving || spendingGrandTotal <= 0}>
                  {saving ? 'Saving…' : editingLedgerEntry ? 'Save changes' : 'Record spending'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      ) : null}

      {spendingShortfall ? (() => {
        const total = spendingShortfall.total || 0;
        const shortfall = Math.max(0, total - balance);
        return (
          <div
            className="pc-modal-overlay"
            role="presentation"
            onClick={() => !saving && setSpendingShortfall(null)}
          >
            <div
              className="pc-modal pc-modal--warning"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="pc-spending-shortfall-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="pc-modal-head pc-modal-head--warning">
                <span className="pc-warning-icon" aria-hidden="true">!</span>
                <div>
                  <h3 id="pc-spending-shortfall-title">Insufficient daily expenses balance</h3>
                  <p>Top up the float before recording this spending.</p>
                </div>
              </header>
              <div className="pc-modal-body">
                <dl className="pc-insufficient-stats">
                  <div>
                    <dt>Current balance</dt>
                    <dd>{formatRwf(balance, { maximumFractionDigits: 0 })}</dd>
                  </div>
                  <div>
                    <dt>Spending total</dt>
                    <dd>{formatRwf(total, { maximumFractionDigits: 0 })}</dd>
                  </div>
                  {spendingShortfall.payload?.mtnCharges ? (
                    <div>
                      <dt>Includes MTN charges</dt>
                      <dd>{formatRwf(spendingShortfall.payload.mtnCharges, { maximumFractionDigits: 0 })}</dd>
                    </div>
                  ) : null}
                  <div className="pc-insufficient-stats-highlight">
                    <dt>Additional funds needed</dt>
                    <dd>{formatRwf(shortfall, { maximumFractionDigits: 0 })}</dd>
                  </div>
                </dl>
              </div>
              <footer className="pc-modal-foot">
                <button type="button" className="btn-secondary" onClick={() => setSpendingShortfall(null)} disabled={saving}>
                  Close
                </button>
                <button type="button" className="btn-primary" onClick={openTopUpForSpendingShortfall} disabled={saving}>
                  Top up balance
                </button>
              </footer>
            </div>
          </div>
        );
      })() : null}

      {queueDetail ? (() => {
        const items = Array.isArray(queueDetail.items) ? queueDetail.items : [];
        const approvedAt = queueDetail.exsecApprovedAt || queueDetail.financeApprovedAt;
        return (
          <div className="pc-modal-overlay" role="presentation" onClick={() => setQueueDetail(null)}>
            <div className="pc-modal pc-modal--wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <header className="pc-modal-head">
                <div className="pc-ledger-detail-head">
                  <span className="pc-category-pill pc-category-pill--lg">
                    {categoryLabel(queueDetail.category)}
                  </span>
                  <h3>Request #{queueDetail.id}</h3>
                </div>
                <p className="pc-ledger-detail-amount pc-ledger-detail-amount--out">
                  {formatExpenseAmount(queueDetail.amount, queueDetail.currency)}
                </p>
              </header>
              <div className="pc-modal-body">
                <dl className="pc-ledger-detail-meta">
                  <div>
                    <dt>Requester</dt>
                    <dd>{queueDetail.staffName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Expense date</dt>
                    <dd>{formatDateShort(queueDetail.expenseDate)}</dd>
                  </div>
                  <div>
                    <dt>Approved</dt>
                    <dd>{formatDateShort(approvedAt)}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{String(queueDetail.status || 'APPROVED').replace(/_/g, ' ')}</dd>
                  </div>
                  {queueDetail.financeApproverName ? (
                    <div>
                      <dt>Finance approver</dt>
                      <dd>{queueDetail.financeApproverName}</dd>
                    </div>
                  ) : null}
                  {queueDetail.exsecApproverName ? (
                    <div>
                      <dt>{ES_LABEL} approver</dt>
                      <dd>{queueDetail.exsecApproverName}</dd>
                    </div>
                  ) : null}
                </dl>

                {queueDetail.description ? (
                  <div className="pc-ledger-detail-block">
                    <span className="pc-ledger-detail-label">Description</span>
                    <p className="pc-ledger-detail-desc">{queueDetail.description}</p>
                  </div>
                ) : null}

                {items.length > 0 ? (
                  <div className="pc-ledger-detail-block">
                    <span className="pc-ledger-detail-label">Line items</span>
                    <div className="pc-spending-table-wrap">
                      <table className="pc-spending-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Item</th>
                            <th>Amount (Rwf)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item, index) => (
                            <tr key={`queue-item-${index}`}>
                              <td>{index + 1}</td>
                              <td>{item.label}</td>
                              <td className="pc-cell-amount">{formatRwf(item.amount, { maximumFractionDigits: 0 })}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan={2} className="pc-spending-total-label"><strong>Total</strong></td>
                            <td className="pc-spending-total-value">
                              <strong>{formatExpenseAmount(queueDetail.amount, queueDetail.currency)}</strong>
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
              <footer className="pc-modal-foot pc-modal-foot--split">
                <button type="button" className="btn-secondary" onClick={() => setQueueDetail(null)}>
                  Close
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={saving}
                  onClick={() => {
                    setQueueDetail(null);
                    tryRecordPayment(queueDetail);
                  }}
                >
                  Record payment
                </button>
              </footer>
            </div>
          </div>
        );
      })() : null}

      {ledgerDetail ? (() => {
        const kind = ledgerEntryKind(ledgerDetail);
        const isFunding = ledgerDetail.entryType === 'FUNDING';
        const items = Array.isArray(ledgerDetail.items) ? ledgerDetail.items : [];
        const mtnCharges = entryMtnCharges(ledgerDetail);
        const itemsSubtotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        const primaryAmount = items.length > 0 ? itemsSubtotal : Math.max(0, (Number(ledgerDetail.amount) || 0) - mtnCharges);
        return (
        <div className="pc-modal-overlay" role="presentation" onClick={() => setLedgerDetail(null)}>
          <div className="pc-modal pc-modal--wide" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="pc-modal-head">
              <div className="pc-ledger-detail-head">
                <span className={`pc-entry-pill pc-entry-pill--${kind.key}`}>{kind.label}</span>
                <h3>Ledger entry details</h3>
              </div>
              <p className={`pc-ledger-detail-amount${isFunding ? ' pc-ledger-detail-amount--in' : ' pc-ledger-detail-amount--out'}`}>
                {isFunding ? '+' : '−'}
                {formatRwf(ledgerDetail.amount, { maximumFractionDigits: 0 })}
              </p>
            </header>
            <div className="pc-modal-body">
              <dl className="pc-ledger-detail-meta">
                <div>
                  <dt>Recorded</dt>
                  <dd>{formatDateTime(ledgerDetail.createdAt)}</dd>
                </div>
                <div>
                  <dt>Recorded by</dt>
                  <dd>{ledgerDetail.createdByName || '—'}</dd>
                </div>
                <div>
                  <dt>Balance after</dt>
                  <dd>{formatRwf(ledgerDetail.balanceAfter, { maximumFractionDigits: 0 })}</dd>
                </div>
                {ledgerDetail.spendingDate ? (
                  <div>
                    <dt>Purchase date</dt>
                    <dd>{formatDateShort(ledgerDetail.spendingDate)}</dd>
                  </div>
                ) : null}
                {ledgerDetail.expenseId ? (
                  <div>
                    <dt>Expense request</dt>
                    <dd>
                      #{ledgerDetail.expenseId}
                      {ledgerDetail.expenseStaffName ? ` · ${ledgerDetail.expenseStaffName}` : ''}
                    </dd>
                  </div>
                ) : null}
                {ledgerDetail.paidTo ? (
                  <div>
                    <dt>Paid to</dt>
                    <dd>{ledgerDetail.paidTo}</dd>
                  </div>
                ) : null}
                {ledgerDetail.momoCode ? (
                  <div>
                    <dt>MTN MoMo code</dt>
                    <dd>{ledgerDetail.momoCode}</dd>
                  </div>
                ) : null}
                {mtnCharges > 0 ? (
                  <div>
                    <dt>MTN charges</dt>
                    <dd>{formatRwf(mtnCharges, { maximumFractionDigits: 0 })}</dd>
                  </div>
                ) : null}
                {ledgerDetail.category ? (
                  <div>
                    <dt>Category</dt>
                    <dd>{categoryLabel(ledgerDetail.category)}</dd>
                  </div>
                ) : null}
              </dl>

              {ledgerDetail.description ? (
                <div className="pc-ledger-detail-block">
                  <span className="pc-ledger-detail-label">Description</span>
                  <p className="pc-ledger-detail-desc">{ledgerDetail.description}</p>
                </div>
              ) : null}

              {items.length > 0 ? (
                <div className="pc-ledger-detail-block">
                  <span className="pc-ledger-detail-label">Line items</span>
                  <div className="pc-spending-table-wrap">
                    <table className="pc-spending-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Item</th>
                          <th>Amount (Rwf)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item, index) => (
                          <tr key={`detail-${index}`}>
                            <td>{index + 1}</td>
                            <td>{item.label}</td>
                            <td className="pc-cell-amount">{formatRwf(item.amount, { maximumFractionDigits: 0 })}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2} className="pc-spending-total-label"><strong>Subtotal</strong></td>
                          <td className="pc-spending-total-value">
                            <strong>{formatRwf(itemsSubtotal, { maximumFractionDigits: 0 })}</strong>
                          </td>
                        </tr>
                        {mtnCharges > 0 ? (
                          <tr>
                            <td colSpan={2} className="pc-spending-total-label">MTN charges</td>
                            <td className="pc-spending-total-value">
                              {formatRwf(mtnCharges, { maximumFractionDigits: 0 })}
                            </td>
                          </tr>
                        ) : null}
                        <tr>
                          <td colSpan={2} className="pc-spending-total-label"><strong>Total deducted</strong></td>
                          <td className="pc-spending-total-value">
                            <strong>{formatRwf(ledgerDetail.amount, { maximumFractionDigits: 0 })}</strong>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ) : !isFunding && (ledgerDetail.expenseId || mtnCharges > 0) ? (
                <div className="pc-ledger-detail-block">
                  <span className="pc-ledger-detail-label">Amount breakdown</span>
                  <dl className="pc-ledger-detail-breakdown">
                    <div>
                      <dt>{ledgerDetail.expenseId ? 'Payment' : 'Spending'}</dt>
                      <dd>{formatRwf(primaryAmount, { maximumFractionDigits: 0 })}</dd>
                    </div>
                    {mtnCharges > 0 ? (
                      <div>
                        <dt>MTN charges</dt>
                        <dd>{formatRwf(mtnCharges, { maximumFractionDigits: 0 })}</dd>
                      </div>
                    ) : null}
                    <div>
                      <dt>Total deducted</dt>
                      <dd>{formatRwf(ledgerDetail.amount, { maximumFractionDigits: 0 })}</dd>
                    </div>
                  </dl>
                </div>
              ) : null}
            </div>
            <footer className="pc-modal-foot">
              <button type="button" className="btn-secondary" onClick={() => setLedgerDetail(null)}>
                Close
              </button>
              <button
                type="button"
                className="pc-ledger-edit-btn"
                disabled={saving}
                onClick={() => openLedgerEdit(ledgerDetail)}
              >
                Edit
              </button>
              <button
                type="button"
                className="pc-ledger-delete-btn"
                disabled={saving}
                onClick={() => onDeleteLedgerEntry(ledgerDetail)}
              >
                Delete
              </button>
            </footer>
          </div>
        </div>
        );
      })() : null}

      {ledgerPaymentEdit ? (() => {
        const entry = ledgerPaymentEdit.entry;
        const paymentAmount = Math.max(0, (Number(entry.amount) || 0) - parseMtnCharges(ledgerPaymentEdit.mtnCharges));
        const mtnCharges = parseMtnCharges(ledgerPaymentEdit.mtnCharges);
        const totalDeduction = paymentAmount + mtnCharges;
        return (
          <div
            className="pc-modal-overlay"
            role="presentation"
            onClick={() => !saving && setLedgerPaymentEdit(null)}
          >
            <div className="pc-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
              <header className="pc-modal-head">
                <h3>Edit payment</h3>
                <p>Update payee, MoMo code, or charges for expense request #{entry.expenseId}.</p>
              </header>
              <div className="pc-modal-body">
                <p className="pc-disburse-summary">
                  Payment amount: <strong>{formatRwf(paymentAmount, { maximumFractionDigits: 0 })}</strong>
                </p>
                <label className="pc-field">
                  <span>Paid to <span className="pc-field-required">*</span></span>
                  <input
                    type="text"
                    value={ledgerPaymentEdit.paidTo}
                    onChange={(e) => setLedgerPaymentEdit((prev) => ({ ...prev, paidTo: e.target.value }))}
                    placeholder="Who received the payment"
                    maxLength={200}
                    required
                  />
                </label>
                <label className="pc-field">
                  <span>MTN MoMo code</span>
                  <input
                    type="text"
                    value={ledgerPaymentEdit.momoCode}
                    onChange={(e) => setLedgerPaymentEdit((prev) => ({ ...prev, momoCode: e.target.value }))}
                    placeholder="Merchant or payment code"
                    maxLength={64}
                  />
                </label>
                <label className="pc-field">
                  <span>MTN transaction charges (Rwf)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={ledgerPaymentEdit.mtnCharges}
                    onChange={(e) => setLedgerPaymentEdit((prev) => ({ ...prev, mtnCharges: e.target.value }))}
                    placeholder="0"
                  />
                </label>
                <label className="pc-field">
                  <span>Notes (optional)</span>
                  <textarea
                    rows={3}
                    value={ledgerPaymentEdit.notes}
                    onChange={(e) => setLedgerPaymentEdit((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Any extra payment details"
                  />
                </label>
                <p className="pc-spending-balance-hint">
                  Total deducted: <strong>{formatRwf(totalDeduction, { maximumFractionDigits: 0 })}</strong>
                </p>
              </div>
              <footer className="pc-modal-foot">
                <button type="button" className="btn-secondary" onClick={() => setLedgerPaymentEdit(null)} disabled={saving}>
                  Cancel
                </button>
                <button type="button" className="btn-primary" onClick={onLedgerPaymentEditConfirm} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </footer>
            </div>
          </div>
        );
      })() : null}
    </main>
  );
}
