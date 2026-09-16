import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isRecoveryOfficerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import {
  createRecoveryCase,
  deleteRecoveryCase,
  downloadRecoveryCasePdf,
  fetchRecoveryCasePdfBlob,
  listRecoveryCaseMemberOptions,
  listRecoveryCases,
  reviewRecoveryCase,
  updateRecoveryCase,
} from '../services/recoveryCaseService';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import StaffReportRejectionNotice from '../components/StaffReportRejectionNotice';
import StaffReportReviewButtons from '../components/StaffReportReviewButtons';
import PdfViewerModal from '../components/PdfViewerModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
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
  recoveryPriorityClass,
  recoveryPriorityLabel,
  recoveryStatusClass,
  recoveryStatusLabel,
  recoveryTypeLabel,
} from '../utils/recoveryCaseFormat';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './recoveryCasesPage.css';
import './travelClearancePage.css';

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

function caseFullLocationLabel(row) {
  return formatLocationPath([
    row?.province,
    row?.district,
    row?.sector,
    row?.cell,
    row?.village,
  ]) || '—';
}

function DetailRow({ label, children }) {
  return (
    <div className="tc-detail-row">
      <dt className="tc-detail-label">{label}</dt>
      <dd className="tc-detail-value">{children}</dd>
    </div>
  );
}

function RecoveryCaseViewModal({
  row,
  traderName,
  reviewing = false,
  canMutate = false,
  canRevise = false,
  canReviewReports = false,
  onClose,
  onEdit,
  onDelete,
  onApprove,
  onReturn,
  onViewPdf,
  onDownloadPdf,
}) {
  if (!row) return null;

  const typeLabel = recoveryTypeLabel(row.recoveryType);

  return (
    <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && onClose()}>
      <div
        className="member-modal travel-clearance-view-modal recovery-case-view-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rc-view-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tc-view-hero">
          <div className="tc-view-hero-top">
            <div className="tc-view-hero-text">
              <p className="tc-view-eyebrow">Recovery case · {row.recoveryDate || '—'}</p>
              <h2 id="rc-view-title">{row.referenceNumber || 'Recovery case'}</h2>
              <p className="tc-view-subtitle">{traderName}</p>
            </div>
            <button type="button" className="tc-view-close" aria-label="Close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
              ×
            </button>
          </div>
          <div className="tc-view-hero-badges">
            <span className={recoveryStatusClass(row.status)}>{recoveryStatusLabel(row.status)}</span>
            <span className={recoveryPriorityClass(row.priority)}>{recoveryPriorityLabel(row.priority)}</span>
            <span className={`travel-clearance-status travel-clearance-status--${String(row.submissionStatus || '').toLowerCase()}`}>
              <span className="travel-clearance-status-dot" aria-hidden="true" />
              {formatSubmissionStatusShort(row.submissionStatus)}
            </span>
            {row.hasPdf ? <span className="tc-view-chip">PDF attached</span> : null}
          </div>
        </header>

        <div className="tc-view-scroll">
          {row.submissionStatus === 'REJECTED' ? (
            <div className="tc-detail-section">
              <StaffReportRejectionNotice
                reviewerName={row.reviewerName}
                rejectionReason={row.rejectionReason}
                canRevise={canRevise}
              />
            </div>
          ) : null}

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Case summary</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Reference">{row.referenceNumber || '—'}</DetailRow>
              <DetailRow label="Date">{row.recoveryDate || '—'}</DetailRow>
              <DetailRow label="Mineral trader">{traderName}</DetailRow>
              {row.staffName ? <DetailRow label="Recovery officer">{row.staffName}</DetailRow> : null}
              <DetailRow label="Type">{typeLabel}</DetailRow>
              <DetailRow label="Period under review">{row.periodUnderReview || '—'}</DetailRow>
              <DetailRow label="Priority">
                <span className={recoveryPriorityClass(row.priority)}>{recoveryPriorityLabel(row.priority)}</span>
              </DetailRow>
              <DetailRow label="Case status">
                <span className={recoveryStatusClass(row.status)}>{recoveryStatusLabel(row.status)}</span>
              </DetailRow>
              <DetailRow label="Review">
                <span className={`travel-clearance-status travel-clearance-status--${String(row.submissionStatus || '').toLowerCase()}`}>
                  <span className="travel-clearance-status-dot" aria-hidden="true" />
                  {formatSubmissionStatusShort(row.submissionStatus)}
                </span>
              </DetailRow>
              {row.reviewerName ? <DetailRow label="Reviewed by">{row.reviewerName}</DetailRow> : null}
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Amounts</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Expected">{formatRwf(row.expectedAmount ?? 0)}</DetailRow>
              <DetailRow label="Recovered">{formatRwf(row.amountRecovered ?? 0)}</DetailRow>
              <DetailRow label="Outstanding">
                <strong className="rc-view-outstanding">{formatRwf(row.outstandingBalance ?? 0)}</strong>
              </DetailRow>
              <DetailRow label="Payment method">{paymentMethodLabel(row.paymentMethod)}</DetailRow>
              <DetailRow label="Payment reference">{row.paymentReference || '—'}</DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Location & follow-up</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Province">{row.province || '—'}</DetailRow>
              <DetailRow label="District">{row.district || '—'}</DetailRow>
              <DetailRow label="Sector / Cell / Village">{caseLocationLabel(row)}</DetailRow>
              <DetailRow label="Full path">{caseFullLocationLabel(row)}</DetailRow>
              <DetailRow label="Work area">{row.workArea || '—'}</DetailRow>
              <DetailRow label="Follow-up">
                {row.followUpRequired ? (row.nextFollowUpDate || 'Required') : 'Not required'}
              </DetailRow>
              <DetailRow label="Commitment date">{row.commitmentDate || '—'}</DetailRow>
              <DetailRow label="Company representative">{row.companyRepresentative || '—'}</DetailRow>
              <DetailRow label="Representative contact">{row.representativeContact || '—'}</DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Action summary</h3>
            <p className={`rc-view-notes${row.summary?.trim() ? '' : ' rc-view-notes--empty'}`}>
              {row.summary?.trim() || 'No summary recorded.'}
            </p>
            {row.companyResponse?.trim() ? (
              <>
                <h3 className="tc-detail-section-title rc-view-subheading">Company response</h3>
                <p className="rc-view-notes">{row.companyResponse}</p>
              </>
            ) : null}
            {row.notes?.trim() ? (
              <>
                <h3 className="tc-detail-section-title rc-view-subheading">Notes</h3>
                <p className="rc-view-notes">{row.notes}</p>
              </>
            ) : null}
          </section>

          <section className="tc-detail-section tc-detail-section--document">
            <h3 className="tc-detail-section-title">Case report</h3>
            {row.hasPdf ? (
              <div className="tc-view-pdf-card">
                <div className="tc-view-pdf-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <div className="tc-view-pdf-copy">
                  <strong>{row.pdfFileName || 'recovery-case.pdf'}</strong>
                  <span>Attached case report PDF</span>
                </div>
                <button type="button" className="btn-primary tc-view-pdf-open" onClick={onViewPdf} disabled={reviewing}>
                  Open PDF
                </button>
              </div>
            ) : (
              <p className="tc-view-pdf-empty">No PDF attached.</p>
            )}
          </section>
        </div>

        <footer className="tc-view-toolbar">
          <button type="button" className="btn-secondary tc-view-toolbar-close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
            Close
          </button>
          <div className="tc-view-toolbar-actions">
            {row.hasPdf ? (
              <button type="button" className="btn-secondary" onClick={onDownloadPdf} disabled={reviewing}>
                Download PDF
              </button>
            ) : null}
            {canMutate ? (
              <>
                <button type="button" className="btn-secondary tc-view-btn-danger-text" onClick={onDelete} disabled={reviewing}>
                  Delete
                </button>
                <button type="button" className="btn-secondary" onClick={onEdit} disabled={reviewing}>
                  {row.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit'}
                </button>
              </>
            ) : null}
            <StaffReportReviewButtons
              submissionStatus={row.submissionStatus}
              canReviewReports={canReviewReports}
              reviewing={reviewing}
              onApprove={onApprove}
              onReturn={onReturn}
            />
          </div>
        </footer>
      </div>
    </div>
  );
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
  canRecord: canRecordProp = null,
  canReviewReports = false,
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
  const [viewCase, setViewCase] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(() => emptyForm(currentUser));
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfViewer, setPdfViewer] = useState(null);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openSavedPdfViewer(row) {
    const fileName = row.pdfFileName || 'recovery-case.pdf';
    setPdfViewer({
      title: row.referenceNumber || row.memberName || 'Recovery case report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadRecoveryCasePdf(row.id, fileName),
    });
    try {
      const blob = await fetchRecoveryCasePdfBlob(row.id);
      const blobUrl = URL.createObjectURL(blob);
      setPdfViewer((prev) => (prev ? { ...prev, blobUrl, loading: false } : null));
    } catch (e) {
      setPdfViewer((prev) => (prev ? { ...prev, loading: false, error: normalizeError(e) } : null));
    }
  }

  function openLocalPdfPreview(file) {
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setPdfViewer({
      title: 'Report preview',
      fileName: file.name,
      blobUrl,
      loading: false,
      error: '',
      download: () => {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      },
    });
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const caseData = await listRecoveryCases();
      setCases(Array.isArray(caseData) ? caseData : []);
      const [memberData, txData] = await Promise.all([
        listRecoveryCaseMemberOptions().catch(() => []),
        listMineralTransactions().catch(() => []),
      ]);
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
    setPdfFile(null);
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
    setPdfFile(null);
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

  async function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showFeedback('Please choose a PDF case report.', VALIDATION_FEEDBACK_TITLE);
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showFeedback('PDF must be 5 MB or smaller.', VALIDATION_FEEDBACK_TITLE);
      e.target.value = '';
      return;
    }
    setPdfFile(file);
    clearFeedback();
  }

  async function buildPayload() {
    const { location } = form;
    const payload = {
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

    if (pdfFile) {
      payload.pdfFileName = pdfFile.name;
      payload.pdfContentType = pdfFile.type || 'application/pdf';
      payload.pdfBase64 = await fileToBase64(pdfFile);
    }

    return payload;
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    clearFeedback();

    if (!editingCase && !pdfFile) {
      showFeedback('Attach the recovery case report PDF.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload();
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
    return canMutateOwnReport(row, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(row) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewRecoveryCase(String(row.id), { approved: true });
      setViewCase(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve recovery case');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedback) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewRecoveryCase(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedback,
      });
      setReturnTarget(null);
      setViewCase(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return recovery case');
    } finally {
      setReviewing(false);
    }
  }

  const canRecord = canRecordProp != null ? Boolean(canRecordProp) : isReviewer || lockStaffLocation;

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
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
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
      { key: 'report', label: 'Report PDF' },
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
                <table className="recovery-cases-table">
                  <thead>
                    <tr>
                      <th className="rc-col-ref">Reference</th>
                      <th className="rc-col-date">Date</th>
                      {showOfficerColumn ? <th className="rc-col-officer">Officer</th> : null}
                      <th className="rc-col-trader">Mineral trader</th>
                      <th className="rc-col-type">Type</th>
                      <th className="rc-col-amount">Outstanding</th>
                      <th className="rc-col-case-status">Case status</th>
                      <th className="rc-col-review">Review</th>
                      <th className="rc-col-actions">Actions</th>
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
                      filteredCases.map((row) => {
                        const traderName = row.memberName || memberMap.get(String(row.memberId)) || '—';
                        const typeLabel = recoveryTypeLabel(row.recoveryType);
                        return (
                          <tr key={row.id}>
                            <td data-label="Reference" className="rc-col-ref">
                              <div className="rc-ref-cell">
                                <span className="rc-ref" title={row.referenceNumber || undefined}>
                                  {row.referenceNumber || '—'}
                                </span>
                                {row.hasPdf ? (
                                  <span className="field-visits-pdf-tag" title={row.pdfFileName || 'PDF attached'}>
                                    PDF
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Date" className="rc-col-date">
                              <span className="rc-date">{row.recoveryDate || '—'}</span>
                            </td>
                            {showOfficerColumn ? (
                              <td data-label="Officer" className="rc-col-officer">
                                <span className="rc-truncate" title={row.staffName || undefined}>
                                  {row.staffName || '—'}
                                </span>
                              </td>
                            ) : null}
                            <td data-label="Mineral trader" className="rc-col-trader">
                              <span className="rc-truncate" title={traderName !== '—' ? traderName : undefined}>
                                {traderName}
                              </span>
                            </td>
                            <td data-label="Type" className="rc-col-type">
                              <span className="rc-truncate" title={typeLabel}>
                                {typeLabel}
                              </span>
                            </td>
                            <td data-label="Outstanding" className="rc-col-amount">
                              <span className="rc-amount">{formatRwf(row.outstandingBalance ?? 0)}</span>
                            </td>
                            <td data-label="Case status" className="rc-col-case-status">
                              <span className={recoveryStatusClass(row.status)}>{recoveryStatusLabel(row.status)}</span>
                            </td>
                            <td data-label="Review" className="rc-col-review">
                              <span className={`travel-clearance-status travel-clearance-status--${String(row.submissionStatus || '').toLowerCase()}`}>
                                <span className="travel-clearance-status-dot" aria-hidden="true" />
                                {formatSubmissionStatusShort(row.submissionStatus)}
                              </span>
                            </td>
                            <td data-label="Actions" className="actions-cell rc-col-actions">
                              <button
                                type="button"
                                className="rc-view-btn"
                                onClick={() => setViewCase(row)}
                              >
                                View
                              </button>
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
      </main>

      {isModalOpen && (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div className="member-modal recovery-case-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>
                {editingCase?.submissionStatus === 'REJECTED'
                  ? 'Revise recovery case'
                  : editingCase
                    ? 'Update recovery case'
                    : 'Log recovery case'}
              </h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form recovery-case-form">
              {editingCase?.submissionStatus === 'REJECTED' ? (
                <StaffReportRejectionNotice
                  reviewerName={editingCase.reviewerName}
                  rejectionReason={editingCase.rejectionReason}
                  canRevise={canReviseOwnReport(editingCase, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
                />
              ) : null}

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
                <label className="member-form-field recovery-case-field-wide">
                  <span className="member-form-label">
                    Case report PDF {!editingCase ? <span className="required">*</span> : null}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={onPdfSelected}
                  />
                  {pdfFile ? (
                    <div className="field-visit-file-actions">
                      <span className="field-visit-file-name">{pdfFile.name}</span>
                      <button type="button" className="btn-view field-visits-pdf-btn" onClick={() => openLocalPdfPreview(pdfFile)}>
                        Preview
                      </button>
                    </div>
                  ) : null}
                  {editingCase?.hasPdf && !pdfFile ? (
                    <div className="field-visit-file-actions">
                      <span className="field-visit-file-name">Current: {editingCase.pdfFileName || 'recovery-case.pdf'}</span>
                      <button type="button" className="btn-view field-visits-pdf-btn" onClick={() => openSavedPdfViewer(editingCase)}>
                        View
                      </button>
                    </div>
                  ) : null}
                </label>
              </div>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving
                    ? 'Saving…'
                    : editingCase?.submissionStatus === 'REJECTED'
                      ? 'Resubmit for review'
                      : editingCase
                        ? 'Save changes'
                        : 'Log case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewCase ? (
        <RecoveryCaseViewModal
          row={viewCase}
          traderName={viewCase.memberName || memberMap.get(String(viewCase.memberId)) || 'Mineral trader'}
          reviewing={reviewing}
          canMutate={canMutateCase(viewCase)}
          canRevise={canReviseOwnReport(viewCase, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
          canReviewReports={canReviewReports}
          onClose={() => !reviewing && setViewCase(null)}
          onEdit={() => {
            openEditModal(viewCase);
            setViewCase(null);
          }}
          onDelete={() => {
            setDeleteTarget(viewCase);
            setViewCase(null);
          }}
          onApprove={() => onApprove(viewCase)}
          onReturn={() => {
            setReturnTarget(viewCase);
            setViewCase(null);
          }}
          onViewPdf={() => {
            openSavedPdfViewer(viewCase);
            setViewCase(null);
          }}
          onDownloadPdf={() => {
            downloadRecoveryCasePdf(viewCase.id, viewCase.pdfFileName || 'recovery-case.pdf');
          }}
        />
      ) : null}

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return recovery case to staff"
          reportLabel="recovery case"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
      ) : null}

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

      {pdfViewer ? (
        <PdfViewerModal
          title={pdfViewer.title}
          fileName={pdfViewer.fileName}
          blobUrl={pdfViewer.blobUrl}
          loading={pdfViewer.loading}
          error={pdfViewer.error}
          onClose={closePdfViewer}
          onDownload={pdfViewer.download}
        />
      ) : null}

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
