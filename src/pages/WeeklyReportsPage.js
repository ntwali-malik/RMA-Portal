import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import StaffReportRejectionNotice from '../components/StaffReportRejectionNotice';
import StaffReportReviewButtons from '../components/StaffReportReviewButtons';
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
import './membersPage.css';
import './weeklyReportsPage.css';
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

const emptyForm = {
  weekStart: getMondayIso(),
  summary: '',
};

function DetailRow({ label, children }) {
  return (
    <div className="tc-detail-row">
      <dt className="tc-detail-label">{label}</dt>
      <dd className="tc-detail-value">{children}</dd>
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
  if (!report) return null;

  const weekLabel = formatWeekRange(report.weekStart, report.weekEnd);
  const staffLabel = formatPersonName(report.staffName);

  return (
    <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && onClose()}>
      <div
        className="member-modal travel-clearance-view-modal weekly-report-view-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wr-view-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tc-view-hero">
          <div className="tc-view-hero-top">
            <div className="tc-view-hero-text">
              <p className="tc-view-eyebrow">
                Weekly report
                {isCurrentWeek(report.weekStart) ? ' · This week' : ''}
              </p>
              <h2 id="wr-view-title">{weekLabel}</h2>
              {isReviewer ? (
                <p className="tc-view-subtitle">{staffLabel}</p>
              ) : null}
            </div>
            <button type="button" className="tc-view-close" aria-label="Close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
              ×
            </button>
          </div>
          <div className="tc-view-hero-badges">
            <span className={`travel-clearance-status travel-clearance-status--${String(report.submissionStatus || '').toLowerCase()}`}>
              <span className="travel-clearance-status-dot" aria-hidden="true" />
              {formatSubmissionStatusShort(report.submissionStatus)}
            </span>
            {report.staffFunction ? (
              <span className="tc-view-chip">{report.staffFunction}</span>
            ) : null}
          </div>
        </header>

        <div className="tc-view-scroll">
          {report.submissionStatus === 'REJECTED' ? (
            <div className="tc-detail-section">
              <StaffReportRejectionNotice
                reviewerName={report.reviewerName}
                rejectionReason={report.rejectionReason}
                canRevise={canRevise}
              />
            </div>
          ) : null}

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Report details</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Week">{weekLabel}</DetailRow>
              {isReviewer ? <DetailRow label="Staff member">{staffLabel}</DetailRow> : null}
              {isReviewer ? (
                <DetailRow label="Function">
                  {report.staffFunction ? (
                    <span className="weekly-reports-function-badge">{report.staffFunction}</span>
                  ) : (
                    <span className="weekly-reports-function-empty">Unassigned</span>
                  )}
                </DetailRow>
              ) : null}
              <DetailRow label="Status">
                <span className={`travel-clearance-status travel-clearance-status--${String(report.submissionStatus || '').toLowerCase()}`}>
                  <span className="travel-clearance-status-dot" aria-hidden="true" />
                  {formatSubmissionStatusShort(report.submissionStatus)}
                </span>
              </DetailRow>
              <DetailRow label="Last updated">
                <time dateTime={report.updatedAt || report.createdAt || undefined}>
                  {formatSubmittedAt(report.updatedAt || report.createdAt)}
                </time>
              </DetailRow>
              {report.reviewerName ? <DetailRow label="Reviewed by">{report.reviewerName}</DetailRow> : null}
              <DetailRow label="PDF">
                {report.hasPdf ? (
                  <button
                    type="button"
                    className="weekly-reports-report-link"
                    onClick={() => onOpenPdf?.(report)}
                    title={report.pdfFileName || 'View weekly report'}
                  >
                    <span className="weekly-reports-report-link-icon" aria-hidden="true">PDF</span>
                    <span className="weekly-reports-report-link-name">
                      {report.pdfFileName || 'View report'}
                    </span>
                  </button>
                ) : (
                  <span className="weekly-reports-muted">No file attached</span>
                )}
              </DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Summary</h3>
            <p className={`weekly-report-view-summary${report.summary?.trim() ? '' : ' weekly-report-view-summary--empty'}`}>
              {report.summary?.trim() || 'No summary recorded.'}
            </p>
          </section>
        </div>

        <footer className="tc-view-toolbar">
          <button type="button" className="btn-secondary tc-view-toolbar-close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
            Close
          </button>
          <div className="tc-view-toolbar-actions">
            {canMutate ? (
              <>
                <button type="button" className="btn-secondary tc-view-btn-danger-text" onClick={onDelete} disabled={reviewing}>
                  Delete
                </button>
                <button type="button" className="btn-secondary" onClick={onEdit} disabled={reviewing}>
                  {report.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit'}
                </button>
              </>
            ) : null}
            <StaffReportReviewButtons
              submissionStatus={report.submissionStatus}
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

export default function WeeklyReportsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  canSubmit = true,
  currentUser = null,
  canReviewReports = false,
}) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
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
    const thisMonth = reports.filter((r) => {
      if (!r.weekStart) return false;
      const d = new Date(`${r.weekStart}T12:00:00`);
      const now = new Date();
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }).length;
    return { total, withPdf, thisMonth, currentSubmitted: Boolean(currentWeekReport), currentWeekCount };
  }, [reports, currentWeekReport, currentWeekCount]);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter((r) =>
      [
        r.staffName,
        r.staffFunction,
        r.summary,
        r.weekStart,
        r.weekEnd,
        formatWeekRange(r.weekStart, r.weekEnd),
        r.pdfFileName,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [reports, query]);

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
    try {
      await deleteStaffWeeklyReport(String(report.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete weekly report');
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

  async function submitReturn(feedback) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewStaffWeeklyReport(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedback,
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
      { key: 'report', label: 'Report PDF' },
      { key: 'submitted', label: 'Last updated' }
    );
    return cols;
  }, [isReviewer]);

  const exportMeta = useMemo(
    () => ({
      title: isReviewer ? 'Staff weekly reports register' : 'My weekly reports',
      subtitle: 'Weekly activity summaries with uploaded PDF reports (Monday – Sunday).',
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

  return (
    <>
      <main className={`members-page weekly-reports-page${embedded ? ' members-embedded' : ''}${isReviewer ? ' weekly-reports-page--reviewer' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="weekly-reports-header-text">
              <p>
                {isReviewer
                  ? 'Review weekly activity reports submitted by RMA staff. Each report covers Monday through Sunday and must include a PDF.'
                  : 'Submit your weekly activity report every week. Attach a PDF summary of tasks completed (Monday – Sunday).'}
              </p>
            </div>
            <div className="members-header-actions weekly-reports-header-actions">
              <button type="button" className="btn-secondary" onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                Export Excel
              </button>
              <button type="button" className="btn-secondary" onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                Export PDF
              </button>
              {canSubmit ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={openCreateModal}
                  disabled={stats.currentSubmitted}
                >
                  {stats.currentSubmitted ? 'This week submitted' : 'Submit report'}
                </button>
              ) : null}
            </div>
          </header>

          <section className="weekly-reports-kpi" aria-label="Weekly report statistics">
            <article className={`weekly-reports-kpi-card${!isReviewer && stats.currentSubmitted ? ' weekly-reports-kpi-card--ok' : !isReviewer ? ' weekly-reports-kpi-card--pending' : ''}`}>
              <span className="weekly-reports-kpi-label">Current week</span>
              <strong>{formatWeekRange(currentWeekStart, getSundayIso(currentWeekStart))}</strong>
              {isReviewer ? (
                <span className="weekly-reports-status-pill">
                  {stats.currentWeekCount.toLocaleString()} submitted
                </span>
              ) : (
                <span className={`weekly-reports-status-pill${stats.currentSubmitted ? ' weekly-reports-status-pill--ok' : ''}`}>
                  {stats.currentSubmitted ? 'Submitted' : 'Pending'}
                </span>
              )}
            </article>
            <article className="weekly-reports-kpi-card">
              <span className="weekly-reports-kpi-label">{isReviewer ? 'Total reports' : 'My reports'}</span>
              <strong>{stats.total.toLocaleString()}</strong>
            </article>
            <article className="weekly-reports-kpi-card">
              <span className="weekly-reports-kpi-label">This month</span>
              <strong>{stats.thisMonth.toLocaleString()}</strong>
            </article>
            <article className="weekly-reports-kpi-card">
              <span className="weekly-reports-kpi-label">With PDF</span>
              <strong>{stats.withPdf.toLocaleString()}</strong>
            </article>
          </section>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder={
                isReviewer
                  ? 'Search by staff, function, week, or summary…'
                  : 'Search by week or summary…'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading weekly reports…</p>
            ) : (
              <div className="members-table-wrap">
                <table className="weekly-reports-table">
                  <colgroup>
                    <col className="weekly-reports-col-week" />
                    {isReviewer ? <col className="weekly-reports-col-staff" /> : null}
                    <col className="weekly-reports-col-report" />
                    <col className="weekly-reports-col-status" />
                    <col className="weekly-reports-col-actions" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className="weekly-reports-col-week">Week</th>
                      {isReviewer ? <th scope="col" className="weekly-reports-col-staff">Staff member</th> : null}
                      <th scope="col" className="weekly-reports-col-report">Report</th>
                      <th scope="col" className="weekly-reports-col-status">Status</th>
                      <th scope="col" className="weekly-reports-col-actions">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReports.length === 0 ? (
                      <tr>
                        <td colSpan={isReviewer ? 5 : 4} className="members-empty">
                          No weekly reports yet.
                          {!isReviewer ? ' Submit your first report using the button above.' : null}
                        </td>
                      </tr>
                    ) : (
                      filteredReports.map((r) => (
                        <tr key={r.id}>
                          <td data-label="Week" className="weekly-reports-cell-week">
                            <div className="weekly-reports-week-cell">
                              <span className="weekly-reports-week-range">{formatWeekRange(r.weekStart, r.weekEnd)}</span>
                              {isCurrentWeek(r.weekStart) ? (
                                <span className="weekly-reports-week-badge">This week</span>
                              ) : null}
                            </div>
                          </td>
                          {isReviewer ? (
                            <td data-label="Staff member" className="weekly-reports-cell-staff">
                              <span className="weekly-reports-staff-name">{formatPersonName(r.staffName)}</span>
                            </td>
                          ) : null}
                          <td data-label="Report" className="weekly-reports-cell-report">
                            {r.hasPdf ? (
                              <button
                                type="button"
                                className="weekly-reports-report-link"
                                onClick={() => openSavedPdfViewer(r)}
                                title={r.pdfFileName || 'View weekly report'}
                              >
                                <span className="weekly-reports-report-link-icon" aria-hidden="true">PDF</span>
                                <span className="weekly-reports-report-link-name">
                                  {r.pdfFileName || 'View report'}
                                </span>
                              </button>
                            ) : (
                              <span className="weekly-reports-muted">No file</span>
                            )}
                          </td>
                          <td data-label="Status" className="weekly-reports-cell-status">
                            <span className={`travel-clearance-status travel-clearance-status--${String(r.submissionStatus || '').toLowerCase()}`}>
                              <span className="travel-clearance-status-dot" aria-hidden="true" />
                              {formatSubmissionStatusShort(r.submissionStatus)}
                            </span>
                          </td>
                          <td data-label="Action" className="weekly-reports-cell-actions actions-cell">
                            <button
                              type="button"
                              className="weekly-reports-view-btn"
                              onClick={() => setViewReport(r)}
                            >
                              View
                            </button>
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

      {isModalOpen ? (
        <div className="member-modal-overlay" role="presentation" onClick={closeModal}>
          <div
            className="member-modal weekly-report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="weekly-report-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="member-modal-header weekly-report-modal-header">
              <div className="weekly-report-modal-head">
                <h2 id="weekly-report-modal-title">
                  {editingReport?.submissionStatus === 'REJECTED'
                    ? 'Revise weekly report'
                    : editingReport
                      ? 'Update weekly report'
                      : 'Submit weekly report'}
                </h2>
                <p>
                  {editingReport?.submissionStatus === 'REJECTED'
                    ? 'Address the reviewer feedback, update your summary or PDF, then resubmit for review.'
                    : editingReport
                      ? 'Replace the PDF or update your summary for this reporting week.'
                      : 'Attach your weekly PDF and summarise tasks completed between Monday and Sunday.'}
                </p>
              </div>
              <button
                type="button"
                className="member-modal-close"
                onClick={closeModal}
                disabled={saving}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form className="member-modal-form weekly-report-form" onSubmit={onSubmit}>
              {editingReport?.submissionStatus === 'REJECTED' ? (
                <StaffReportRejectionNotice
                  reviewerName={editingReport.reviewerName}
                  rejectionReason={editingReport.rejectionReason}
                  canRevise={canReviseOwnReport(editingReport, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
                />
              ) : null}
              <div className="weekly-report-week-panel">
                <div className="weekly-report-week-panel-top">
                  <span className="weekly-report-week-panel-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <path d="M16 2v4M8 2v4M3 10h18" />
                    </svg>
                  </span>
                  <div className="weekly-report-week-panel-text">
                    <span className="weekly-report-week-panel-label">Reporting period</span>
                    <strong>{formatWeekRange(form.weekStart, selectedWeekEnd)}</strong>
                    <span className="weekly-report-week-panel-sub">Monday to Sunday · ISO week</span>
                  </div>
                </div>
                {!editingReport ? (
                  <label className="weekly-report-week-select-wrap">
                    <span className="member-form-label">Change week</span>
                    <select name="weekStart" value={form.weekStart} onChange={onFieldChange}>
                      {weekOptions.map((opt) => {
                        const taken = usedWeekStarts.has(opt.weekStart) && opt.weekStart !== editingReport?.weekStart;
                        return (
                          <option key={opt.weekStart} value={opt.weekStart} disabled={taken}>
                            {opt.label}
                            {taken ? ' (submitted)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                ) : (
                  <p className="weekly-report-week-locked">Week is locked while editing. Delete and resubmit to change the period.</p>
                )}
              </div>

              <label className="member-form-field">
                <span className="member-form-label">Activity summary</span>
                <textarea
                  name="summary"
                  value={form.summary}
                  onChange={onFieldChange}
                  placeholder="Brief overview of tasks completed, site visits, follow-ups, and outcomes this week…"
                  maxLength={2000}
                  rows={5}
                />
                <span className="weekly-report-char-count">{form.summary.length.toLocaleString()} / 2,000</span>
              </label>

              <div className="member-form-field">
                <span className="member-form-label">
                  Weekly report PDF {!editingReport ? <span className="required">*</span> : null}
                </span>

                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="weekly-report-file-input"
                  onChange={onPdfSelected}
                />

                {pdfFile ? (
                  <div className="weekly-report-file-card">
                    <div className="weekly-report-file-card-icon" aria-hidden="true">PDF</div>
                    <div className="weekly-report-file-card-body">
                      <strong>{pdfFile.name}</strong>
                      <span>{formatFileSize(pdfFile.size)} · Ready to upload</span>
                    </div>
                    <div className="weekly-report-file-card-actions">
                      <button type="button" className="btn-view weekly-reports-pdf-btn" onClick={() => openLocalPdfPreview(pdfFile)}>
                        Preview
                      </button>
                      <button type="button" className="btn-secondary weekly-report-replace-btn" onClick={() => pdfInputRef.current?.click()}>
                        Replace
                      </button>
                      <button type="button" className="btn-danger weekly-report-remove-btn" onClick={clearPdfSelection}>
                        Remove
                      </button>
                    </div>
                  </div>
                ) : editingReport?.hasPdf ? (
                  <div className="weekly-report-file-card weekly-report-file-card--existing">
                    <div className="weekly-report-file-card-icon" aria-hidden="true">PDF</div>
                    <div className="weekly-report-file-card-body">
                      <strong>{editingReport.pdfFileName || 'weekly-report.pdf'}</strong>
                      <span>Current file on record · choose a new file to replace</span>
                    </div>
                    <div className="weekly-report-file-card-actions">
                      <button type="button" className="btn-view weekly-reports-pdf-btn" onClick={() => openSavedPdfViewer(editingReport)}>
                        View
                      </button>
                      <button type="button" className="btn-secondary weekly-report-replace-btn" onClick={() => pdfInputRef.current?.click()}>
                        Replace
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`weekly-report-upload-zone${pdfDragActive ? ' weekly-report-upload-zone--active' : ''}`}
                    onClick={() => pdfInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setPdfDragActive(true);
                    }}
                    onDragLeave={() => setPdfDragActive(false)}
                    onDrop={onPdfDrop}
                  >
                    <span className="weekly-report-upload-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7">
                        <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
                        <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                      </svg>
                    </span>
                    <strong>Choose PDF or drag and drop</strong>
                    <span>Weekly activity report · PDF only · Max 5 MB</span>
                  </button>
                )}
              </div>

              <div className="member-modal-actions weekly-report-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving
                    ? 'Saving…'
                    : editingReport?.submissionStatus === 'REJECTED'
                      ? 'Resubmit for review'
                      : editingReport
                        ? 'Save changes'
                        : 'Submit report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {viewReport ? (
        <WeeklyReportViewModal
          report={viewReport}
          isReviewer={isReviewer}
          reviewing={reviewing}
          canMutate={canMutateReport(viewReport)}
          canRevise={canReviseOwnReport(viewReport, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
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
      ) : null}

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return weekly report to staff"
          reportLabel="weekly report"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
      ) : null}

      {deleteTarget ? (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete weekly report?</h3>
            <p>
              Remove the report for{' '}
              <strong>{formatWeekRange(deleteTarget.weekStart, deleteTarget.weekEnd)}</strong>? This cannot be undone.
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>
                Yes, delete
              </button>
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

      {feedback ? (
        <FeedbackModal
          title={feedback.title}
          message={feedback.message}
          variant={feedback.variant}
          onClose={clearFeedback}
        />
      ) : null}
    </>
  );
}
