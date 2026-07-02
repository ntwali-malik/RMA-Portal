import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isRecoveryOfficerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import {
  createRecoveryCase,
  deleteRecoveryCase,
  listRecoveryCaseMemberOptions,
  listRecoveryCases,
  updateRecoveryCase,
} from '../services/recoveryCaseService';
import { listMineralTransactions } from '../services/mineralTransactionService';
import { ApiError } from '../services/userService';
import { formatRwf } from '../utils/currencyFormat';
import { computeTraderFinancialSnapshot } from '../utils/recoveryCaseFinance';
import {
  PAYMENT_METHODS,
  RECOVERY_PRIORITY,
  RECOVERY_STATUS,
  RECOVERY_TYPES,
  paymentMethodLabel,
  recoveryPriorityLabel,
  recoveryStatusClass,
  recoveryStatusLabel,
  recoveryTypeLabel,
} from '../utils/recoveryCaseFormat';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './recoveryCasesPage.css';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const emptyLocation = {
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
};

function staffAssignedLocation(user) {
  return {
    ...emptyLocation,
    province: user?.assignedProvince || '',
    district: user?.assignedDistrict || '',
  };
}

function emptyForm(user) {
  return {
    memberId: '',
    recoveryDate: todayIso(),
    recoveryType: '',
    periodUnderReview: currentMonthPeriod(),
    expectedAmount: '',
    amountRecovered: '',
    outstandingBalance: '',
    paymentMethod: '',
    paymentReference: '',
    status: 'OPEN',
    priority: 'MEDIUM',
    location: staffAssignedLocation(user),
    workArea: '',
    companyRepresentative: '',
    representativeContact: '',
    companyResponse: '',
    commitmentDate: '',
    followUpRequired: false,
    nextFollowUpDate: '',
    summary: '',
    notes: '',
  };
}

function caseLocationLabel(row) {
  return formatLocationPath([row?.sector, row?.cell, row?.village]) || '—';
}

function parseMoney(value) {
  const n = Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage recovery cases.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function RecoveryCasesPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
}) {
  const lockStaffLocation = isRecoveryOfficerStaffUser(currentUser) && !isReviewer;
  const showOfficerColumn = isReviewer || lockStaffLocation;
  const [cases, setCases] = useState([]);
  const [members, setMembers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionCase, setActionCase] = useState(null);
  const [form, setForm] = useState(() => emptyForm(currentUser));

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const [caseData, memberData, txData] = await Promise.all([
        listRecoveryCases(),
        listRecoveryCaseMemberOptions(),
        listMineralTransactions().catch(() => []),
      ]);
      setCases(Array.isArray(caseData) ? caseData : []);
      setMembers(Array.isArray(memberData) ? memberData : []);
      setTransactions(Array.isArray(txData) ? txData : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load recovery cases');
      setCases([]);
      setMembers([]);
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [clearFeedback, showFeedback]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const memberMap = useMemo(() => {
    const map = new Map();
    for (const m of members) map.set(String(m.id), m.companyName);
    return map;
  }, [members]);

  const filteredCases = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cases;
    return cases.filter((row) =>
      [
        row.referenceNumber,
        row.memberName,
        row.staffName,
        row.recoveryType,
        row.status,
        row.priority,
        row.paymentReference,
        row.summary,
        row.notes,
        row.recoveryDate,
        recoveryTypeLabel(row.recoveryType),
        recoveryStatusLabel(row.status),
        caseLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [cases, query]);

  function openCreateModal() {
    setEditingCase(null);
    setForm(emptyForm(currentUser));
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(row) {
    setEditingCase(row);
    setForm({
      memberId: row.memberId != null ? String(row.memberId) : '',
      recoveryDate: row.recoveryDate || todayIso(),
      recoveryType: row.recoveryType || '',
      periodUnderReview: row.periodUnderReview || currentMonthPeriod(),
      expectedAmount: row.expectedAmount != null ? String(row.expectedAmount) : '',
      amountRecovered: row.amountRecovered != null ? String(row.amountRecovered) : '',
      outstandingBalance: row.outstandingBalance != null ? String(row.outstandingBalance) : '',
      paymentMethod: row.paymentMethod || '',
      paymentReference: row.paymentReference || '',
      status: row.status || 'OPEN',
      priority: row.priority || 'MEDIUM',
      location: {
        province: row.province || '',
        district: row.district || '',
        sector: row.sector || '',
        cell: row.cell || '',
        village: row.village || '',
      },
      workArea: row.workArea || '',
      companyRepresentative: row.companyRepresentative || '',
      representativeContact: row.representativeContact || '',
      companyResponse: row.companyResponse || '',
      commitmentDate: row.commitmentDate || '',
      followUpRequired: Boolean(row.followUpRequired),
      nextFollowUpDate: row.nextFollowUpDate || '',
      summary: row.summary || '',
      notes: row.notes || '',
    });
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function applyTraderFinancials(prev, traderId, periodYm, excludeCaseId = null) {
    if (!traderId || !periodYm) return prev;
    const snapshot = computeTraderFinancialSnapshot({
      transactions,
      recoveryCases: cases,
      traderId,
      periodYm,
      excludeCaseId,
    });
    return {
      ...prev,
      expectedAmount: String(snapshot.expectedAmount),
      amountRecovered: String(snapshot.amountRecovered),
      outstandingBalance: String(snapshot.outstandingBalance),
    };
  }

  function onFieldChange(e) {
    const { name, value, type, checked } = e.target;
    setForm((prev) => {
      let next = { ...prev, [name]: type === 'checkbox' ? checked : value };
      if (name === 'memberId' || name === 'periodUnderReview') {
        const traderId = name === 'memberId' ? value : prev.memberId;
        const periodYm = name === 'periodUnderReview' ? value : prev.periodUnderReview;
        next = applyTraderFinancials(next, traderId, periodYm, editingCase?.id ?? null);
      } else if (name === 'expectedAmount' || name === 'amountRecovered') {
        const expected = parseMoney(name === 'expectedAmount' ? value : prev.expectedAmount);
        const recovered = parseMoney(name === 'amountRecovered' ? value : prev.amountRecovered);
        next.outstandingBalance = String(Math.max(0, expected - recovered));
      }
      return next;
    });
  }

  function onLocationChange(location) {
    setForm((prev) => ({ ...prev, location }));
  }

  function buildPayload() {
    const { location } = form;
    return {
      memberId: Number(form.memberId),
      recoveryDate: form.recoveryDate,
      recoveryType: form.recoveryType,
      periodUnderReview: form.periodUnderReview.trim() || null,
      expectedAmount: parseMoney(form.expectedAmount),
      amountRecovered: parseMoney(form.amountRecovered),
      outstandingBalance: parseMoney(form.outstandingBalance),
      paymentMethod: form.paymentMethod || null,
      paymentReference: form.paymentReference.trim() || null,
      status: form.status,
      priority: form.priority,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
      workArea: form.workArea.trim() || null,
      companyRepresentative: form.companyRepresentative.trim() || null,
      representativeContact: form.representativeContact.trim() || null,
      companyResponse: form.companyResponse.trim() || null,
      commitmentDate: form.commitmentDate || null,
      followUpRequired: Boolean(form.followUpRequired),
      nextFollowUpDate: form.followUpRequired && form.nextFollowUpDate ? form.nextFollowUpDate : null,
      summary: form.summary.trim(),
      notes: form.notes.trim() || null,
    };
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    clearFeedback();
    try {
      const payload = buildPayload();
      if (editingCase) {
        await updateRecoveryCase(editingCase.id, payload);
      } else {
        await createRecoveryCase(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(normalizeError(err), editingCase ? 'Could not update recovery case' : 'Could not record recovery case');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    try {
      await deleteRecoveryCase(String(row.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete recovery case');
    }
  }

  function canMutateCase(row) {
    if (isReviewer) return true;
    if (currentUserId == null || row.staffId == null) return false;
    return Number(row.staffId) === Number(currentUserId);
  }

  const canRecord = isReviewer || lockStaffLocation;

  const exportRows = useMemo(
    () =>
      filteredCases.map((row) => ({
        referenceNumber: row.referenceNumber || '—',
        recoveryDate: row.recoveryDate || '—',
        memberName: row.memberName || memberMap.get(String(row.memberId)) || '—',
        staffName: row.staffName || '—',
        recoveryType: recoveryTypeLabel(row.recoveryType),
        status: recoveryStatusLabel(row.status),
        priority: recoveryPriorityLabel(row.priority),
        expectedAmount: row.expectedAmount ?? 0,
        amountRecovered: row.amountRecovered ?? 0,
        outstandingBalance: row.outstandingBalance ?? 0,
        paymentMethod: paymentMethodLabel(row.paymentMethod),
        paymentReference: row.paymentReference || '—',
        location: caseLocationLabel(row),
        followUp: row.followUpRequired ? (row.nextFollowUpDate || 'Yes') : 'No',
        summary: row.summary || '—',
      })),
    [filteredCases, memberMap]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'referenceNumber', label: 'Reference' },
      { key: 'recoveryDate', label: 'Recovery date' },
      { key: 'memberName', label: 'Mineral trader' },
    ];
    if (showOfficerColumn) cols.push({ key: 'staffName', label: 'Recovery officer' });
    cols.push(
      { key: 'recoveryType', label: 'Recovery type' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'expectedAmount', label: 'Expected (Rwf)' },
      { key: 'amountRecovered', label: 'Recovered (Rwf)' },
      { key: 'outstandingBalance', label: 'Outstanding (Rwf)' },
      { key: 'paymentMethod', label: 'Payment method' },
      { key: 'paymentReference', label: 'Payment reference' },
      { key: 'location', label: 'Location' },
      { key: 'followUp', label: 'Follow-up' },
      { key: 'summary', label: 'Summary' }
    );
    return cols;
  }, [showOfficerColumn]);

  const exportMeta = useMemo(
    () => ({
      title: isReviewer ? 'Recovery cases register' : 'My recovery cases',
      subtitle: 'Contribution recovery follow-ups and finance support cases.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters: query.trim() ? { Search: query.trim() } : {},
    }),
    [currentUser, isReviewer, query]
  );

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'recovery_cases_register' : 'my_recovery_cases',
    });
  }

  function onExportPdf() {
    exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'recovery_cases_register' : 'my_recovery_cases',
    });
  }

  return (
    <>
      <main className={`members-page recovery-cases-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="recovery-cases-header-text">
              <p>
                Record contribution recovery follow-ups, payment commitments, and site verification actions to support finance oversight.
              </p>
            </div>
            <div className="members-header-actions recovery-cases-header-actions">
              <button type="button" className="btn-secondary" onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                Export Excel
              </button>
              <button type="button" className="btn-secondary" onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                Export PDF
              </button>
              {canRecord ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Log recovery case
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by reference, trader, status, amount, or summary…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading recovery cases…</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Date</th>
                      {showOfficerColumn ? <th>Officer</th> : null}
                      <th>Mineral trader</th>
                      <th>Type</th>
                      <th>Outstanding</th>
                      <th>Status</th>
                      <th>Follow-up</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCases.length === 0 ? (
                      <tr>
                        <td colSpan={showOfficerColumn ? 9 : 8} className="members-empty">
                          No recovery cases recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredCases.map((row) => (
                        <tr key={row.id}>
                          <td data-label="Reference">{row.referenceNumber || '—'}</td>
                          <td data-label="Date">{row.recoveryDate || '—'}</td>
                          {showOfficerColumn ? <td data-label="Officer">{row.staffName || '—'}</td> : null}
                          <td data-label="Mineral trader">{row.memberName || memberMap.get(String(row.memberId)) || '—'}</td>
                          <td data-label="Type">{recoveryTypeLabel(row.recoveryType)}</td>
                          <td data-label="Outstanding">{formatRwf(row.outstandingBalance ?? 0)}</td>
                          <td data-label="Status">
                            <span className={recoveryStatusClass(row.status)}>{recoveryStatusLabel(row.status)}</span>
                          </td>
                          <td data-label="Follow-up">
                            {row.followUpRequired ? row.nextFollowUpDate || 'Required' : '—'}
                          </td>
                          <td data-label="Actions" className="actions-cell">
                            {canMutateCase(row) ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open actions for ${row.referenceNumber || 'case'}`}
                                onClick={() => setActionCase(row)}
                              >
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                                  <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                </svg>
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>

      {isModalOpen && (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div className="member-modal recovery-case-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editingCase ? 'Update recovery case' : 'Log recovery case'}</h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form recovery-case-form">

              <div className="recovery-case-form-section">
                <h3 className="recovery-case-section-title">Case details</h3>
                <div className="recovery-case-form-grid">
                  <label className="member-form-field recovery-case-field-wide">
                    <span className="member-form-label">Mineral trader <span className="required">*</span></span>
                    <select name="memberId" value={form.memberId} onChange={onFieldChange} required>
                      <option value="">Select mineral trader</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>{m.companyName}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Recovery date <span className="required">*</span></span>
                    <input type="date" name="recoveryDate" value={form.recoveryDate} onChange={onFieldChange} required />
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Recovery type <span className="required">*</span></span>
                    <select name="recoveryType" value={form.recoveryType} onChange={onFieldChange} required>
                      <option value="">Select type</option>
                      {RECOVERY_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Period under review</span>
                    <input type="month" name="periodUnderReview" value={form.periodUnderReview} onChange={onFieldChange} />
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Status <span className="required">*</span></span>
                    <select name="status" value={form.status} onChange={onFieldChange} required>
                      {RECOVERY_STATUS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Priority <span className="required">*</span></span>
                    <select name="priority" value={form.priority} onChange={onFieldChange} required>
                      {RECOVERY_PRIORITY.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="recovery-case-form-section">
                <h3 className="recovery-case-section-title">Financial details (Rwf)</h3>
                {form.memberId && form.periodUnderReview ? (
                  <p className="recovery-case-finance-hint">
                    Amounts are auto-filled from RMA contribution records for the selected trader and period. Adjust if needed.
                  </p>
                ) : null}
                <div className="recovery-case-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Expected amount <span className="required">*</span></span>
                    <input type="number" name="expectedAmount" min="0" step="1" value={form.expectedAmount} onChange={onFieldChange} required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Amount recovered <span className="required">*</span></span>
                    <input type="number" name="amountRecovered" min="0" step="1" value={form.amountRecovered} onChange={onFieldChange} required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Outstanding balance <span className="required">*</span></span>
                    <input type="number" name="outstandingBalance" min="0" step="1" value={form.outstandingBalance} onChange={onFieldChange} required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Payment method</span>
                    <select name="paymentMethod" value={form.paymentMethod} onChange={onFieldChange}>
                      <option value="">—</option>
                      {PAYMENT_METHODS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                  <label className="member-form-field recovery-case-field-wide">
                    <span className="member-form-label">Payment reference</span>
                    <input type="text" name="paymentReference" value={form.paymentReference} onChange={onFieldChange} maxLength={120} placeholder="Receipt or transaction ID" />
                  </label>
                </div>
              </div>

              <div className="recovery-case-form-section">
                <h3 className="recovery-case-section-title">Site & location</h3>
                <div className="recovery-case-form-grid">
                  <label className="member-form-field recovery-case-field-wide">
                    <span className="member-form-label">Work area / site</span>
                    <input type="text" name="workArea" value={form.workArea} onChange={onFieldChange} maxLength={200} placeholder="Pit, plant, stockpile, etc." />
                  </label>
                </div>
                <LocationCascade
                  value={form.location}
                  onChange={onLocationChange}
                  required
                  disabled={saving}
                  lockProvince={lockStaffLocation}
                  lockDistrict={lockStaffLocation}
                />
              </div>

              <div className="recovery-case-form-section">
                <h3 className="recovery-case-section-title">Trader contact & follow-up</h3>
                <div className="recovery-case-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Representative met</span>
                    <input type="text" name="companyRepresentative" value={form.companyRepresentative} onChange={onFieldChange} maxLength={200} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Representative phone</span>
                    <input type="tel" name="representativeContact" value={form.representativeContact} onChange={onFieldChange} maxLength={50} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Commitment date</span>
                    <input type="date" name="commitmentDate" value={form.commitmentDate} onChange={onFieldChange} />
                  </label>
                  <label className="member-form-field recovery-case-checkbox">
                    <input type="checkbox" name="followUpRequired" checked={form.followUpRequired} onChange={onFieldChange} />
                    <span>Follow-up required</span>
                  </label>
                  {form.followUpRequired ? (
                    <label className="member-form-field">
                      <span className="member-form-label">Next follow-up date</span>
                      <input type="date" name="nextFollowUpDate" value={form.nextFollowUpDate} onChange={onFieldChange} />
                    </label>
                  ) : null}
                  <label className="member-form-field recovery-case-field-wide">
                    <span className="member-form-label">Trader response</span>
                    <textarea name="companyResponse" value={form.companyResponse} onChange={onFieldChange} rows={3} maxLength={2000} />
                  </label>
                </div>
              </div>

              <div className="recovery-case-form-section">
                <h3 className="recovery-case-section-title">Action summary</h3>
                <label className="member-form-field recovery-case-field-wide">
                  <span className="member-form-label">Summary of action taken <span className="required">*</span></span>
                  <textarea name="summary" value={form.summary} onChange={onFieldChange} rows={4} maxLength={4000} required />
                </label>
                <label className="member-form-field recovery-case-field-wide">
                  <span className="member-form-label">Internal notes</span>
                  <textarea name="notes" value={form.notes} onChange={onFieldChange} rows={2} maxLength={2000} />
                </label>
              </div>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editingCase ? 'Save changes' : 'Log case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionCase && (
        <div className="member-action-menu-overlay" role="presentation" onClick={() => setActionCase(null)}>
          <div className="member-action-menu" role="menu" onClick={(e) => e.stopPropagation()}>
            <p className="member-action-menu-title">{actionCase.referenceNumber}</p>
            <p className="recovery-case-action-meta">{actionCase.memberName} · {formatRwf(actionCase.outstandingBalance ?? 0)} outstanding</p>
            <button type="button" role="menuitem" onClick={() => { openEditModal(actionCase); setActionCase(null); }}>Edit</button>
            <button type="button" role="menuitem" className="danger" onClick={() => { setDeleteTarget(actionCase); setActionCase(null); }}>Delete</button>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete recovery case?</h3>
            <p>
              Delete <strong>{deleteTarget.referenceNumber}</strong> for <strong>{deleteTarget.memberName}</strong>?
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Yes, delete</button>
            </div>
          </div>
        </div>
      )}

      <FeedbackModal
        open={!!feedback?.message}
        title={feedback?.title}
        message={feedback?.message}
        variant={feedback?.variant || 'error'}
        onClose={clearFeedback}
      />
    </>
  );
}
