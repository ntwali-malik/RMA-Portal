import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createStaffWeeklyReport,
  deleteStaffWeeklyReport,
  downloadStaffWeeklyReportPdf,
  fetchStaffWeeklyReportPdfBlob,
  listStaffWeeklyReports,
  reviewStaffWeeklyReport,
  updateStaffWeeklyReport,
} from '../services/staffWeeklyReportService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import {
  buildRecentWeekOptions,
  formatWeekRange,
  getMondayIso,
  getSundayIso,
  isCurrentWeek,
} from '../utils/weekUtils';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  Field,
  Icon,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  SkeletonRows,
  Spinner,
  btn,
  cx,
  inputBase,
  textareaMd,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

const SUMMARY_MAX = 2000;

const STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending review' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Returned' },
];

const STATUS_TONES = {
  PENDING: { tone: 'warning', icon: 'clock' },
  APPROVED: { tone: 'success', icon: 'tick' },
  REJECTED: { tone: 'danger', icon: 'back' },
};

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

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPersonName(name) {
  if (!name) return '—';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

function initialsOf(name) {
  return (
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?'
  );
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to manage weekly reports.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

/** Days left in the current Monday–Sunday week, today included (Mon = 7 … Sun = 1). */
function daysLeftThisWeek() {
  const day = new Date().getDay();
  return day === 0 ? 1 : 8 - day;
}

function statusFromSearch(search) {
  const value = new URLSearchParams(search || '').get('status');
  const key = String(value || '').toUpperCase();
  return STATUS_FILTERS.some((f) => f.id === key) ? key : 'ALL';
}

const emptyForm = {
  weekStart: getMondayIso(),
  summary: '',
};

/* ---------- small pieces ---------- */

function StatusBadge({ status }) {
  const key = String(status || '').toUpperCase();
  const meta = STATUS_TONES[key] || { tone: 'neutral' };
  return <Badge tone={meta.tone} icon={meta.icon}>{formatSubmissionStatusShort(status)}</Badge>;
}

function StatTile({ label, value, hint, icon, tone = 'default', onClick, active = false }) {
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-primary-soft text-primary' },
    success: { value: 'text-success', icon: 'bg-success-bg text-success' },
    warning: { value: 'text-warning', icon: 'bg-warning-bg text-warning' },
    danger: { value: 'text-danger', icon: 'bg-danger-bg text-danger' },
  }[tone];
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      className={cx(
        'flex w-full min-w-0 items-center gap-3 rounded-rma border bg-surface p-4 text-left shadow-rma transition',
        active ? 'border-primary ring-4 ring-primary/10' : 'border-border',
        onClick && 'cursor-pointer hover:border-border-strong'
      )}
    >
      <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tones.icon)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</span>
        <span className={cx('mt-0.5 block truncate text-lg font-bold tabular-nums', tones.value)}>{value}</span>
        {hint ? <span className="block truncate text-xs text-ink-muted">{hint}</span> : null}
      </span>
    </Tag>
  );
}

function PdfChip({ name, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={name || 'View weekly report'}
      className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-heading transition hover:border-primary-border hover:bg-primary-soft hover:text-primary-hover"
    >
      <span className="grid h-6 w-8 shrink-0 place-items-center rounded-md bg-danger-bg text-[9px] font-extrabold tracking-wide text-danger">PDF</span>
      <span className="truncate">{name || 'View report'}</span>
    </button>
  );
}

function RejectionNotice({ reviewerName, rejectionReason, canRevise }) {
  if (!rejectionReason) return null;
  return (
    <div role="alert" className="rounded-rma border border-danger-border bg-danger-bg px-4 py-3 text-sm">
      <p className="m-0 flex items-center gap-2 font-bold text-danger">
        <Icon name="alert" /> Returned to staff for revision
      </p>
      <p className="m-0 mt-1 text-ink">
        {reviewerName
          ? `${reviewerName} requested the following changes before this report can be approved:`
          : 'Please address the following feedback before resubmitting:'}
      </p>
      <blockquote className="m-0 mt-2 whitespace-pre-wrap rounded-lg border-0 border-l-4 border-solid border-danger bg-surface px-3 py-2 text-ink-heading">
        {rejectionReason}
      </blockquote>
      {canRevise ? <p className="m-0 mt-2 text-xs font-semibold text-danger">Revise the report and resubmit it for review.</p> : null}
    </div>
  );
}

function DetailRow({ label, children }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted sm:w-36 sm:shrink-0">{label}</dt>
      <dd className="m-0 min-w-0 text-sm text-ink-heading">{children}</dd>
    </div>
  );
}

function WeeklyReportViewModal({
  report,
  isReviewer = false,
  reviewing = false,
  canMutate = false,
  canRevise = false,
  canReviewReports = false,
  onClose,
  onEdit,
  onDelete,
  onApprove,
  onReturn,
  onOpenPdf,
}) {
  const weekLabel = report ? formatWeekRange(report.weekStart, report.weekEnd) : '';
  const staffLabel = report ? formatPersonName(report.staffName) : '';
  /** E.S. / Chairman view the register but do not review — Status is not needed. */
  const showStatus = !isReviewer || canReviewReports;
  const canReview = canReviewReports && report?.submissionStatus === 'PENDING';
  const close = () => !reviewing && onClose();

  return (
    <Modal open={Boolean(report)} onClose={close} labelledBy="wr-view-title" size="max-w-2xl">
      {report ? (
        <>
          <ModalHeader
            id="wr-view-title"
            icon="file"
            title={weekLabel}
            subtitle={[
              isReviewer ? staffLabel : 'Weekly report',
              isCurrentWeek(report.weekStart) ? 'This week' : null,
              report.staffFunction || null,
            ].filter(Boolean).join(' · ')}
            aside={showStatus ? <span className="mt-1.5"><StatusBadge status={report.submissionStatus} /></span> : null}
            onClose={close}
          />
          <ModalBody>
            {showStatus && report.submissionStatus === 'REJECTED' ? (
              <RejectionNotice reviewerName={report.reviewerName} rejectionReason={report.rejectionReason} canRevise={canRevise} />
            ) : null}

            <section>
              <h4 className="m-0 mb-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Report details</h4>
              <dl className="m-0 divide-y divide-border rounded-rma border border-border px-4">
                <DetailRow label="Week">{weekLabel}</DetailRow>
                {isReviewer ? (
                  <DetailRow label="Staff member">
                    <span className="inline-flex items-center gap-2">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">{initialsOf(staffLabel)}</span>
                      {staffLabel}
                    </span>
                  </DetailRow>
                ) : null}
                {isReviewer ? (
                  <DetailRow label="Function">
                    {report.staffFunction ? <Badge tone="primary">{report.staffFunction}</Badge> : <span className="text-ink-faint">Unassigned</span>}
                  </DetailRow>
                ) : null}
                <DetailRow label="Last updated">
                  <time dateTime={report.updatedAt || report.createdAt || undefined}>
                    {formatSubmittedAt(report.updatedAt || report.createdAt)}
                  </time>
                </DetailRow>
                {showStatus && report.reviewerName ? <DetailRow label="Reviewed by">{report.reviewerName}</DetailRow> : null}
                <DetailRow label="PDF">
                  {report.hasPdf ? (
                    <PdfChip name={report.pdfFileName} onClick={() => onOpenPdf?.(report)} />
                  ) : (
                    <span className="text-ink-faint">No file attached</span>
                  )}
                </DetailRow>
              </dl>
            </section>

            <section>
              <h4 className="m-0 mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Summary</h4>
              <p
                className={cx(
                  'm-0 whitespace-pre-wrap rounded-rma bg-canvas px-4 py-3 text-sm leading-relaxed',
                  report.summary?.trim() ? 'text-ink-heading' : 'italic text-ink-faint'
                )}
              >
                {report.summary?.trim() || 'No summary recorded.'}
              </p>
            </section>
          </ModalBody>
          <ModalFooter className="sm:justify-between">
            <button type="button" className={btn('secondary')} onClick={close} disabled={reviewing}>Close</button>
            {canMutate || canReview ? (
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                {canMutate ? (
                  <>
                    <button type="button" className={btn('dangerGhost')} onClick={onDelete} disabled={reviewing}>
                      <Icon name="trash" /> Delete
                    </button>
                    <button type="button" className={btn('secondary')} onClick={onEdit} disabled={reviewing}>
                      <Icon name="edit" /> {report.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit'}
                    </button>
                  </>
                ) : null}
                {canReview ? (
                  <>
                    <button type="button" className={btn('danger')} onClick={onReturn} disabled={reviewing}>
                      <Icon name="back" /> Return to staff
                    </button>
                    <button type="button" className={btn('primary')} onClick={onApprove} disabled={reviewing}>
                      {reviewing ? <Spinner /> : <Icon name="tick" />} Approve
                    </button>
                  </>
                ) : null}
              </div>
            ) : null}
          </ModalFooter>
        </>
      ) : null}
    </Modal>
  );
}

/* ---------- page ---------- */

export default function WeeklyReportsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  canSubmit = true,
  currentUser = null,
  canReviewReports = false,
}) {
  const location = useLocation();
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => statusFromSearch(location.search));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingReport, setEditingReport] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewReport, setViewReport] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfDragActive, setPdfDragActive] = useState(false);
  const [pdfViewer, setPdfViewer] = useState(null);
  const pdfInputRef = useRef(null);

  const weekOptions = useMemo(() => buildRecentWeekOptions(), []);
  const currentWeekStart = useMemo(() => getMondayIso(), []);
  /** E.S. / Chairman view the register but do not review — Status is not actionable for them. */
  const showStatusColumn = !isReviewer || canReviewReports;

  // Notification links open this page with ?status=PENDING / REJECTED.
  useEffect(() => {
    setStatusFilter(statusFromSearch(location.search));
  }, [location.search]);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openSavedPdfViewer(report) {
    const fileName = report.pdfFileName || 'weekly-report.pdf';
    setPdfViewer({
      title: formatWeekRange(report.weekStart, report.weekEnd),
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadStaffWeeklyReportPdf(report.id, fileName),
    });
    try {
      const blob = await fetchStaffWeeklyReportPdfBlob(report.id);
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
      const data = await listStaffWeeklyReports();
      setReports(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load weekly reports');
      setReports([]);
    } finally {
      setLoading(false);
    }
  }, [clearFeedback, showFeedback]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const currentWeekReport = useMemo(() => {
    if (isReviewer) return null;
    return reports.find(
      (r) => r.weekStart === currentWeekStart && Number(r.staffId) === Number(currentUserId)
    ) || null;
  }, [reports, currentWeekStart, currentUserId, isReviewer]);

  const currentWeekCount = useMemo(
    () => reports.filter((r) => r.weekStart === currentWeekStart).length,
    [reports, currentWeekStart]
  );

  const stats = useMemo(() => {
    const total = reports.length;
    const withPdf = reports.filter((r) => r.hasPdf).length;
    const now = new Date();
    const thisMonth = reports.filter((r) => {
      if (!r.weekStart) return false;
      const d = new Date(`${r.weekStart}T12:00:00`);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
    const byStatus = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    reports.forEach((r) => {
      const key = String(r.submissionStatus || '').toUpperCase();
      if (byStatus[key] != null) byStatus[key] += 1;
    });
    return { total, withPdf, thisMonth, byStatus, currentSubmitted: Boolean(currentWeekReport), currentWeekCount };
  }, [reports, currentWeekReport, currentWeekCount]);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      const statusOk = !showStatusColumn || statusFilter === 'ALL'
        || String(r.submissionStatus || '').toUpperCase() === statusFilter;
      if (!statusOk) return false;
      if (!q) return true;
      return [
        r.staffName,
        r.staffFunction,
        r.summary,
        r.weekStart,
        r.weekEnd,
        formatWeekRange(r.weekStart, r.weekEnd),
        r.pdfFileName,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [reports, query, statusFilter, showStatusColumn]);

  function openCreateModal() {
    setEditingReport(null);
    setForm({ ...emptyForm, weekStart: currentWeekStart });
    setPdfFile(null);
    setPdfDragActive(false);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(report) {
    setEditingReport(report);
    setForm({
      weekStart: report.weekStart || currentWeekStart,
      summary: report.summary || '',
    });
    setPdfFile(null);
    setPdfDragActive(false);
    if (pdfInputRef.current) pdfInputRef.current.value = '';
    clearFeedback();
    setIsModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showFeedback('Please choose a PDF weekly report.', VALIDATION_FEEDBACK_TITLE);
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

  function clearPdfSelection() {
    setPdfFile(null);
    if (pdfInputRef.current) {
      pdfInputRef.current.value = '';
    }
  }

  function onPdfDrop(e) {
    e.preventDefault();
    setPdfDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    onPdfSelected({ target: { files: [file], value: '' } });
  }

  const selectedWeekEnd = useMemo(() => getSundayIso(form.weekStart), [form.weekStart]);

  async function buildPayload() {
    const payload = {
      weekStart: form.weekStart,
      summary: form.summary.trim() || null,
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

    if (!form.weekStart) {
      showFeedback('Select the week you are reporting on.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!editingReport && !pdfFile) {
      showFeedback('Attach your weekly report PDF.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload();
      if (editingReport?.id != null) {
        await updateStaffWeeklyReport(String(editingReport.id), payload);
      } else {
        await createStaffWeeklyReport(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(
        normalizeError(err),
        editingReport ? 'Could not update weekly report' : 'Could not submit weekly report'
      );
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(report) {
    setDeleting(true);
    try {
      await deleteStaffWeeklyReport(String(report.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      setDeleteTarget(null);
      showFeedback(normalizeError(e), 'Could not delete weekly report');
    } finally {
      setDeleting(false);
    }
  }

  function canMutateReport(report) {
    return canMutateOwnReport(report, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(report) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewStaffWeeklyReport(String(report.id), { approved: true });
      setViewReport(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve weekly report');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedbackText) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewStaffWeeklyReport(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedbackText,
      });
      setReturnTarget(null);
      setViewReport(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return weekly report');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredReports.map((r) => ({
        week: formatWeekRange(r.weekStart, r.weekEnd),
        staffName: r.staffName || '—',
        staffFunction: r.staffFunction || '—',
        summary: r.summary || '—',
        report: r.hasPdf ? r.pdfFileName || 'Attached' : '—',
        status: formatSubmissionStatusShort(r.submissionStatus),
        submitted: formatSubmittedAt(r.updatedAt || r.createdAt),
      })),
    [filteredReports]
  );

  const exportColumns = useMemo(() => {
    const cols = [{ key: 'week', label: 'Week' }];
    if (isReviewer) {
      cols.push(
        { key: 'staffName', label: 'Staff member' },
        { key: 'staffFunction', label: 'Function' }
      );
    }
    cols.push(
      { key: 'summary', label: 'Summary' },
      { key: 'report', label: 'Report PDF' }
    );
    if (showStatusColumn) cols.push({ key: 'status', label: 'Status' });
    cols.push({ key: 'submitted', label: 'Last updated' });
    return cols;
  }, [isReviewer, showStatusColumn]);

  const exportMeta = useMemo(() => {
    const filters = {};
    if (showStatusColumn && statusFilter !== 'ALL') {
      filters.Status = STATUS_FILTERS.find((f) => f.id === statusFilter)?.label || statusFilter;
    }
    if (query.trim()) filters.Search = query.trim();
    return {
      title: isReviewer ? 'Staff weekly reports register' : 'My weekly reports',
      subtitle: 'Weekly activity summaries with uploaded PDF reports (Monday – Sunday).',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters,
    };
  }, [currentUser, isReviewer, query, statusFilter, showStatusColumn]);

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'staff_weekly_reports' : 'my_weekly_reports',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'staff_weekly_reports' : 'my_weekly_reports',
    });
  }

  const usedWeekStarts = useMemo(
    () =>
      new Set(
        reports
          .filter((r) => Number(r.staffId) === Number(currentUserId))
          .map((r) => r.weekStart)
      ),
    [reports, currentUserId]
  );

  const currentWeekLabel = formatWeekRange(currentWeekStart, getSundayIso(currentWeekStart));
  const daysLeft = daysLeftThisWeek();
  const hasFilters = query.trim() !== '' || (showStatusColumn && statusFilter !== 'ALL');
  const thClass = 'whitespace-nowrap px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const formTitle = editingReport?.submissionStatus === 'REJECTED'
    ? 'Revise weekly report'
    : editingReport ? 'Update weekly report' : 'Submit weekly report';

  return (
    <>
      <main
        className={cx(
          'tw w-full font-sans text-ink',
          // Embedded: fill the dashboard column under the top bar and scroll on its own.
          embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
        )}
      >
        <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
          {/* Header */}
          <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">
                {isReviewer ? 'Staff weekly reports' : 'My weekly reports'}
              </h2>
              <p className="m-0 mt-1 max-w-2xl text-sm text-ink-muted">
                {isReviewer
                  ? 'Review weekly activity reports submitted by RMA staff. Each report covers Monday through Sunday and includes a PDF.'
                  : 'Submit your weekly activity report every week, with a PDF summary of tasks completed (Monday – Sunday).'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <button type="button" className={btn('secondary')} onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                <Icon name="grid" /> Excel
              </button>
              <button type="button" className={btn('secondary')} onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                <Icon name="download" /> PDF
              </button>
              {canSubmit ? (
                <button type="button" className={btn('primary')} onClick={openCreateModal} disabled={stats.currentSubmitted}>
                  <Icon name={stats.currentSubmitted ? 'tick' : 'plus'} />
                  {stats.currentSubmitted ? 'This week submitted' : 'Submit report'}
                </button>
              ) : null}
            </div>
          </header>

          {/* This week */}
          {isReviewer ? (
            <section className="flex flex-col gap-4 rounded-rma-lg bg-gradient-to-br from-primary to-primary-hover p-5 text-white shadow-rma-md sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15">
                  <Icon name="clock" className="h-6 w-6" />
                </span>
                <div>
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-white/75">Current week</p>
                  <p className="m-0 text-xl font-bold">{currentWeekLabel}</p>
                  <p className="m-0 text-sm text-white/80">
                    {loading ? 'Loading…' : `${stats.currentWeekCount.toLocaleString()} report${stats.currentWeekCount === 1 ? '' : 's'} submitted so far`}
                  </p>
                </div>
              </div>
              {canReviewReports && stats.byStatus.PENDING > 0 ? (
                <button
                  type="button"
                  onClick={() => setStatusFilter('PENDING')}
                  className={btn('custom', 'md', 'self-start border-white/30 bg-white/15 text-white hover:bg-white/25 sm:self-auto')}
                >
                  <Icon name="eye" /> Review {stats.byStatus.PENDING} pending
                </button>
              ) : null}
            </section>
          ) : (
            <section
              className={cx(
                'flex flex-col gap-4 rounded-rma-lg border p-5 shadow-rma sm:flex-row sm:items-center sm:justify-between',
                loading
                  ? 'border-border bg-surface'
                  : stats.currentSubmitted ? 'border-success-border bg-success-bg' : 'border-warning-border bg-warning-bg'
              )}
            >
              <div className="flex items-center gap-4">
                <span
                  className={cx(
                    'grid h-12 w-12 shrink-0 place-items-center rounded-2xl',
                    stats.currentSubmitted ? 'bg-success text-white' : 'bg-warning text-white'
                  )}
                >
                  <Icon name={stats.currentSubmitted ? 'tick' : 'clock'} className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-ink-muted">This week · {currentWeekLabel}</p>
                  <p className="m-0 text-lg font-bold text-ink-heading">
                    {loading ? 'Checking…' : stats.currentSubmitted ? 'Your report is submitted' : 'Your report is not submitted yet'}
                  </p>
                  <p className="m-0 text-sm text-ink-muted">
                    {stats.currentSubmitted
                      ? currentWeekReport?.submissionStatus === 'REJECTED'
                        ? 'It was returned for revision — open it to see the feedback.'
                        : `Last updated ${formatSubmittedAt(currentWeekReport?.updatedAt || currentWeekReport?.createdAt)}`
                      : `Due by Sunday · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left`}
                  </p>
                </div>
              </div>
              {!loading ? (
                stats.currentSubmitted ? (
                  <div className="flex items-center gap-3 self-start sm:self-auto">
                    <StatusBadge status={currentWeekReport?.submissionStatus} />
                    <button type="button" className={btn('secondary', 'sm')} onClick={() => setViewReport(currentWeekReport)}>
                      <Icon name="eye" /> View
                    </button>
                  </div>
                ) : canSubmit ? (
                  <button type="button" className={btn('primary', 'md', 'self-start sm:self-auto')} onClick={openCreateModal}>
                    <Icon name="upload" /> Submit now
                  </button>
                ) : null
              ) : null}
            </section>
          )}

          {/* Stats */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Weekly report statistics">
            <StatTile icon="file" label={isReviewer ? 'Total reports' : 'My reports'} value={loading ? '…' : stats.total.toLocaleString()} hint={`${stats.withPdf.toLocaleString()} with PDF`} />
            <StatTile icon="clock" label="This month" value={loading ? '…' : stats.thisMonth.toLocaleString()} hint="Weeks starting this month" />
            {showStatusColumn ? (
              <>
                <StatTile
                  icon="eye"
                  tone={stats.byStatus.PENDING ? 'warning' : 'default'}
                  label="Pending review"
                  value={loading ? '…' : stats.byStatus.PENDING.toLocaleString()}
                  onClick={() => setStatusFilter(statusFilter === 'PENDING' ? 'ALL' : 'PENDING')}
                  active={statusFilter === 'PENDING'}
                />
                <StatTile
                  icon="back"
                  tone={stats.byStatus.REJECTED ? 'danger' : 'default'}
                  label="Returned"
                  value={loading ? '…' : stats.byStatus.REJECTED.toLocaleString()}
                  hint={`${stats.byStatus.APPROVED.toLocaleString()} approved`}
                  onClick={() => setStatusFilter(statusFilter === 'REJECTED' ? 'ALL' : 'REJECTED')}
                  active={statusFilter === 'REJECTED'}
                />
              </>
            ) : (
              <>
                <StatTile icon="users" label="This week" value={loading ? '…' : stats.currentWeekCount.toLocaleString()} hint="Reports submitted" />
                <StatTile icon="file" label="With PDF" value={loading ? '…' : stats.withPdf.toLocaleString()} />
              </>
            )}
          </section>

          {/* Table */}
          <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
            <div className="flex flex-col gap-3 border-b border-border p-4 md:flex-row md:items-center md:justify-between">
              {showStatusColumn ? (
                <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter by status">
                  {STATUS_FILTERS.map((f) => {
                    const active = statusFilter === f.id;
                    const count = f.id === 'ALL' ? stats.total : stats.byStatus[f.id];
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
                          {loading ? '·' : count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <h3 className="m-0 text-sm font-bold text-ink-heading">Reports register</h3>
              )}
              <div className="relative w-full md:max-w-xs">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-faint">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  placeholder={isReviewer ? 'Search staff, function, week, summary…' : 'Search week or summary…'}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search weekly reports"
                  className={cx(inputBase, 'h-10 pl-10 pr-3.5')}
                />
              </div>
            </div>

            {loading ? (
              <SkeletonRows rows={5} />
            ) : filteredReports.length === 0 ? (
              <EmptyState
                icon={hasFilters ? 'search' : 'file'}
                title={hasFilters ? 'No reports match your filters' : 'No weekly reports yet'}
                text={
                  hasFilters
                    ? 'Try a different search or status.'
                    : !isReviewer && canSubmit ? 'Submit your first report to get started.' : 'Reports will appear here once staff submit them.'
                }
                action={
                  hasFilters ? (
                    <button type="button" className={btn('secondary')} onClick={() => { setQuery(''); setStatusFilter('ALL'); }}>
                      Clear filters
                    </button>
                  ) : !isReviewer && canSubmit && !stats.currentSubmitted ? (
                    <button type="button" className={btn('primary')} onClick={openCreateModal}>
                      <Icon name="plus" /> Submit report
                    </button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border bg-canvas">
                        <th className={cx(thClass, 'pl-5')}>Week</th>
                        {isReviewer ? <th className={thClass}>Staff member</th> : null}
                        <th className={thClass}>Summary</th>
                        <th className={thClass}>Report</th>
                        {showStatusColumn ? <th className={thClass}>Status</th> : null}
                        <th className={cx(thClass, 'pr-5 text-right')}><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReports.map((r) => (
                        <tr key={r.id} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                          <td className="whitespace-nowrap py-3.5 pl-5 pr-4 align-top">
                            <p className="m-0 font-semibold text-ink-heading">{formatWeekRange(r.weekStart, r.weekEnd)}</p>
                            <p className="m-0 mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                              {isCurrentWeek(r.weekStart) ? <Badge tone="primary">This week</Badge> : null}
                              {formatSubmittedAt(r.updatedAt || r.createdAt)}
                            </p>
                          </td>
                          {isReviewer ? (
                            <td className="px-4 py-3.5 align-top">
                              <div className="flex items-center gap-2.5">
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-bold text-primary" aria-hidden="true">
                                  {initialsOf(r.staffName)}
                                </span>
                                <div className="min-w-0">
                                  <p className="m-0 whitespace-nowrap font-semibold text-ink-heading">{formatPersonName(r.staffName)}</p>
                                  <p className="m-0 whitespace-nowrap text-xs text-ink-muted">{r.staffFunction || 'Unassigned'}</p>
                                </div>
                              </div>
                            </td>
                          ) : null}
                          <td className="px-4 py-3.5 align-top">
                            <p className={cx('m-0 line-clamp-2 max-w-[340px]', r.summary?.trim() ? 'text-ink' : 'italic text-ink-faint')} title={r.summary || undefined}>
                              {r.summary?.trim() || 'No summary'}
                            </p>
                          </td>
                          <td className="max-w-[220px] px-4 py-3.5 align-top">
                            {r.hasPdf ? <PdfChip name={r.pdfFileName} onClick={() => openSavedPdfViewer(r)} /> : <span className="text-ink-faint">No file</span>}
                          </td>
                          {showStatusColumn ? (
                            <td className="px-4 py-3.5 align-top"><StatusBadge status={r.submissionStatus} /></td>
                          ) : null}
                          <td className="py-3.5 pl-4 pr-5 text-right align-top">
                            <button type="button" className={btn(canReviewReports && r.submissionStatus === 'PENDING' ? 'soft' : 'secondary', 'sm')} onClick={() => setViewReport(r)}>
                              {canReviewReports && r.submissionStatus === 'PENDING' ? 'Review' : 'View'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className="m-0 list-none divide-y divide-border p-0 md:hidden">
                  {filteredReports.map((r) => (
                    <li key={r.id} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="m-0 font-semibold text-ink-heading">{formatWeekRange(r.weekStart, r.weekEnd)}</p>
                          <p className="m-0 text-xs text-ink-muted">
                            {isReviewer ? `${formatPersonName(r.staffName)}${r.staffFunction ? ` · ${r.staffFunction}` : ''}` : formatSubmittedAt(r.updatedAt || r.createdAt)}
                          </p>
                        </div>
                        {showStatusColumn ? <StatusBadge status={r.submissionStatus} /> : null}
                      </div>
                      {r.summary?.trim() ? <p className="m-0 mt-2 line-clamp-2 text-sm text-ink">{r.summary}</p> : null}
                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          {r.hasPdf ? <PdfChip name={r.pdfFileName} onClick={() => openSavedPdfViewer(r)} /> : <span className="text-xs text-ink-faint">No file</span>}
                        </div>
                        <button type="button" className={btn('secondary', 'sm', 'shrink-0')} onClick={() => setViewReport(r)}>
                          {canReviewReports && r.submissionStatus === 'PENDING' ? 'Review' : 'View'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </main>

      {/* ======================= Submit / edit ======================= */}
      <Modal open={isModalOpen} onClose={closeModal} labelledBy="weekly-report-modal-title" size="max-w-xl">
        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
          <ModalHeader
            id="weekly-report-modal-title"
            icon={editingReport ? 'edit' : 'upload'}
            title={formTitle}
            subtitle={
              editingReport?.submissionStatus === 'REJECTED'
                ? 'Address the reviewer feedback, then resubmit for review.'
                : editingReport
                  ? 'Replace the PDF or update your summary for this week.'
                  : 'Attach your weekly PDF and summarise what you did this week.'
            }
            onClose={closeModal}
          />
          <ModalBody>
            {editingReport?.submissionStatus === 'REJECTED' ? (
              <RejectionNotice
                reviewerName={editingReport.reviewerName}
                rejectionReason={editingReport.rejectionReason}
                canRevise={canReviseOwnReport(editingReport, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
              />
            ) : null}

            {/* Reporting period */}
            <div className="rounded-rma border border-primary-border bg-primary-soft p-4">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-primary shadow-sm">
                  <Icon name="clock" className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="m-0 text-xs font-semibold uppercase tracking-wide text-primary-hover">Reporting period</p>
                  <p className="m-0 text-base font-bold text-ink-heading">{formatWeekRange(form.weekStart, selectedWeekEnd)}</p>
                  <p className="m-0 text-xs text-ink-muted">Monday to Sunday</p>
                </div>
              </div>
              {!editingReport ? (
                <label className="mt-3 block">
                  <span className="mb-1.5 block text-xs font-semibold text-ink-muted">Change week</span>
                  <select name="weekStart" value={form.weekStart} onChange={onFieldChange} className={cx(inputBase, 'h-10 cursor-pointer px-3')}>
                    {weekOptions.map((opt) => {
                      const taken = usedWeekStarts.has(opt.weekStart);
                      return (
                        <option key={opt.weekStart} value={opt.weekStart} disabled={taken}>
                          {opt.label}
                          {opt.weekStart === currentWeekStart ? ' (this week)' : ''}
                          {taken ? ' — submitted' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
              ) : (
                <p className="m-0 mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
                  <Icon name="alert" className="h-3.5 w-3.5" /> The week is locked while editing. Delete and resubmit to change it.
                </p>
              )}
            </div>

            <Field label="Activity summary" hint={`${form.summary.length.toLocaleString()} / ${SUMMARY_MAX.toLocaleString()} characters`}>
              <textarea
                name="summary"
                value={form.summary}
                onChange={onFieldChange}
                placeholder="Brief overview of tasks completed, site visits, follow-ups and outcomes this week…"
                maxLength={SUMMARY_MAX}
                rows={5}
                className={textareaMd}
              />
            </Field>

            <div>
              <p className="m-0 mb-1.5 text-sm font-medium text-ink-heading">
                Weekly report PDF {!editingReport ? <span className="text-danger">*</span> : null}
              </p>
              <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={onPdfSelected} />

              {pdfFile || editingReport?.hasPdf ? (
                <div className={cx('flex flex-col gap-3 rounded-rma border p-3 sm:flex-row sm:items-center', pdfFile ? 'border-success-border bg-success-bg' : 'border-border bg-canvas')}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-11 w-10 shrink-0 place-items-center rounded-lg bg-danger-bg text-[10px] font-extrabold tracking-wide text-danger">PDF</span>
                    <div className="min-w-0">
                      <p className="m-0 truncate text-sm font-semibold text-ink-heading">
                        {pdfFile ? pdfFile.name : editingReport.pdfFileName || 'weekly-report.pdf'}
                      </p>
                      <p className="m-0 text-xs text-ink-muted">
                        {pdfFile ? `${formatFileSize(pdfFile.size)} · Ready to upload` : 'Current file · choose a new file to replace it'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      className={btn('secondary', 'sm')}
                      onClick={() => (pdfFile ? openLocalPdfPreview(pdfFile) : openSavedPdfViewer(editingReport))}
                    >
                      <Icon name="eye" /> {pdfFile ? 'Preview' : 'View'}
                    </button>
                    <button type="button" className={btn('secondary', 'sm')} onClick={() => pdfInputRef.current?.click()}>
                      <Icon name="refresh" /> Replace
                    </button>
                    {pdfFile ? (
                      <button type="button" className={btn('dangerGhost', 'sm')} onClick={clearPdfSelection} aria-label="Remove selected file">
                        <Icon name="trash" />
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => pdfInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPdfDragActive(true);
                  }}
                  onDragLeave={() => setPdfDragActive(false)}
                  onDrop={onPdfDrop}
                  className={cx(
                    'flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-rma border-2 border-dashed px-4 py-8 text-center transition',
                    pdfDragActive ? 'border-primary bg-primary-soft' : 'border-border-strong bg-canvas hover:border-primary hover:bg-primary-soft'
                  )}
                >
                  <span className="mb-1 grid h-11 w-11 place-items-center rounded-full bg-surface text-primary shadow-sm">
                    <Icon name="upload" className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-ink-heading">
                    <span className="text-primary">Choose a PDF</span> or drag and drop
                  </span>
                  <span className="text-xs text-ink-muted">PDF only · max 5 MB</span>
                </button>
              )}
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className={btn('secondary')} onClick={closeModal} disabled={saving}>Cancel</button>
            <button type="submit" className={btn('primary')} disabled={saving}>
              {saving ? <Spinner /> : <Icon name={editingReport ? 'tick' : 'upload'} />}
              {saving
                ? 'Saving…'
                : editingReport?.submissionStatus === 'REJECTED'
                  ? 'Resubmit for review'
                  : editingReport ? 'Save changes' : 'Submit report'}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      <WeeklyReportViewModal
        report={viewReport}
        isReviewer={isReviewer}
        reviewing={reviewing}
        canMutate={viewReport ? canMutateReport(viewReport) : false}
        canRevise={viewReport ? canReviseOwnReport(viewReport, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' }) : false}
        canReviewReports={canReviewReports}
        onClose={() => {
          if (!reviewing) setViewReport(null);
        }}
        onEdit={() => {
          openEditModal(viewReport);
          setViewReport(null);
        }}
        onDelete={() => {
          setDeleteTarget(viewReport);
          setViewReport(null);
        }}
        onApprove={() => onApprove(viewReport)}
        onReturn={() => {
          setReturnTarget(viewReport);
          setViewReport(null);
        }}
        onOpenPdf={(report) => {
          openSavedPdfViewer(report);
          setViewReport(null);
        }}
      />

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return weekly report to staff"
          reportLabel="weekly report"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title="Delete weekly report?"
        message={
          deleteTarget ? (
            <>
              The report for{' '}
              <span className="font-semibold text-ink-heading">{formatWeekRange(deleteTarget.weekStart, deleteTarget.weekEnd)}</span>{' '}
              will be removed. This cannot be undone.
            </>
          ) : ''
        }
        confirmLabel="Yes, delete"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => onDelete(deleteTarget)}
      />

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
