import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createLeaveClearance,
  deleteLeaveClearance,
  listLeaveClearances,
  reviewLeaveClearance,
  updateLeaveClearance,
} from '../services/leaveClearanceService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import {
  LEAVE_TYPE_LABELS,
  computeLeaveDays,
  downloadLeaveClearanceFormPdf,
  formatLeaveType,
  generateLeaveClearancePdf,
} from '../utils/leaveClearancePdf';
import './membersPage.css';
import './travelClearancePage.css';
import './leaveClearancePage.css';

const LEAVE_TYPE_OPTIONS = Object.entries(LEAVE_TYPE_LABELS).map(([value, label]) => ({ value, label }));

function formatSubmittedAt(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatPersonName(name) {
  if (!name) return '—';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function formatStatus(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending review';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Rejected';
  return key.replace(/_/g, ' ') || '—';
}

function formatStatusShort(status) {
  const key = String(status || '').trim().toUpperCase();
  if (key === 'PENDING') return 'Pending';
  if (key === 'APPROVED') return 'Approved';
  if (key === 'REJECTED') return 'Rejected';
  return key.replace(/_/g, ' ') || '—';
}

function DetailRow({ label, value }) {
  return (
    <div className="tc-detail-row">
      <span className="tc-detail-label">{label}</span>
      <span className="tc-detail-value">{value || '—'}</span>
    </div>
  );
}

function DetailSection({ title, children }) {
  return (
    <section className="tc-detail-section">
      <h3 className="tc-detail-section-title">{title}</h3>
      <div className="tc-detail-list">{children}</div>
    </section>
  );
}

function LeaveClearanceViewModal({
  request,
  showStaff,
  reviewing,
  onClose,
  onViewPdf,
  onEdit,
  onApprove,
  onReject,
  onDelete,
  canMutate,
  canRevise,
  canReview,
}) {
  const durationLabel =
    request.days != null ? `${request.days} ${Number(request.days) === 1 ? 'day' : 'days'}` : '—';
  const hasReviewSection = request.status === 'APPROVED' || request.status === 'REJECTED';
  const isReturned = request.status === 'REJECTED';

  return (
    <div className="member-modal travel-clearance-view-modal leave-clearance-view-modal" role="dialog" aria-modal="true" aria-labelledby="lc-view-title" onClick={(e) => e.stopPropagation()}>
      <header className="tc-view-hero">
        <div className="tc-view-hero-top">
          <div className="tc-view-hero-text">
            <p className="tc-view-eyebrow">Leave clearance · Request #{request.id}</p>
            <h2 id="lc-view-title">{request.name}</h2>
            {request.title ? <p className="tc-view-subtitle">{request.title}</p> : null}
          </div>
          <button type="button" className="tc-view-close" aria-label="Close" onClick={onClose} disabled={reviewing}>×</button>
        </div>
        <div className="tc-view-hero-badges">
          <span className={`travel-clearance-status travel-clearance-status--${String(request.status || '').toLowerCase()}`}>
            <span className="travel-clearance-status-dot" aria-hidden="true" />
            {formatStatus(request.status)}
          </span>
          <span className="tc-view-chip">{formatLeaveType(request.leaveType)}</span>
          <span className="tc-view-chip">{formatDate(request.startDate)} – {formatDate(request.endDate)}</span>
          <span className="tc-view-chip">{durationLabel}</span>
        </div>
      </header>

      <div className="tc-view-scroll">
        {isReturned && request.rejectionReason ? (
          <div className="tc-rejection-notice" role="alert">
            <strong>Returned to staff for revision</strong>
            <p>
              {request.reviewerName
                ? `${formatPersonName(request.reviewerName)} requested the following changes before this can be approved:`
                : 'Please address the following feedback before resubmitting:'}
            </p>
            <blockquote>{request.rejectionReason}</blockquote>
            {canRevise ? (
              <p className="tc-rejection-notice-hint">Revise the request and resubmit it for review.</p>
            ) : null}
          </div>
        ) : null}

        <DetailSection title="Employee">
          <DetailRow label="Full name" value={request.name} />
          <DetailRow label="Title / position" value={request.title} />
          <DetailRow label="Department / unit" value={request.department} />
          {showStaff ? <DetailRow label="Submitted by" value={formatPersonName(request.staffName)} /> : null}
        </DetailSection>

        <DetailSection title="Leave details">
          <DetailRow label="Type of leave" value={formatLeaveType(request.leaveType)} />
          <DetailRow label="Reason" value={request.reason} />
          <DetailRow label="Start date" value={formatDate(request.startDate)} />
          <DetailRow label="End date" value={formatDate(request.endDate)} />
          <DetailRow label="Resumption date" value={formatDate(request.resumptionDate)} />
          <DetailRow label="Total days" value={durationLabel} />
        </DetailSection>

        <DetailSection title="Handover">
          <DetailRow label="Relieving officer" value={request.relievingOfficer} />
          <DetailRow label="Handover notes" value={request.handoverNotes} />
        </DetailSection>

        {(request.contactPhone || request.contactAddress) ? (
          <DetailSection title="Contact while on leave">
            <DetailRow label="Phone" value={request.contactPhone} />
            <DetailRow label="Address" value={request.contactAddress} />
          </DetailSection>
        ) : null}

        <DetailSection title="Official record">
          <DetailRow label="Done at Kigali on" value={formatDate(request.doneAtKigaliOn)} />
          <DetailRow label="Request submitted" value={formatSubmittedAt(request.createdAt)} />
          <DetailRow label="Last updated" value={formatSubmittedAt(request.updatedAt)} />
        </DetailSection>

        {hasReviewSection ? (
          <DetailSection title="Review outcome">
            <DetailRow label="Decision" value={request.status === 'APPROVED' ? 'Approved' : 'Returned for revision'} />
            <DetailRow label="Reviewed by" value={formatPersonName(request.reviewerName)} />
            <DetailRow label="Reviewed on" value={formatSubmittedAt(request.reviewedAt)} />
            {request.status === 'REJECTED' ? <DetailRow label="Feedback for staff" value={request.rejectionReason} /> : null}
          </DetailSection>
        ) : null}

        <section className="tc-detail-section tc-detail-section--document">
          <h3 className="tc-detail-section-title">Leave clearance form</h3>
          {request.hasPdf ? (
            <div className="tc-view-pdf-card">
              <div className="tc-view-pdf-icon" aria-hidden="true">
                <LcIcon d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z M14 2v6h6" size={24} />
              </div>
              <div className="tc-view-pdf-copy">
                <strong>{request.pdfFileName || 'leave-clearance.pdf'}</strong>
                <span>Official PDF attached to this request</span>
              </div>
              <button type="button" className="btn-primary tc-view-pdf-open" onClick={onViewPdf}>
                Open PDF
              </button>
            </div>
          ) : (
            <p className="tc-view-pdf-empty">No PDF attached.</p>
          )}
        </section>
      </div>

      <footer className="tc-view-toolbar">
        <button type="button" className="btn-secondary tc-view-toolbar-close" onClick={onClose} disabled={reviewing}>
          Close
        </button>
        <div className="tc-view-toolbar-actions">
          {canMutate ? (
            <>
              <button type="button" className="btn-primary" onClick={onEdit}>
                {canRevise ? 'Revise & resubmit' : 'Edit'}
              </button>
              <button type="button" className="btn-secondary tc-view-btn-danger-text" onClick={onDelete}>
                Delete
              </button>
            </>
          ) : null}
          {canReview && request.status === 'PENDING' ? (
            <>
              <button type="button" className="btn-danger" disabled={reviewing} onClick={onReject}>
                Return to staff
              </button>
              <button type="button" className="btn-primary" disabled={reviewing} onClick={onApprove}>
                Approve
              </button>
            </>
          ) : null}
        </div>
      </footer>
    </div>
  );
}

function getKigaliTodayIso() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage leave clearance requests.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function buildEmptyForm(currentUser) {
  const first = currentUser?.firstName?.trim() || '';
  const last = currentUser?.lastName?.trim() || '';
  return {
    name: [first, last].filter(Boolean).join(' '),
    title: '',
    department: '',
    leaveType: 'ANNUAL',
    reason: '',
    startDate: '',
    endDate: '',
    resumptionDate: '',
    days: 0,
    relievingOfficer: '',
    handoverNotes: '',
    contactPhone: '',
    contactAddress: '',
  };
}

function LcIcon({ d, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function buildLeavePdfForm(request) {
  return {
    name: request.name,
    title: request.title,
    department: request.department,
    leaveType: request.leaveType,
    reason: request.reason,
    startDate: request.startDate,
    endDate: request.endDate,
    resumptionDate: request.resumptionDate,
    days: request.days,
    relievingOfficer: request.relievingOfficer,
    handoverNotes: request.handoverNotes,
    contactPhone: request.contactPhone,
    contactAddress: request.contactAddress,
  };
}

function buildLeavePdfOptions(request) {
  return {
    doneAtKigaliOn: request.doneAtKigaliOn,
    status: request.status,
    reviewerName: request.reviewerName,
    reviewedAt: request.reviewedAt,
    rejectionReason: request.rejectionReason,
  };
}

export default function LeaveClearancePage({
  embedded = false,
  currentUserId = null,
  currentUser = null,
  isReviewer = false,
  canSubmit = true,
}) {
  const [searchParams] = useSearchParams();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl === 'PENDING' || fromUrl === 'APPROVED' || fromUrl === 'REJECTED' || fromUrl === 'ALL') {
      return fromUrl;
    }
    return isReviewer ? 'PENDING' : 'ALL';
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionTarget, setActionTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(() => buildEmptyForm(currentUser));
  const [pdfViewer, setPdfViewer] = useState(null);

  const doneAtKigaliOn = useMemo(() => getKigaliTodayIso(), []);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function downloadRequestPdf(request) {
    await downloadLeaveClearanceFormPdf(buildLeavePdfForm(request), buildLeavePdfOptions(request));
  }

  async function openSavedPdfViewer(request) {
    const fileName = request.pdfFileName || 'leave-clearance.pdf';
    setPdfViewer({
      title: `${request.name || 'Leave clearance'} — ${formatStatus(request.status)}`,
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadRequestPdf(request),
    });
    try {
      const pdf = await generateLeaveClearancePdf(buildLeavePdfForm(request), buildLeavePdfOptions(request));
      const blob = pdf.blob;
      const blobUrl = URL.createObjectURL(blob);
      setPdfViewer((prev) => (prev ? { ...prev, blobUrl, loading: false } : null));
    } catch (e) {
      setPdfViewer((prev) => (prev ? { ...prev, loading: false, error: normalizeError(e) } : null));
    }
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const data = await listLeaveClearances();
      setRequests(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load leave clearance requests');
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [clearFeedback, showFeedback]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const fromUrl = String(searchParams.get('status') || '').trim().toUpperCase();
    if (fromUrl === 'PENDING' || fromUrl === 'APPROVED' || fromUrl === 'REJECTED' || fromUrl === 'ALL') {
      setStatusFilter(fromUrl);
    }
  }, [searchParams]);

  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter((r) => r.status === 'PENDING').length;
    const approved = requests.filter((r) => r.status === 'APPROVED').length;
    const rejected = requests.filter((r) => r.status === 'REJECTED').length;
    return { total, pending, approved, rejected };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    let rows = requests;
    if (statusFilter !== 'ALL') {
      rows = rows.filter((r) => r.status === statusFilter);
    }
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      [
        r.name,
        r.title,
        r.department,
        r.leaveType,
        formatLeaveType(r.leaveType),
        r.reason,
        r.relievingOfficer,
        r.staffName,
        r.status,
        formatStatus(r.status),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [requests, query, statusFilter]);

  function openCreateModal() {
    setEditingRequest(null);
    setForm(buildEmptyForm(currentUser));
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(request) {
    setEditingRequest(request);
    setForm({
      name: request.name || '',
      title: request.title || '',
      department: request.department || '',
      leaveType: request.leaveType || 'ANNUAL',
      reason: request.reason || '',
      startDate: request.startDate || '',
      endDate: request.endDate || '',
      resumptionDate: request.resumptionDate || '',
      days: request.days ?? computeLeaveDays(request.startDate, request.endDate),
      relievingOfficer: request.relievingOfficer || '',
      handoverNotes: request.handoverNotes || '',
      contactPhone: request.contactPhone || '',
      contactAddress: request.contactAddress || '',
    });
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'startDate' || name === 'endDate') {
        next.days = computeLeaveDays(
          name === 'startDate' ? value : prev.startDate,
          name === 'endDate' ? value : prev.endDate
        );
      }
      return next;
    });
  }

  function validateForm() {
    if (!form.name.trim()) return 'Name is required.';
    if (!form.title.trim()) return 'Title is required.';
    if (!form.leaveType) return 'Type of leave is required.';
    if (!form.reason.trim()) return 'Reason is required.';
    if (!form.startDate) return 'Start date is required.';
    if (!form.endDate) return 'End date is required.';
    if (form.endDate < form.startDate) return 'End date must be on or after start date.';
    if (form.resumptionDate && form.resumptionDate < form.endDate) {
      return 'Resumption date must be on or after end date.';
    }
    if (!form.days || form.days < 1) return 'Days must match the leave period.';
    if (!form.relievingOfficer.trim()) return 'Relieving officer is required.';
    return null;
  }

  async function buildPayload() {
    const pdf = await generateLeaveClearancePdf(form, {
      doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
      status: editingRequest?.status || 'PENDING',
      reviewerName: editingRequest?.reviewerName,
      reviewedAt: editingRequest?.reviewedAt,
      rejectionReason: editingRequest?.rejectionReason,
    });
    return {
      name: form.name.trim(),
      title: form.title.trim(),
      department: form.department.trim() || null,
      leaveType: form.leaveType,
      reason: form.reason.trim(),
      startDate: form.startDate,
      endDate: form.endDate,
      resumptionDate: form.resumptionDate || null,
      days: form.days,
      relievingOfficer: form.relievingOfficer.trim(),
      handoverNotes: form.handoverNotes.trim() || null,
      contactPhone: form.contactPhone.trim() || null,
      contactAddress: form.contactAddress.trim() || null,
      pdfFileName: pdf.fileName,
      pdfContentType: pdf.contentType,
      pdfBase64: pdf.pdfBase64,
    };
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    clearFeedback();

    const validationError = validateForm();
    if (validationError) {
      showFeedback(validationError, VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload();
      if (editingRequest?.id != null) {
        await updateLeaveClearance(String(editingRequest.id), payload);
      } else {
        await createLeaveClearance(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(
        normalizeError(err),
        editingRequest ? 'Could not update leave clearance' : 'Could not submit leave clearance'
      );
    } finally {
      setSaving(false);
    }
  }

  async function onDownloadDraft() {
    clearFeedback();
    const validationError = validateForm();
    if (validationError) {
      showFeedback(validationError, VALIDATION_FEEDBACK_TITLE);
      return;
    }
    try {
      await downloadLeaveClearanceFormPdf(form, {
        doneAtKigaliOn: editingRequest?.doneAtKigaliOn || doneAtKigaliOn,
        status: editingRequest?.status || 'PENDING',
        reviewerName: editingRequest?.reviewerName,
        reviewedAt: editingRequest?.reviewedAt,
        rejectionReason: editingRequest?.rejectionReason,
      });
    } catch {
      showFeedback('Could not generate PDF.', 'Download failed');
    }
  }

  async function onDelete(request) {
    try {
      await deleteLeaveClearance(String(request.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete leave clearance');
    }
  }

  function canMutateRequest(request) {
    if (currentUser?.role === 'ADMIN') return true;
    if (request.status === 'APPROVED') return false;
    const isOwner = Number(request.staffId) === Number(currentUserId);
    if (request.status === 'REJECTED' || request.status === 'PENDING') return isOwner;
    return false;
  }

  function canReviseRequest(request) {
    return canMutateRequest(request) && request.status === 'REJECTED';
  }

  async function onApprove(request) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewLeaveClearance(String(request.id), { approved: true });
      setActionTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve request');
    } finally {
      setReviewing(false);
    }
  }

  async function submitRejection(e) {
    e.preventDefault();
    if (!rejectReason.trim()) {
      showFeedback('Feedback is required when returning a request to staff.', VALIDATION_FEEDBACK_TITLE);
      return;
    }
    if (rejectReason.trim().length < 10) {
      showFeedback('Please explain what must be changed (at least 10 characters).', VALIDATION_FEEDBACK_TITLE);
      return;
    }
    setReviewing(true);
    clearFeedback();
    try {
      await reviewLeaveClearance(String(rejectTarget.id), {
        approved: false,
        rejectionReason: rejectReason.trim(),
      });
      setRejectTarget(null);
      setRejectReason('');
      setActionTarget(null);
      await fetchData();
    } catch (err) {
      showFeedback(normalizeError(err), 'Could not reject request');
    } finally {
      setReviewing(false);
    }
  }

  return (
    <>
      <main className={`members-page travel-clearance-page leave-clearance-page${embedded ? ' members-embedded' : ''}${isReviewer ? ' travel-clearance-page--reviewer' : ''}`}>
        <div className="members-shell">
          {!embedded ? (
            <header className="members-header">
              <div className="travel-clearance-header-text">
                <h1>Leave clearance</h1>
                <p>Submit leave clearance requests and track approval feedback.</p>
              </div>
              {canSubmit ? (
                <div className="members-header-actions">
                  <button type="button" className="btn-primary" onClick={openCreateModal}>
                    <LcIcon d="M12 5v14M5 12h14" size={16} />
                    New request
                  </button>
                </div>
              ) : null}
            </header>
          ) : null}

          <section className="travel-clearance-kpi" aria-label="Leave clearance statistics">
            <article className={`travel-clearance-kpi-card travel-clearance-kpi-card--pending${stats.pending ? '' : ''}`}>
              <span className="travel-clearance-kpi-icon" aria-hidden="true">
                <LcIcon d="M12 8v4l3 3M12 22a10 10 0 100-20 10 10 0 000 20z" />
              </span>
              <span className="travel-clearance-kpi-label">Pending</span>
              <strong>{stats.pending}</strong>
            </article>
            <article className="travel-clearance-kpi-card travel-clearance-kpi-card--ok">
              <span className="travel-clearance-kpi-icon" aria-hidden="true">
                <LcIcon d="M20 6L9 17l-5-5" />
              </span>
              <span className="travel-clearance-kpi-label">Approved</span>
              <strong>{stats.approved}</strong>
            </article>
            <article className="travel-clearance-kpi-card travel-clearance-kpi-card--rejected">
              <span className="travel-clearance-kpi-icon" aria-hidden="true">
                <LcIcon d="M18 6L6 18M6 6l12 12" />
              </span>
              <span className="travel-clearance-kpi-label">Rejected</span>
              <strong>{stats.rejected}</strong>
            </article>
            <article className="travel-clearance-kpi-card travel-clearance-kpi-card--total">
              <span className="travel-clearance-kpi-icon" aria-hidden="true">
                <LcIcon d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" />
              </span>
              <span className="travel-clearance-kpi-label">{isReviewer ? 'Total requests' : 'My requests'}</span>
              <strong>{stats.total}</strong>
            </article>
          </section>

          <div className="travel-clearance-toolbar">
            <div className="travel-clearance-search-wrap">
              <LcIcon d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z" size={16} />
              <input
                type="search"
                placeholder="Search by name, leave type, reason, relieving officer…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search leave clearance requests"
              />
            </div>
            <select
              className="travel-clearance-filter-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="ALL">All statuses</option>
              <option value="PENDING">Pending review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
            {canSubmit && embedded ? (
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                <LcIcon d="M12 5v14M5 12h14" size={16} />
                New request
              </button>
            ) : null}
          </div>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading leave clearance requests…</p>
            ) : filteredRequests.length === 0 ? (
              <div className="travel-clearance-empty">
                <span className="travel-clearance-empty-icon" aria-hidden="true">
                  <LcIcon d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" size={28} />
                </span>
                <h3>No leave clearance requests</h3>
                <p>
                  {canSubmit
                    ? 'Start by submitting your first leave clearance request. You can download the official PDF before sending it for review.'
                    : 'No requests match your current search or filter.'}
                </p>
                {canSubmit ? (
                  <button type="button" className="btn-primary" onClick={openCreateModal}>
                    <LcIcon d="M12 5v14M5 12h14" size={16} />
                    New request
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="members-table-wrap">
                <table className="travel-clearance-table">
                  <colgroup>
                    <col className="leave-clearance-col-employee" />
                    <col className="leave-clearance-col-type" />
                    <col className="leave-clearance-col-start" />
                    <col className="leave-clearance-col-status" />
                    <col className="leave-clearance-col-action" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Employee</th>
                      <th scope="col">Leave type</th>
                      <th scope="col">Start date</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="travel-clearance-col-action-head">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.map((r) => (
                      <tr key={r.id}>
                        <td data-label="Employee" className="travel-clearance-cell-traveler">
                          <strong className="travel-clearance-traveler-name" title={r.name}>{r.name}</strong>
                        </td>
                        <td data-label="Leave type" className="travel-clearance-cell-destination leave-clearance-cell-type">
                          <span className="travel-clearance-destination-text" title={formatLeaveType(r.leaveType)}>
                            {formatLeaveType(r.leaveType)}
                          </span>
                        </td>
                        <td data-label="Start date" className="travel-clearance-cell-departure">
                          <time dateTime={r.startDate || undefined}>{formatDate(r.startDate)}</time>
                        </td>
                        <td data-label="Status" className="travel-clearance-cell-status">
                          <span className={`travel-clearance-status travel-clearance-status--${String(r.status || '').toLowerCase()}`}>
                            <span className="travel-clearance-status-dot" aria-hidden="true" />
                            {formatStatusShort(r.status)}
                          </span>
                        </td>
                        <td data-label="Details" className="travel-clearance-cell-action">
                          <button type="button" className="travel-clearance-view-btn" onClick={() => setActionTarget(r)}>
                            <LcIcon d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z M12 15a3 3 0 100-6 3 3 0 000 6z" size={15} />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>

      {isModalOpen ? (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div className="member-modal travel-clearance-modal" role="dialog" aria-modal="true" aria-labelledby="leave-clearance-modal-title" onClick={(e) => e.stopPropagation()}>
            <header className="travel-clearance-modal-header">
              <div className="travel-clearance-modal-head">
                <span className="travel-clearance-modal-badge" aria-hidden="true">
                  <LcIcon d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z" size={22} />
                </span>
                <div>
                  <h2 id="leave-clearance-modal-title">
                    {editingRequest?.status === 'REJECTED'
                      ? 'Revise leave clearance'
                      : editingRequest
                        ? 'Edit leave clearance'
                        : 'Leave clearance request'}
                  </h2>
                  <p>
                    {editingRequest?.status === 'REJECTED'
                      ? 'Address the reviewer feedback, update the form, then resubmit for approval.'
                      : 'Fill in the official leave clearance form. Days are calculated automatically from your selected dates.'}
                  </p>
                </div>
              </div>
              <button type="button" className="member-modal-close" aria-label="Close" onClick={closeModal} disabled={saving}>×</button>
            </header>
            <form className="member-form travel-clearance-form" onSubmit={onSubmit}>
              {editingRequest?.status === 'REJECTED' && editingRequest.rejectionReason ? (
                <div className="tc-rejection-notice tc-rejection-notice--compact" role="status">
                  <strong>Reviewer feedback</strong>
                  <blockquote>{editingRequest.rejectionReason}</blockquote>
                </div>
              ) : null}
              <section className="travel-clearance-form-section">
                <h3 className="travel-clearance-form-section-title">Employee details</h3>
                <div className="travel-clearance-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Name</span>
                    <input name="name" value={form.name} onChange={onFieldChange} placeholder="Full name" required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Title</span>
                    <input name="title" value={form.title} onChange={onFieldChange} placeholder="Job title or position" required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Department / unit</span>
                    <input name="department" value={form.department} onChange={onFieldChange} placeholder="Optional" />
                  </label>
                </div>
              </section>

              <section className="travel-clearance-form-section">
                <h3 className="travel-clearance-form-section-title">Leave details</h3>
                <div className="travel-clearance-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Type of leave</span>
                    <select name="leaveType" value={form.leaveType} onChange={onFieldChange} required>
                      {LEAVE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="travel-clearance-form-grid travel-clearance-form-grid--full">
                  <label className="member-form-field">
                    <span className="member-form-label">Reason</span>
                    <textarea name="reason" rows={3} value={form.reason} onChange={onFieldChange} placeholder="Describe the reason for leave" required />
                  </label>
                </div>
                <div className="travel-clearance-trip-panel">
                  <label className="member-form-field">
                    <span className="member-form-label">Start date</span>
                    <input type="date" name="startDate" value={form.startDate} onChange={onFieldChange} required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">End date</span>
                    <input type="date" name="endDate" value={form.endDate} onChange={onFieldChange} required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Resumption date</span>
                    <input type="date" name="resumptionDate" value={form.resumptionDate} onChange={onFieldChange} />
                  </label>
                  <label className="member-form-field travel-clearance-days-field">
                    <span className="member-form-label">Days</span>
                    <input name="days" value={form.days || ''} readOnly aria-readonly="true" />
                  </label>
                </div>
              </section>

              <section className="travel-clearance-form-section">
                <h3 className="travel-clearance-form-section-title">Handover</h3>
                <div className="travel-clearance-form-grid travel-clearance-form-grid--full">
                  <label className="member-form-field">
                    <span className="member-form-label">Relieving officer</span>
                    <input name="relievingOfficer" value={form.relievingOfficer} onChange={onFieldChange} placeholder="Name of person covering duties" required />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Handover notes</span>
                    <textarea name="handoverNotes" rows={2} value={form.handoverNotes} onChange={onFieldChange} placeholder="Optional notes on work handover" />
                  </label>
                </div>
              </section>

              <section className="travel-clearance-form-section">
                <h3 className="travel-clearance-form-section-title">Contact while on leave</h3>
                <div className="travel-clearance-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Phone</span>
                    <input name="contactPhone" value={form.contactPhone} onChange={onFieldChange} placeholder="Optional" />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Address</span>
                    <input name="contactAddress" value={form.contactAddress} onChange={onFieldChange} placeholder="Optional" />
                  </label>
                </div>
              </section>

              <div className="travel-clearance-kigali-banner">
                <LcIcon d="M12 2a7 7 0 00-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 00-7-7z M12 11a2 2 0 100-4 2 2 0 000 4" size={18} />
                <span>
                  Done at Kigali on <strong>{formatDate(editingRequest?.doneAtKigaliOn || doneAtKigaliOn)}</strong>
                  {' '}— added automatically to the official form.
                </span>
              </div>

              <div className="travel-clearance-modal-footer">
                <p className="travel-clearance-modal-footer-hint">
                  Preview or download the PDF before submitting. The completed form is stored with your request.
                </p>
                <div className="travel-clearance-modal-actions">
                  <button type="button" className="btn-view" onClick={onDownloadDraft} disabled={saving}>
                    <LcIcon d="M12 3v12M8 11l4 4 4-4M5 21h14" size={15} />
                    Download PDF
                  </button>
                  <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    <LcIcon d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" size={15} />
                    {saving
                      ? 'Saving…'
                      : editingRequest?.status === 'REJECTED'
                        ? 'Resubmit for review'
                        : editingRequest
                          ? 'Update request'
                          : 'Submit request'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {actionTarget ? (
        <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && setActionTarget(null)}>
          <LeaveClearanceViewModal
            request={actionTarget}
            showStaff={isReviewer}
            reviewing={reviewing}
            onClose={() => !reviewing && setActionTarget(null)}
            onViewPdf={() => openSavedPdfViewer(actionTarget)}
            onEdit={() => { setActionTarget(null); openEditModal(actionTarget); }}
            onApprove={() => onApprove(actionTarget)}
            onReject={() => {
              setRejectTarget(actionTarget);
              setRejectReason('');
              setActionTarget(null);
            }}
            onDelete={() => { setDeleteTarget(actionTarget); setActionTarget(null); }}
            canMutate={canMutateRequest(actionTarget)}
            canRevise={canReviseRequest(actionTarget)}
            canReview={isReviewer}
          />
        </div>
      ) : null}

      {rejectTarget ? (
        <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && setRejectTarget(null)}>
          <div className="member-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="member-modal-header">
              <h2>Return request to staff</h2>
              <button type="button" className="member-modal-close" aria-label="Close" onClick={() => !reviewing && setRejectTarget(null)}>×</button>
            </header>
            <form className="member-form" onSubmit={submitRejection}>
              <p className="member-form-help">
                Explain what the staff member must change. The request will be sent back to them so they can revise and resubmit.
              </p>
              <label className="member-form-field">
                <span className="member-form-label">Feedback for staff</span>
                <textarea
                  rows={4}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Describe what needs to be corrected before approval…"
                  minLength={10}
                  required
                />
              </label>
              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={() => !reviewing && setRejectTarget(null)} disabled={reviewing}>
                  Cancel
                </button>
                <button type="submit" className="btn-danger" disabled={reviewing}>
                  {reviewing ? 'Returning…' : 'Return to staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="member-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="member-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <header className="member-modal-header">
              <h2>Delete leave clearance?</h2>
            </header>
            <p>This will permanently remove the request for {deleteTarget.name}.</p>
            <div className="member-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-danger" onClick={() => onDelete(deleteTarget)}>Delete</button>
            </div>
          </div>
        </div>
      ) : null}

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

      <FeedbackModal feedback={feedback} onClose={clearFeedback} />
    </>
  );
}
