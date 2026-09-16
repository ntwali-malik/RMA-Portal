import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { findAllUsers, getCurrentUser, ApiError } from '../services/userService';
import {
  createExpense,
  chairmanReviewExpense,
  exsecReviewExpense,
  financeReviewExpense,
  deleteExpense,
  downloadExpenseAttachment,
  listExpenses,
  updateExpense,
} from '../services/expenseService';
import { listActiveEmployees } from '../services/employeeService';
import { getPettyCashWallet, listPettyCashLedger } from '../services/pettyCashService';
import { getCurrentRole, parseJwtPayload } from '../auth/authSession';
import { getStoredToken } from '../auth/authStorage';
import { ES_LABEL, formatExpenseStatusLabel, formatRoleLabel } from '../utils/roleLabels';
import { requiresChairmanApproval } from '../utils/expenseApproval';
import { formatExpenseAmount, formatRwf, normalizeCurrencyCode } from '../utils/currencyFormat';
import { canPrintExpenseProof, exportExpenseProofPdf } from '../utils/expenseProofPdf';
import { buildDailyExpensesReportPdfBlob } from '../utils/dailyExpensesReportPdf';
import './expensesPage.css';

const CATEGORIES = [
  'TRANSPORT',
  'INTERNET',
  'UTILITIES',
  'MAINTENANCE',
  'SALARY',
  'PETTY_CASH',
  'FUND',
  'OTHER',
];

/** Only finance (and admin) may submit these categories. */
const FINANCE_ONLY_CATEGORIES = new Set(['SALARY', 'PETTY_CASH', 'FUND']);

/** Single lump-sum expenses — no line-items table in the form. */
const SIMPLE_CATEGORIES = new Set(['TRANSPORT', 'INTERNET', 'UTILITIES', 'PETTY_CASH', 'FUND']);

function isSimpleCategory(category) {
  return SIMPLE_CATEGORIES.has(category);
}

function categoryLabel(category) {
  if (category === 'PETTY_CASH') return 'Petty Cash';
  if (category === 'FUND') return 'Fund';
  return String(category || '').replace(/_/g, ' ');
}

function isPettyCashCategory(category) {
  return category === 'PETTY_CASH';
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function emptyLine() {
  return { label: '', amount: '', employeeId: '', salaryAmount: '', transportAmount: '', communicationAmount: '' };
}

function salaryLineTotal(line) {
  const salary = Number(line.salaryAmount);
  const transport = Number(line.transportAmount);
  const comm = Number(line.communicationAmount);
  const s = Number.isFinite(salary) ? salary : 0;
  const t = Number.isFinite(transport) ? transport : 0;
  const c = Number.isFinite(comm) ? comm : 0;
  return s + t + c;
}

const emptyForm = {
  expenseDate: new Date().toISOString().slice(0, 10),
  category: 'TRANSPORT',
  description: '',
  staffId: '',
  items: [emptyLine()],
  reportDateFrom: '',
  reportDateTo: '',
  attachmentFile: null,
};

function linesFromExpense(expense) {
  const items = Array.isArray(expense?.items) ? expense.items : [];
  if (items.length === 0) {
    return [
      {
        label: expense?.description || expense?.category || 'Expense',
        amount: expense?.amount != null ? String(expense.amount) : '',
        employeeId: '',
      },
    ];
  }
  return items.map((item) => {
    const comm = item.communicationAmount != null ? Number(item.communicationAmount) : 0;
    const transport = item.transportAmount != null ? Number(item.transportAmount) : 0;
    const total = item.amount != null ? Number(item.amount) : 0;
    const salary = Number.isFinite(total) ? total - comm - transport : total;
    return {
      label: item.label || '',
      amount: item.amount != null ? String(item.amount) : '',
      employeeId: item.employeeId != null ? String(item.employeeId) : '',
      salaryAmount: Number.isFinite(salary) && salary > 0 ? String(salary) : (item.amount != null ? String(item.amount) : ''),
      transportAmount: transport > 0 ? String(transport) : '',
      communicationAmount: comm > 0 ? String(comm) : '',
    };
  });
}

function itemsForForm(category, lines) {
  if (!isSimpleCategory(category)) {
    return lines.length > 0 ? lines : [emptyLine()];
  }
  const amount = lines.reduce((sum, line) => {
    const n = Number(line.amount);
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);
  return [{ label: '', amount: amount > 0 ? String(amount) : lines[0]?.amount || '', employeeId: '' }];
}

async function buildExpensePayload(form, currentUserId, attachmentFile) {
  let items;

  if (isSimpleCategory(form.category)) {
    const amount = Number(form.items[0]?.amount);
    const description = form.description.trim();
    const label = description || categoryLabel(form.category);
    if (Number.isFinite(amount) && amount > 0 && label) {
      items = [{ label, amount }];
    } else {
      items = [];
    }
  } else {
    items = form.items
      .map((line) => {
        const amount = form.category === 'SALARY' ? salaryLineTotal(line) : Number(line.amount);
        const base = {
          label: String(line.label || '').trim(),
          amount,
          ...(line.employeeId ? { employeeId: Number(line.employeeId) } : {}),
        };
        if (form.category === 'SALARY') {
          base.communicationAmount = Number(line.communicationAmount) || 0;
          base.transportAmount = Number(line.transportAmount) || 0;
        }
        return base;
      })
      .filter((line) => line.label && Number.isFinite(line.amount) && line.amount > 0);
  }

  const payload = {
    expenseDate: form.expenseDate,
    category: form.category,
    description: form.description.trim(),
    items,
    staffId: form.staffId ? Number(form.staffId) : (Number.isFinite(currentUserId) ? currentUserId : null),
  };

  if (attachmentFile) {
    payload.attachmentFileName = attachmentFile.name;
    payload.attachmentContentType = attachmentFile.type || 'application/pdf';
    payload.attachmentBase64 = await fileToBase64(attachmentFile);
  }

  return payload;
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You are not allowed to do this expense action.';
    return (typeof error.body === 'string' && error.body) || error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function fullName(user) {
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || `User #${user.id}`;
}

function formatStatusLabel(status) {
  return formatExpenseStatusLabel(status) || 'Pending';
}

function formatDateShort(input) {
  if (!input) return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return String(input).slice(0, 10);
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: '2-digit' });
}

const APPROVAL_STEP_STATUS_LABEL = {
  done: 'Completed',
  pending: 'In progress',
  idle: 'Upcoming',
  rejected: 'Declined',
};

export default function ExpensesPage({ embedded = false }) {
  const [searchParams] = useSearchParams();
  const currentRole = getCurrentRole();
  const isAdmin = currentRole === 'ADMIN';
  const isFinanceUser = currentRole === 'FINANCE';
  const isExsecUser = currentRole === 'EXSEC';
  const isOpMgrUser = currentRole === 'OPMGR';
  const canCreateOrEdit = currentRole === 'STAFF' || currentRole === 'FINANCE' || isExsecUser || isOpMgrUser || isAdmin;
  const canFinance = currentRole === 'FINANCE' || isAdmin;
  const canExsec = currentRole === 'EXSEC' || isAdmin;
  const canChairman = currentRole === 'CHAIRMAN' || isAdmin;
  const isChairmanUser = currentRole === 'CHAIRMAN' && !isAdmin;

  function canEditOwnExpense(row) {
    if (!canCreateOrEdit || !row) return false;
    if (row.status === 'APPROVED' || row.status === 'REJECTED') return false;
    if (isAdmin) return true;
    const isOwner = Number(row.staffId) === currentUserId;
    if ((currentRole === 'STAFF' || isExsecUser || isOpMgrUser) && isOwner) {
      return row.status === 'PENDING_FINANCE';
    }
    if (isFinanceUser && isOwner) {
      return row.status === 'PENDING_EXSEC';
    }
    return false;
  }

  function canDeleteOwnExpense(row) {
    if (!canCreateOrEdit || !row) return false;
    if (isAdmin) return true;
    const isOwner = Number(row.staffId) === currentUserId;
    if ((currentRole === 'STAFF' || isExsecUser || isOpMgrUser) && isOwner) {
      return row.status === 'PENDING_FINANCE';
    }
    if (isFinanceUser && isOwner) {
      return row.status === 'PENDING_EXSEC';
    }
    return false;
  }

  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [currentUserName, setCurrentUserName] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl) return fromUrl;
    return getCurrentRole() === 'CHAIRMAN' ? 'PENDING_CHAIRMAN' : '';
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionTarget, setActionTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null); // { row, type: 'finance' | 'exsec' | 'chairman' }
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [viewTarget, setViewTarget] = useState(null);
  const [loadingPayroll, setLoadingPayroll] = useState(false);
  const [exportingProofId, setExportingProofId] = useState(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [downloadingAttachmentId, setDownloadingAttachmentId] = useState(null);
  const authPayload = useMemo(() => parseJwtPayload(getStoredToken()), []);
  const currentUserId = Number(authPayload?.sub);
  const currentUserEmail = typeof authPayload?.email === 'string' ? authPayload.email : '';

  const categoryOptions = useMemo(() => {
    if (isFinanceUser || isAdmin) return CATEGORIES;
    return CATEGORIES.filter((c) => !FINANCE_ONLY_CATEGORIES.has(c));
  }, [isAdmin, isFinanceUser]);

  const fetchPageData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [listExpenses(), getCurrentUser().catch(() => null)];
      if (isAdmin) {
        requests.push(findAllUsers());
      }
      const [expenseData, meData, usersData] = await Promise.all(requests);
      setRows(Array.isArray(expenseData) ? expenseData : []);
      const fetchedName = meData?.user ? fullName(meData.user) : '';
      setCurrentUserName(fetchedName);
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (e) {
      setError(normalizeError(e));
      setRows([]);
      setUsers([]);
      setCurrentUserName('');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchPageData();
  }, [fetchPageData]);

  useEffect(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl) setStatusFilter(fromUrl);
  }, [searchParams]);

  const userOptions = useMemo(
    () => users.map((u) => ({ id: u.id, label: fullName(u), email: u.email })),
    [users]
  );
  const currentUserLabel = useMemo(() => {
    if (Number.isFinite(currentUserId)) {
      const match = userOptions.find((u) => Number(u.id) === currentUserId);
      if (match) return match.label;
    }
    if (currentUserName) return currentUserName;
    const tokenName = `${authPayload?.firstName || ''} ${authPayload?.lastName || ''}`.trim();
    if (tokenName) return tokenName;
    if (currentUserEmail) return currentUserEmail;
    return 'Current logged in user';
  }, [authPayload?.firstName, authPayload?.lastName, currentUserEmail, currentUserId, currentUserName, userOptions]);

  function openCreateModal() {
    if (!canCreateOrEdit) return;
    setEditing(null);
    setForm({
      ...emptyForm,
      expenseDate: new Date().toISOString().slice(0, 10),
      staffId: Number.isFinite(currentUserId) ? String(currentUserId) : '',
      items: [emptyLine()],
    });
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(expense) {
    if (!canCreateOrEdit) return;
    setEditing(expense);
    setForm({
      expenseDate: expense.expenseDate || '',
      category: expense.category || 'TRANSPORT',
      description: expense.description || '',
      staffId: expense.staffId != null ? String(expense.staffId) : '',
      items: itemsForForm(expense.category || 'TRANSPORT', linesFromExpense(expense)),
      reportDateFrom: '',
      reportDateTo: '',
      attachmentFile: null,
    });
    setError('');
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  const isSimpleForm = isSimpleCategory(form.category);
  const isPettyCashForm = isPettyCashCategory(form.category);

  async function generatePettyCashReport() {
    setGeneratingReport(true);
    setError('');
    try {
      const [wallet, ledger] = await Promise.all([getPettyCashWallet(), listPettyCashLedger()]);
      const blob = await buildDailyExpensesReportPdfBlob({
        wallet,
        ledger,
        dateFrom: form.reportDateFrom,
        dateTo: form.reportDateTo,
        preparerName: currentUserLabel,
      });
      const datePart = form.reportDateTo || form.reportDateFrom || new Date().toISOString().slice(0, 10);
      const file = new File([blob], `RMA_Daily_Expenses_Report_${datePart}.pdf`, { type: 'application/pdf' });
      setForm((prev) => ({ ...prev, attachmentFile: file }));
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setGeneratingReport(false);
    }
  }

  function onAttachmentPick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type && file.type !== 'application/pdf') {
      setError('Please attach a PDF report.');
      return;
    }
    setForm((prev) => ({ ...prev, attachmentFile: file }));
    setError('');
    e.target.value = '';
  }

  async function handleDownloadAttachment(expense) {
    if (!expense?.id) return;
    setDownloadingAttachmentId(expense.id);
    setError('');
    try {
      await downloadExpenseAttachment(expense.id, expense.attachmentFileName || 'daily-expenses-report.pdf');
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setDownloadingAttachmentId(null);
    }
  }

  const lineTotal = useMemo(
    () =>
      form.items.reduce((sum, line) => {
        const n = form.category === 'SALARY' ? salaryLineTotal(line) : Number(line.amount);
        return sum + (Number.isFinite(n) ? n : 0);
      }, 0),
    [form.category, form.items]
  );

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => {
      if (name !== 'category') {
        return { ...prev, [name]: value };
      }
      const next = { ...prev, category: value };
      const wasSimple = isSimpleCategory(prev.category);
      const nowSimple = isSimpleCategory(value);
      if (value === 'SALARY') {
        return next;
      }
      if (value === 'PETTY_CASH') {
        return {
          ...next,
          description: prev.description || 'Petty cash float replenishment',
          attachmentFile: null,
        };
      }
      if (wasSimple !== nowSimple) {
        return { ...next, items: itemsForForm(value, prev.items) };
      }
      return next;
    });
  }

  async function loadPayrollLines() {
    setLoadingPayroll(true);
    setError('');
    try {
      const employees = await listActiveEmployees();
      const list = Array.isArray(employees) ? employees : [];
      if (list.length === 0) {
        setError('No active employees available to pre-fill salary lines.');
        return;
      }
      setForm((prev) => ({
        ...prev,
        category: 'SALARY',
        description: prev.description || `Salaries — ${prev.expenseDate?.slice(0, 7) || 'period'}`,
        items: list.map((emp) => {
          const salary = emp.defaultSalary != null ? String(emp.defaultSalary) : '';
          const transport = emp.defaultTransport != null ? String(emp.defaultTransport) : '';
          const communication = emp.defaultCommunication != null ? String(emp.defaultCommunication) : '';
          const total = salaryLineTotal({
            salaryAmount: salary,
            transportAmount: transport,
            communicationAmount: communication,
          });
          return {
            label: emp.fullName || '',
            employeeId: String(emp.id),
            salaryAmount: salary,
            transportAmount: transport,
            communicationAmount: communication,
            amount: total > 0 ? String(total) : salary,
          };
        }),
      }));
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setLoadingPayroll(false);
    }
  }

  function setLineField(index, field, value) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, [field]: value };
        if (prev.category === 'SALARY' && (field === 'salaryAmount' || field === 'transportAmount' || field === 'communicationAmount')) {
          next.amount = String(salaryLineTotal(next));
        }
        return next;
      }),
    }));
  }

  function addLine() {
    setForm((prev) => ({ ...prev, items: [...prev.items, emptyLine()] }));
  }

  function removeLine(index) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.length <= 1 ? prev.items : prev.items.filter((_, i) => i !== index),
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (isPettyCashForm && (isFinanceUser || isAdmin) && !form.attachmentFile && !editing?.hasAttachment) {
        setError('Attach the completed daily expenses report before submitting a petty cash request.');
        setSaving(false);
        return;
      }

      const payload = await buildExpensePayload(form, currentUserId, form.attachmentFile);
      if (payload.items.length === 0) {
        setError(
          isSimpleCategory(form.category)
            ? 'Enter a description and an amount greater than zero.'
            : 'Add at least one line item with a name and amount greater than zero.'
        );
        setSaving(false);
        return;
      }

      if (editing?.id != null) {
        await updateExpense(editing.id, payload);
      } else {
        await createExpense(payload);
      }
      setIsModalOpen(false);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    try {
      await deleteExpense(row.id);
      setDeleteTarget(null);
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleFinanceReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'finance' });
      return;
    }
    setError('');
    try {
      await financeReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleExsecReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'exsec' });
      return;
    }
    setError('');
    try {
      await exsecReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function handleChairmanReview(row, approved) {
    if (!approved) {
      setRejectReason('');
      setRejectTarget({ row, type: 'chairman' });
      return;
    }
    setError('');
    try {
      await chairmanReviewExpense(row.id, { approved: true, rejectionReason: null });
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    }
  }

  async function submitRejection(e) {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    setRejecting(true);
    setError('');
    try {
      const { row, type } = rejectTarget;
      if (type === 'finance') {
        await financeReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      } else if (type === 'exsec') {
        await exsecReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      } else {
        await chairmanReviewExpense(row.id, { approved: false, rejectionReason: rejectReason.trim() });
      }
      setRejectTarget(null);
      setRejectReason('');
      await fetchPageData();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setRejecting(false);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows;
    if (statusFilter) {
      list = list.filter((r) => String(r.status || '').toUpperCase() === statusFilter);
    }
    if (!q) return list;
    return list.filter((r) =>
      [
        r.description,
        r.category,
        r.itemCount,
        r.currency,
        r.amount,
        r.status,
        r.staffName,
        r.financeApproverName,
        r.exsecApproverName,
        r.chairmanApproverName,
        r.rejectionReason,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [rows, query, statusFilter]);

  function getDisbursementBadge(row) {
    if (row.status !== 'APPROVED') {
      return { label: '—', tone: 'idle' };
    }
    if (row.paid) {
      return { label: 'Paid from daily expenses', tone: 'paid' };
    }
    return { label: 'Awaiting payment', tone: 'pending' };
  }

  async function handlePrintProof(expense) {
    if (!canPrintExpenseProof(expense)) return;
    setExportingProofId(expense.id);
    setError('');
    try {
      await exportExpenseProofPdf(expense, { preparerName: currentUserLabel });
    } catch {
      setError('Could not generate the expense PDF. Please try again.');
    } finally {
      setExportingProofId(null);
    }
  }

  function renderRowActions(row) {
    return (
      <div className="exp-row-actions">
        <button
          type="button"
          className="row-actions-btn"
          aria-label={`Actions for expense request #${row.id}`}
          onClick={() => setActionTarget(row)}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5" r="1.75" />
            <circle cx="12" cy="12" r="1.75" />
            <circle cx="12" cy="19" r="1.75" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <main className={`expenses-page${embedded ? ' expenses-embedded' : ''}`}>
      <section className="expenses-shell">
        <header className="expenses-header">
          <div className="expenses-header-info">
            {isChairmanUser ? (
              <div className="expenses-chairman-banner">
                <div className="expenses-chairman-banner-text">
                  <strong>Chairman final approval</strong>
                </div>
              </div>
            ) : null}
            <div className="expenses-header-filters">
              {isChairmanUser ? (
                <select
                  className="expenses-status-filter"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                >
                  <option value="PENDING_CHAIRMAN">Awaiting my approval</option>
                  <option value="">All statuses</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="PENDING_EXSEC">Pending {ES_LABEL}</option>
                  <option value="PENDING_FINANCE">Pending Finance</option>
                </select>
              ) : null}
              <input
                type="search"
                placeholder="Search by category, staff, status..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="expenses-header-buttons">
            {canCreateOrEdit ? (
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                New request
              </button>
            ) : null}
          </div>
        </header>

        {error ? <p className="expenses-error">{error}</p> : null}

        <section className="expenses-table-card">
          {loading ? (
            <p className="expenses-loading">Loading expense requests...</p>
          ) : (
            <div className="expenses-table-wrap">
              <table className="exp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Submitted by</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Disbursement</th>
                    <th className="exp-col-actions" aria-label="Actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="expenses-empty">No expense requests found.</td>
                    </tr>
                  ) : (
                    filtered.map((r) => {
                      const disbursementBadge = getDisbursementBadge(r);
                      const normalizedStatus = String(r.status || '').toLowerCase();
                      return (
                        <tr key={r.id} className={normalizedStatus === 'rejected' ? 'exp-row--rejected' : undefined}>
                          <td data-label="Date">{formatDateShort(r.expenseDate)}</td>
                          <td data-label="Category">{categoryLabel(r.category) || '—'}</td>
                          <td data-label="Submitted by">{r.staffName || '—'}</td>
                          <td data-label="Amount" className="exp-cell-amount">{formatExpenseAmount(r.amount, r.currency)}</td>
                          <td data-label="Status">
                            <span className={`expense-pill expense-pill--status expense-pill--status-${normalizedStatus}`}>
                              {formatStatusLabel(r.status)}
                            </span>
                          </td>
                          <td data-label="Disbursement" className="exp-col-payment">
                            <span className={`exp-payment-label exp-payment-label--${disbursementBadge.tone}`}>
                              {disbursementBadge.label}
                            </span>
                          </td>
                          <td data-label="Actions" className="expenses-actions">{renderRowActions(r)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>

      {isModalOpen && canCreateOrEdit && (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div className="emc-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>

            {/* ── Header ── */}
            <div className="emc-header">
              <div className="emc-header-icon" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="5" width="20" height="14" rx="3" />
                  <path d="M2 10h20" />
                </svg>
              </div>
              <div className="emc-header-text">
                <span className="emc-kicker">Expense Request</span>
                <h2 className="emc-title">{editing ? 'Update Expense' : 'New Expense'}</h2>
                <p className="emc-subtitle">Complete the form below to submit for approval.</p>
              </div>
              <button type="button" className="emc-close-btn" aria-label="Close modal" onClick={closeModal}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* ── Form ── */}
            <form className="emc-form" onSubmit={onSubmit}>
              <div className="emc-body">

                {/* Date + Category */}
                <div className="emc-row">
                  <div className="emc-field">
                    <label className="emc-label" htmlFor="ef-date">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
                      Expense Date
                    </label>
                    <input id="ef-date" type="date" name="expenseDate" value={form.expenseDate} onChange={onFieldChange} required className="emc-input" />
                  </div>
                  <div className="emc-field">
                    <label className="emc-label" htmlFor="ef-cat">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h6" /></svg>
                      Category
                    </label>
                    <select id="ef-cat" name="category" value={form.category} onChange={onFieldChange} className="emc-input emc-select">
                      {categoryOptions.map((c) => (
                        <option key={c} value={c}>{categoryLabel(c)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Simple amount (transport, internet, utilities) */}
                {isSimpleForm ? (
                  <div className="emc-simple-amount">
                    <div className="emc-field">
                      <label className="emc-label" htmlFor="ef-amount">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2" /></svg>
                        Amount (Rwf)
                      </label>
                      <input
                        id="ef-amount"
                        type="number"
                        min="0.01"
                        step="0.01"
                        className="emc-input"
                        value={form.items[0]?.amount ?? ''}
                        onChange={(e) => setLineField(0, 'amount', e.target.value)}
                        required
                        placeholder="Total for this expense"
                      />
                    </div>
                    <p className="emc-simple-hint">
                      No line items needed for {categoryLabel(form.category).toLowerCase()} — describe the expense below.
                    </p>
                  </div>
                ) : (
                  <div className="emc-items-section">
                    <div className="emc-items-header">
                      <span className="emc-label">Line items</span>
                      <div className="emc-items-header-actions">
                        {form.category === 'SALARY' ? (
                          <button
                            type="button"
                            className="emc-items-load-btn"
                            onClick={loadPayrollLines}
                            disabled={loadingPayroll || saving}
                          >
                            {loadingPayroll ? 'Loading…' : 'Load employees'}
                          </button>
                        ) : null}
                        <button type="button" className="emc-items-add-btn" onClick={addLine} disabled={saving}>
                          Add line
                        </button>
                      </div>
                    </div>
                    <div className={`emc-items-table-wrap${form.category === 'SALARY' ? ' emc-items-table--salary' : ''}`}>
                      <table className="emc-items-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>{form.category === 'SALARY' ? 'Employee' : 'Item'}</th>
                            {form.category === 'SALARY' ? (
                              <>
                                <th>Salary</th>
                                <th>Transport</th>
                                <th>Communication</th>
                                <th>Total</th>
                              </>
                            ) : (
                              <th>Amount (Rwf)</th>
                            )}
                            <th aria-label="Remove" />
                          </tr>
                        </thead>
                        <tbody>
                          {form.items.map((line, index) => (
                            <tr key={`line-${index}`}>
                              <td>{index + 1}</td>
                              <td>
                                <input
                                  className="emc-input"
                                  value={line.label}
                                  onChange={(e) => setLineField(index, 'label', e.target.value)}
                                  placeholder={form.category === 'SALARY' ? 'Employee name' : 'e.g. Water, Milk'}
                                  maxLength={200}
                                  required
                                />
                              </td>
                              {form.category === 'SALARY' ? (
                                <>
                                  <td>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      className="emc-input"
                                      value={line.salaryAmount}
                                      onChange={(e) => setLineField(index, 'salaryAmount', e.target.value)}
                                      placeholder="Base salary"
                                      required
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      className="emc-input"
                                      value={line.transportAmount}
                                      onChange={(e) => setLineField(index, 'transportAmount', e.target.value)}
                                      placeholder="0"
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      min="0"
                                      step="0.01"
                                      className="emc-input"
                                      value={line.communicationAmount}
                                      onChange={(e) => setLineField(index, 'communicationAmount', e.target.value)}
                                      placeholder="0"
                                    />
                                  </td>
                                  <td className="emc-salary-total">{formatRwf(salaryLineTotal(line))}</td>
                                </>
                              ) : (
                                <td>
                                  <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    className="emc-input"
                                    value={line.amount}
                                    onChange={(e) => setLineField(index, 'amount', e.target.value)}
                                    required
                                  />
                                </td>
                              )}
                              <td>
                                <button
                                  type="button"
                                  className="emc-items-remove-btn"
                                  onClick={() => removeLine(index)}
                                  disabled={form.items.length <= 1 || saving}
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
                            <td colSpan={form.category === 'SALARY' ? 5 : 2} className="emc-items-total-label">
                              <strong>Total</strong>
                            </td>
                            <td className="emc-items-total-value">
                              <strong>{formatRwf(lineTotal)}</strong>
                            </td>
                            {form.category === 'SALARY' ? <td /> : null}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}

                {/* Description */}
                <div className="emc-field emc-field-full">
                  <label className="emc-label" htmlFor="ef-desc">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>
                    Description
                    <span className="emc-label-hint">up to 500 characters</span>
                  </label>
                  <textarea id="ef-desc" name="description" value={form.description} onChange={onFieldChange} maxLength={500} rows={2} required className="emc-input emc-textarea" placeholder={isPettyCashForm ? 'Explain why the petty cash float needs replenishment…' : 'Briefly describe the purpose of this expense…'} />
                </div>

                {isPettyCashForm && (isFinanceUser || isAdmin) ? (
                  <div className="emc-pettycash-report">
                    <div className="emc-pettycash-report-head">
                      <span className="emc-label">Daily expenses report (required)</span>
                      <p className="emc-pettycash-report-hint">
                        Generate or upload the completed daily expenses report for {ES_LABEL} and chairman review.
                      </p>
                    </div>
                    <div className="emc-row">
                      <div className="emc-field">
                        <label className="emc-label" htmlFor="ef-report-from">Report period from</label>
                        <input
                          id="ef-report-from"
                          type="date"
                          className="emc-input"
                          value={form.reportDateFrom}
                          onChange={(e) => setForm((prev) => ({ ...prev, reportDateFrom: e.target.value }))}
                          disabled={saving || generatingReport}
                        />
                      </div>
                      <div className="emc-field">
                        <label className="emc-label" htmlFor="ef-report-to">Report period to</label>
                        <input
                          id="ef-report-to"
                          type="date"
                          className="emc-input"
                          value={form.reportDateTo}
                          onChange={(e) => setForm((prev) => ({ ...prev, reportDateTo: e.target.value }))}
                          disabled={saving || generatingReport}
                        />
                      </div>
                    </div>
                    <div className="emc-pettycash-report-actions">
                      <button
                        type="button"
                        className="btn-secondary emc-report-btn"
                        onClick={generatePettyCashReport}
                        disabled={saving || generatingReport}
                      >
                        {generatingReport ? 'Generating…' : 'Generate from ledger'}
                      </button>
                      <label className="btn-secondary emc-attach-btn">
                        Upload PDF
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          hidden
                          onChange={onAttachmentPick}
                          disabled={saving || generatingReport}
                        />
                      </label>
                    </div>
                    {form.attachmentFile ? (
                      <p className="emc-attachment-name">
                        Attached: <strong>{form.attachmentFile.name}</strong>
                      </p>
                    ) : editing?.hasAttachment ? (
                      <p className="emc-attachment-name">
                        Current report: <strong>{editing.attachmentFileName || 'daily-expenses-report.pdf'}</strong>
                        {' · '}
                        upload a new file to replace it
                      </p>
                    ) : (
                      <p className="emc-attachment-empty">No report attached yet.</p>
                    )}
                  </div>
                ) : null}

                {/* Submitter info */}
                <div className="emc-submitter">
                  <div className="emc-submitter-avatar" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                  </div>
                  <div className="emc-submitter-info">
                    <span className="emc-submitter-label">Submitting as</span>
                    <strong className="emc-submitter-name">{currentUserLabel}</strong>
                  </div>
                  <span className="emc-submitter-badge">{formatRoleLabel(currentRole)}</span>
                </div>

                {/* Approval Workflow Info */}
                <div className="emc-workflow-info">
                  <div className="emc-workflow-header">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                    </svg>
                    <span>Approval Workflow</span>
                  </div>
                  <div className="emc-workflow-steps">
                    {isFinanceUser || isAdmin ? (
                      <>
                        <div className="emc-workflow-step">
                          <span className="emc-step-number">1</span>
                          <span className="emc-step-text">{ES_LABEL} review</span>
                          <span className="emc-step-badge">Direct approval</span>
                        </div>
                        <div className="emc-workflow-step">
                          <span className="emc-step-number">2</span>
                          <span className="emc-step-text">Chairman review</span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="emc-workflow-step">
                          <span className="emc-step-number">1</span>
                          <span className="emc-step-text">Finance review</span>
                        </div>
                        <div className="emc-workflow-step">
                          <span className="emc-step-number">2</span>
                          <span className="emc-step-text">{ES_LABEL} review</span>
                        </div>
                        <div className="emc-workflow-step">
                          <span className="emc-step-number">3</span>
                          <span className="emc-step-text">Chairman review</span>
                        </div>
                      </>
                    )}
                  </div>
                  <p className="emc-workflow-note">
                    Some requests also require Chairman approval after {ES_LABEL} review.
                  </p>
                </div>

                {error ? <p className="emc-error">{error}</p> : null}
              </div>

              {/* ── Footer ── */}
              <div className="emc-footer">
                <button type="button" className="btn-secondary emc-footer-btn" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary emc-footer-btn" disabled={saving}>
                  {saving ? (
                    <><span className="emc-spinner" aria-hidden="true" />Saving…</>
                  ) : (
                    editing ? 'Update Expense' : 'Create Expense'
                  )}
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete Expense</h3>
            <p>Delete this expense request?</p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Yes, Delete</button>
            </div>
          </div>
        </div>
      )}

      {actionTarget && (() => {
        const row = actionTarget;
        const canEditRow = canEditOwnExpense(row);
        const canDeleteRow = canDeleteOwnExpense(row);
        const canFinanceReviewRow = canFinance && row.status === 'PENDING_FINANCE';
        const canExsecReviewRow = canExsec && row.status === 'PENDING_EXSEC' && Number(row.staffId) !== currentUserId;
        const canChairmanReviewRow = canChairman && row.status === 'PENDING_CHAIRMAN';
        const needsChairman = requiresChairmanApproval(row.amount);
        const canPrintProof = canPrintExpenseProof(row);
        const printingProof = exportingProofId === row.id;
        const hasReportAttachment = Boolean(row.hasAttachment);
        const downloadingAttachment = downloadingAttachmentId === row.id;
        const disbursement = getDisbursementBadge(row);
        const hasSecondaryActions =
          canFinanceReviewRow || canExsecReviewRow || canChairmanReviewRow || canPrintProof || hasReportAttachment;

        return (
          <div className="act-overlay" role="presentation" onClick={() => setActionTarget(null)}>
            <div className="act-modal" role="dialog" aria-modal="true" aria-labelledby="act-modal-title" onClick={(e) => e.stopPropagation()}>
              <header className="act-header">
                <div className="act-header-text">
                  <span className="act-kicker">Request actions</span>
                  <h3 id="act-modal-title" className="act-title">{categoryLabel(row.category) || 'Request'}</h3>
                  <p className="act-header-meta">
                    {formatDateShort(row.expenseDate)} · Ref #{row.id}
                  </p>
                </div>
                <button type="button" className="act-close" aria-label="Close" onClick={() => setActionTarget(null)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </header>

              <div className="act-body">
                <section className="act-panel">
                  <h4 className="act-panel-title">Quick summary</h4>
                  <div className="act-summary-grid">
                    <div className="act-stat">
                      <span className="act-stat-label">Amount</span>
                      <span className="act-stat-value act-stat-value--amount">{formatExpenseAmount(row.amount, row.currency)}</span>
                    </div>
                    <div className="act-stat">
                      <span className="act-stat-label">Submitted by</span>
                      <span className="act-stat-value">{row.staffName || '—'}</span>
                    </div>
                    <div className="act-stat">
                      <span className="act-stat-label">Status</span>
                      <span className="act-stat-value">{formatStatusLabel(row.status)}</span>
                    </div>
                    <div className="act-stat">
                      <span className="act-stat-label">Disbursement</span>
                      <span className="act-stat-value">{disbursement.label}</span>
                    </div>
                  </div>
                </section>

                <section className="act-panel act-panel--actions">
                  <h4 className="act-panel-title">Available actions</h4>
                  <div className="act-actions">
                <div className="act-group">
                  <span className="act-group-label">Request</span>
                  <button
                    type="button"
                    className="act-item act-item--primary"
                    onClick={() => { setViewTarget(row); setActionTarget(null); }}
                  >
                    <span className="act-item-icon">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                    </span>
                    <span className="act-item-body">
                      <strong>View request</strong>
                      <span>Open full expense details</span>
                    </span>
                  </button>
                  {canEditRow ? (
                      <button type="button" className="act-item act-item--neutral" onClick={() => { openEditModal(row); setActionTarget(null); }}>
                        <span className="act-item-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                        </span>
                        <span className="act-item-body">
                          <strong>Edit expense</strong>
                          <span>Update the details of this request</span>
                        </span>
                      </button>
                  ) : null}
                  {canDeleteRow ? (
                      <button type="button" className="act-item act-item--danger" onClick={() => { setDeleteTarget(row); setActionTarget(null); }}>
                        <span className="act-item-icon">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /><path d="M9 6V4h6v2" /></svg>
                        </span>
                        <span className="act-item-body">
                          <strong>Delete expense</strong>
                          <span>Permanently remove this request</span>
                        </span>
                      </button>
                  ) : null}
                </div>
                {!hasSecondaryActions ? (
                  <p className="act-empty">No further actions available for this expense.</p>
                ) : null}
                {hasReportAttachment ? (
                  <div className="act-group">
                    <span className="act-group-label">Daily expenses report</span>
                    <button
                      type="button"
                      className="act-item act-item--neutral"
                      onClick={() => handleDownloadAttachment(row)}
                      disabled={downloadingAttachment}
                    >
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="12" y1="18" x2="12" y2="12" /><polyline points="9 15 12 18 15 15" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>{downloadingAttachment ? 'Downloading…' : 'Download attached report'}</strong>
                        <span>{row.attachmentFileName || 'Daily expenses PDF for review'}</span>
                      </span>
                    </button>
                  </div>
                ) : null}
                {canPrintProof ? (
                  <div className="act-group">
                    <span className="act-group-label">Proof</span>
                    <button
                      type="button"
                      className="act-item act-item--neutral"
                      onClick={() => handlePrintProof(row)}
                      disabled={printingProof}
                    >
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>{printingProof ? 'Generating PDF…' : 'Download approval PDF'}</strong>
                        <span>Official record after full approval</span>
                      </span>
                    </button>
                  </div>
                ) : null}
                {canFinanceReviewRow && (
                  <div className="act-group act-group--finance">
                    <div className="act-group-head">
                      <span className="act-group-label">Finance review</span>
                      <span className="act-group-badge act-group-badge--finance">Awaiting your review</span>
                    </div>
                    <button type="button" className="act-item act-item--approve" onClick={() => { handleFinanceReview(row, true); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Approve</strong>
                        <span>Forward to executive review</span>
                      </span>
                    </button>
                    <button type="button" className="act-item act-item--reject" onClick={() => { handleFinanceReview(row, false); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Reject</strong>
                        <span>Decline this expense request</span>
                      </span>
                    </button>
                  </div>
                )}

                {canExsecReviewRow && (
                  <div className="act-group act-group--executive">
                    <div className="act-group-head">
                      <span className="act-group-label">{ES_LABEL} review</span>
                      <span className="act-group-badge act-group-badge--executive">
                        {needsChairman ? 'Chairman approval required next' : 'Final approval required'}
                      </span>
                    </div>
                    <button type="button" className="act-item act-item--approve" onClick={() => { handleExsecReview(row, true); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Approve</strong>
                        <span>{needsChairman ? 'Forward to Chairman for final approval' : 'Grant final approval'}</span>
                      </span>
                    </button>
                    <button type="button" className="act-item act-item--reject" onClick={() => { handleExsecReview(row, false); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Reject</strong>
                        <span>Decline this expense request</span>
                      </span>
                    </button>
                  </div>
                )}

                {canChairmanReviewRow && (
                  <div className="act-group act-group--chairman">
                    <div className="act-group-head">
                      <span className="act-group-label">Chairman review</span>
                      <span className="act-group-badge act-group-badge--chairman">Final approval required</span>
                    </div>
                    <button type="button" className="act-item act-item--approve" onClick={() => { handleChairmanReview(row, true); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Approve</strong>
                        <span>Grant final approval for this high-value request</span>
                      </span>
                    </button>
                    <button type="button" className="act-item act-item--reject" onClick={() => { handleChairmanReview(row, false); setActionTarget(null); }}>
                      <span className="act-item-icon">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </span>
                      <span className="act-item-body">
                        <strong>Reject</strong>
                        <span>Decline this expense request</span>
                      </span>
                    </button>
                  </div>
                )}

                  </div>
                </section>
              </div>

              <footer className="act-footer">
                <button type="button" className="act-btn-close" onClick={() => setActionTarget(null)}>
                  Close
                </button>
              </footer>
            </div>
          </div>
        );
      })()}

      {viewTarget && (() => {
        const v = viewTarget;
        const disbursement = getDisbursementBadge(v);
        const rejectionReason = String(v.rejectionReason || '').trim();
        const itemList = Array.isArray(v.items) ? v.items : [];
        const itemCount = v.itemCount != null ? v.itemCount : itemList.length;

        const financeState = v.financeApprovedAt
          ? 'done'
          : v.status === 'PENDING_FINANCE'
            ? 'pending'
            : 'idle';
        const financeText = v.financeApprovedAt
          ? `Approved by ${v.financeApproverName || 'Finance'}`
          : v.status === 'PENDING_FINANCE'
            ? 'Awaiting review'
            : v.status === 'REJECTED' && !v.financeApprovedAt
              ? 'Not completed'
              : 'Not required yet';

        const exsecState = v.exsecApprovedAt
          ? 'done'
          : v.financeApprovedAt && v.status === 'PENDING_EXSEC'
            ? 'pending'
            : 'idle';
        const exsecText = v.exsecApprovedAt
          ? `Approved by ${v.exsecApproverName || ES_LABEL}`
          : v.financeApprovedAt && v.status === 'PENDING_EXSEC'
            ? 'Awaiting review'
            : 'Not required yet';

        const needsChairmanStep = requiresChairmanApproval(v.amount);
        const chairmanState = !needsChairmanStep
          ? null
          : v.chairmanApprovedAt
            ? 'done'
            : v.status === 'PENDING_CHAIRMAN'
              ? 'pending'
              : v.status === 'REJECTED' && v.exsecApprovedAt && !v.chairmanApprovedAt
                ? 'rejected'
                : 'idle';
        const chairmanText = !needsChairmanStep
          ? null
          : v.chairmanApprovedAt
            ? `Approved by ${v.chairmanApproverName || 'Chairman'}`
            : v.status === 'PENDING_CHAIRMAN'
              ? 'Awaiting review'
              : v.status === 'REJECTED' && v.exsecApprovedAt && !v.chairmanApprovedAt
                ? 'Declined at this stage'
                : v.exsecApprovedAt
                  ? 'Upcoming'
                  : `Required after ${ES_LABEL} approval`;

        return (
          <div className="exp-view-overlay" role="presentation" onClick={() => setViewTarget(null)}>
            <div className="exp-view-dialog" role="dialog" aria-modal="true" aria-labelledby="exp-view-title" onClick={(e) => e.stopPropagation()}>
              <header className="exp-view-header">
                <div className="exp-view-header-text">
                  <span className="exp-view-kicker">Expense record</span>
                  <h2 id="exp-view-title">{categoryLabel(v.category) || 'Expense'}</h2>
                  <p className="exp-view-header-meta">
                    {formatDateShort(v.expenseDate)} · Ref #{v.id}
                  </p>
                </div>
                <div className="exp-view-header-amount">
                  <span className="exp-view-header-amount-label">Total amount</span>
                  <span className="exp-view-header-amount-value">{formatExpenseAmount(v.amount, v.currency)}</span>
                  <span className="exp-view-header-amount-currency">{v.currency ? normalizeCurrencyCode(v.currency) : 'Rwf'}</span>
                </div>
                <button type="button" className="exp-view-close" aria-label="Close" onClick={() => setViewTarget(null)}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </header>

              <div className="exp-view-body">
                <section className="exp-view-panel">
                  <h3 className="exp-view-panel-title">Summary</h3>
                  <div className="exp-view-summary-grid">
                    <div className="exp-view-stat">
                      <span className="exp-view-stat-label">Submitted by</span>
                      <span className="exp-view-stat-value">{v.staffName || '—'}</span>
                    </div>
                    <div className="exp-view-stat">
                      <span className="exp-view-stat-label">Status</span>
                      <span className="exp-view-stat-value">{formatStatusLabel(v.status)}</span>
                    </div>
                    <div className="exp-view-stat">
                      <span className="exp-view-stat-label">Disbursement</span>
                      <span className="exp-view-stat-value">{disbursement.label}</span>
                    </div>
                    <div className="exp-view-stat">
                      <span className="exp-view-stat-label">Line items</span>
                      <span className="exp-view-stat-value">{itemCount}</span>
                    </div>
                  </div>
                </section>

                <section className="exp-view-panel">
                  <h3 className="exp-view-panel-title">Description</h3>
                  <p className={`exp-view-description${v.description?.trim() ? '' : ' exp-view-description--empty'}`}>
                    {v.description?.trim() || 'No description provided.'}
                  </p>
                </section>

                {v.hasAttachment ? (
                  <section className="exp-view-panel">
                    <h3 className="exp-view-panel-title">Daily expenses report</h3>
                    <p className="exp-view-description">
                      {v.attachmentFileName || 'Attached report'} — for {ES_LABEL} and chairman review.
                    </p>
                    <button
                      type="button"
                      className="exp-view-btn-proof"
                      onClick={() => handleDownloadAttachment(v)}
                      disabled={downloadingAttachmentId === v.id}
                    >
                      {downloadingAttachmentId === v.id ? 'Downloading…' : 'Download report'}
                    </button>
                  </section>
                ) : null}

                <section className="exp-view-panel exp-view-panel--workflow">
                  <h3 className="exp-view-panel-title">Approval workflow</h3>
                  <ul className="exp-view-steps">
                    <li className={`exp-view-step exp-view-step--${financeState}`}>
                      <div className="exp-view-step-card">
                        <div className="exp-view-step-top">
                          <span className="exp-view-step-marker" aria-hidden="true" />
                          <div className="exp-view-step-heading">
                            <span className="exp-view-step-title">Finance review</span>
                            <span className={`exp-view-step-badge exp-view-step-badge--${financeState}`}>
                              {APPROVAL_STEP_STATUS_LABEL[financeState]}
                            </span>
                          </div>
                        </div>
                        <p className="exp-view-step-detail">{financeText}</p>
                      </div>
                    </li>
                    <li className={`exp-view-step exp-view-step--${exsecState}`}>
                      <div className="exp-view-step-card">
                        <div className="exp-view-step-top">
                          <span className="exp-view-step-marker" aria-hidden="true" />
                          <div className="exp-view-step-heading">
                            <span className="exp-view-step-title">{ES_LABEL} review</span>
                            <span className={`exp-view-step-badge exp-view-step-badge--${exsecState}`}>
                              {APPROVAL_STEP_STATUS_LABEL[exsecState]}
                            </span>
                          </div>
                        </div>
                        <p className="exp-view-step-detail">{exsecText}</p>
                      </div>
                    </li>
                    {needsChairmanStep ? (
                      <li className={`exp-view-step exp-view-step--${chairmanState}`}>
                        <div className="exp-view-step-card">
                          <div className="exp-view-step-top">
                            <span className="exp-view-step-marker" aria-hidden="true" />
                            <div className="exp-view-step-heading">
                              <span className="exp-view-step-title">Chairman review</span>
                              <span className={`exp-view-step-badge exp-view-step-badge--${chairmanState}`}>
                                {APPROVAL_STEP_STATUS_LABEL[chairmanState]}
                              </span>
                            </div>
                          </div>
                          <p className="exp-view-step-detail">{chairmanText}</p>
                        </div>
                      </li>
                    ) : null}
                    {v.status === 'REJECTED' ? (
                      <li className="exp-view-step exp-view-step--rejected">
                        <div className="exp-view-step-card">
                          <div className="exp-view-step-top">
                            <span className="exp-view-step-marker" aria-hidden="true" />
                            <div className="exp-view-step-heading">
                              <span className="exp-view-step-title">Rejection reason</span>
                              <span className="exp-view-step-badge exp-view-step-badge--rejected">
                                {APPROVAL_STEP_STATUS_LABEL.rejected}
                              </span>
                            </div>
                          </div>
                          <p className="exp-view-step-detail">{rejectionReason || 'No reason recorded.'}</p>
                        </div>
                      </li>
                    ) : null}
                  </ul>
                </section>

                <section className="exp-view-panel exp-view-panel--table">
                  <div className="exp-view-panel-head">
                    <h3 className="exp-view-panel-title">Line items</h3>
                    <span className="exp-view-panel-count">{itemCount} item{itemCount === 1 ? '' : 's'}</span>
                  </div>
                  <div className="exp-view-table-wrap">
                    <table className="exp-view-items-table">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>{v.category === 'SALARY' ? 'Employee' : 'Description'}</th>
                          {v.category === 'SALARY' ? (
                            <>
                              <th>Salary</th>
                              <th>Transport</th>
                              <th>Communication</th>
                              <th className="exp-view-th-amount">Total</th>
                            </>
                          ) : (
                            <th className="exp-view-th-amount">Amount</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {itemList.length === 0 ? (
                          <tr>
                            <td colSpan={v.category === 'SALARY' ? 7 : 3} className="exp-view-table-empty">No line items recorded.</td>
                          </tr>
                        ) : (
                          itemList.map((item, idx) => {
                            const comm = Number(item.communicationAmount) || 0;
                            const transport = Number(item.transportAmount) || 0;
                            const total = Number(item.amount) || 0;
                            const salary = total - comm - transport;
                            return (
                            <tr key={item.id ?? idx}>
                              <td className="exp-view-td-num">{idx + 1}</td>
                              <td>{item.employeeName || item.label || '—'}</td>
                              {v.category === 'SALARY' ? (
                                <>
                                  <td className="exp-view-td-amount">{formatExpenseAmount(salary, v.currency)}</td>
                                  <td className="exp-view-td-amount">{formatExpenseAmount(transport, v.currency)}</td>
                                  <td className="exp-view-td-amount">{formatExpenseAmount(comm, v.currency)}</td>
                                  <td className="exp-view-td-amount">{formatExpenseAmount(total, v.currency)}</td>
                                </>
                              ) : (
                                <td className="exp-view-td-amount">{formatExpenseAmount(item.amount, v.currency)}</td>
                              )}
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={v.category === 'SALARY' ? 6 : 2}>Total</td>
                          <td className="exp-view-td-amount">{formatExpenseAmount(v.amount, v.currency)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>
              </div>

              <footer className="exp-view-footer">
                {canPrintExpenseProof(v) ? (
                  <button
                    type="button"
                    className="exp-view-btn-proof"
                    onClick={() => handlePrintProof(v)}
                    disabled={exportingProofId === v.id}
                  >
                    {exportingProofId === v.id ? 'Generating PDF…' : 'Download approval PDF'}
                  </button>
                ) : null}
                <button type="button" className="exp-view-btn-close" onClick={() => setViewTarget(null)}>
                  Close
                </button>
              </footer>
            </div>
          </div>
        );
      })()}

      {rejectTarget && (
        <div className="rej-overlay" role="presentation" onClick={() => !rejecting && setRejectTarget(null)}>
          <div className="rej-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>

            {/* Header */}
            <div className="rej-header">
              <div className="rej-header-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <div className="rej-header-text">
                <span className="rej-kicker">
                  {rejectTarget.type === 'finance'
                    ? 'Finance Review'
                    : rejectTarget.type === 'exsec'
                      ? `${ES_LABEL} Review`
                      : 'Chairman Review'}
                </span>
                <h3 className="rej-title">Reject Expense</h3>
              </div>
              <button type="button" className="rej-close" aria-label="Close" onClick={() => !rejecting && setRejectTarget(null)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Expense mini-card */}
            <div className="rej-expense-card">
              <div className="rej-expense-row">
                <span className="rej-expense-label">Category</span>
                <span className="rej-expense-value">{rejectTarget.row.category?.replace(/_/g, ' ')}</span>
              </div>
              <div className="rej-expense-divider" />
              <div className="rej-expense-row">
                <span className="rej-expense-label">Amount</span>
                <span className="rej-expense-value rej-expense-amount">
                  {formatExpenseAmount(rejectTarget.row.amount, rejectTarget.row.currency)}
                </span>
              </div>
              <div className="rej-expense-divider" />
              <div className="rej-expense-row">
                <span className="rej-expense-label">Submitted by</span>
                <span className="rej-expense-value">{rejectTarget.row.staffName || '—'}</span>
              </div>
            </div>

            {/* Form */}
            <form onSubmit={submitRejection}>
              <div className="rej-body">
                <label className="rej-label" htmlFor="rej-reason">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
                  Rejection Reason
                  <span className="rej-label-required">Required</span>
                </label>
                <textarea
                  id="rej-reason"
                  className="rej-textarea"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Explain why this expense is being rejected…"
                  rows={4}
                  maxLength={500}
                  required
                  disabled={rejecting}
                  autoFocus
                />
                <span className="rej-char-count">{rejectReason.length} / 500</span>
              </div>

              <div className="rej-footer">
                <button type="button" className="btn-secondary rej-btn" onClick={() => setRejectTarget(null)} disabled={rejecting}>
                  Cancel
                </button>
                <button type="submit" className="rej-btn rej-btn--confirm" disabled={rejecting || !rejectReason.trim()}>
                  {rejecting
                    ? <><span className="rej-spinner" aria-hidden="true" />Rejecting…</>
                    : <>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                        Confirm Rejection
                      </>
                  }
                </button>
              </div>
            </form>

          </div>
        </div>
      )}
    </main>
  );
}

