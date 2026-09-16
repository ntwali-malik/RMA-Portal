import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createFieldVisit,
  deleteFieldVisit,
  downloadFieldVisitPdf,
  fetchFieldVisitPdfBlob,
  listFieldVisitMemberOptions,
  listFieldVisits,
  reviewFieldVisit,
  updateFieldVisit,
} from '../services/fieldVisitService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import StaffReportRejectionNotice from '../components/StaffReportRejectionNotice';
import StaffReportReviewButtons from '../components/StaffReportReviewButtons';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { captureDeviceGps, formatGps } from '../utils/deviceGps';
import { extractCoordinatesFromPdf } from '../utils/pdfCoordinates';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './fieldVisitsPage.css';
import './travelClearancePage.css';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

const emptyForm = {
  memberId: '',
  visitDate: todayIso(),
  notes: '',
  gpsLat: '',
  gpsLng: '',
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

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    if (error.status === 403) return 'You do not have permission to manage this field visit.';
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function DetailRow({ label, children }) {
  return (
    <div className="tc-detail-row">
      <dt className="tc-detail-label">{label}</dt>
      <dd className="tc-detail-value">{children}</dd>
    </div>
  );
}

function FieldVisitViewModal({
  visit,
  siteName,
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
  if (!visit) return null;

  const gps = formatGps(visit.gpsLat, visit.gpsLng);

  return (
    <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && onClose()}>
      <div
        className="member-modal travel-clearance-view-modal field-visit-view-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fv-view-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tc-view-hero">
          <div className="tc-view-hero-top">
            <div className="tc-view-hero-text">
              <p className="tc-view-eyebrow">Field visit · {visit.visitDate || '—'}</p>
              <h2 id="fv-view-title">{siteName}</h2>
              {visit.geologistName ? (
                <p className="tc-view-subtitle">Recorded by {visit.geologistName}</p>
              ) : null}
            </div>
            <button type="button" className="tc-view-close" aria-label="Close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
              ×
            </button>
          </div>
          <div className="tc-view-hero-badges">
            <span className={`travel-clearance-status travel-clearance-status--${String(visit.submissionStatus || '').toLowerCase()}`}>
              <span className="travel-clearance-status-dot" aria-hidden="true" />
              {formatSubmissionStatusShort(visit.submissionStatus)}
            </span>
            {visit.hasPdf ? <span className="tc-view-chip">PDF attached</span> : null}
            {gps !== '—' ? <span className="tc-view-chip fv-view-gps-chip">{gps}</span> : null}
          </div>
        </header>

        <div className="tc-view-scroll">
          {visit.submissionStatus === 'REJECTED' ? (
            <div className="tc-detail-section">
              <StaffReportRejectionNotice
                reviewerName={visit.reviewerName}
                rejectionReason={visit.rejectionReason}
                canRevise={canRevise}
              />
            </div>
          ) : null}

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Visit summary</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Visit date">{visit.visitDate || '—'}</DetailRow>
              <DetailRow label="Mining site">{siteName}</DetailRow>
              {visit.geologistName ? <DetailRow label="Geologist">{visit.geologistName}</DetailRow> : null}
              <DetailRow label="Coordinates">
                <span className="fv-view-gps">{gps}</span>
              </DetailRow>
              <DetailRow label="Status">
                <span className={`travel-clearance-status travel-clearance-status--${String(visit.submissionStatus || '').toLowerCase()}`}>
                  <span className="travel-clearance-status-dot" aria-hidden="true" />
                  {formatSubmissionStatusShort(visit.submissionStatus)}
                </span>
              </DetailRow>
              {visit.reviewerName ? <DetailRow label="Reviewed by">{visit.reviewerName}</DetailRow> : null}
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Notes</h3>
            <p className={`fv-view-notes${visit.notes?.trim() ? '' : ' fv-view-notes--empty'}`}>
              {visit.notes?.trim() || 'No notes recorded.'}
            </p>
          </section>

          <section className="tc-detail-section tc-detail-section--document">
            <h3 className="tc-detail-section-title">Geology report</h3>
            {visit.hasPdf ? (
              <div className="tc-view-pdf-card">
                <div className="tc-view-pdf-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <div className="tc-view-pdf-copy">
                  <strong>{visit.pdfFileName || 'geology-report.pdf'}</strong>
                  <span>Attached geology report PDF</span>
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
            {visit.hasPdf ? (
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
                  {visit.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit visit'}
                </button>
              </>
            ) : null}
            <StaffReportReviewButtons
              submissionStatus={visit.submissionStatus}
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

export default function FieldVisitsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
  canRecord = true,
  canReviewReports = false,
}) {
  const [visits, setVisits] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewVisit, setViewVisit] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [pdfFile, setPdfFile] = useState(null);
  const [gpsMessage, setGpsMessage] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [pdfViewer, setPdfViewer] = useState(null);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openSavedPdfViewer(visit) {
    const fileName = visit.pdfFileName || 'geology-report.pdf';
    setPdfViewer({
      title: visit.memberName || 'Field visit report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadFieldVisitPdf(visit.id, fileName),
    });
    try {
      const blob = await fetchFieldVisitPdfBlob(visit.id);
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
      const visitData = await listFieldVisits();
      setVisits(Array.isArray(visitData) ? visitData : []);
      try {
        const memberData = await listFieldVisitMemberOptions();
        setMembers(Array.isArray(memberData) ? memberData : []);
      } catch {
        setMembers([]);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        window.location.assign('/login');
        return;
      }
      showFeedback(normalizeError(e), 'Could not load field visits');
      setVisits([]);
      setMembers([]);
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

  const filteredVisits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visits;
    return visits.filter((v) =>
      [
        v.memberName,
        v.geologistName,
        v.notes,
        v.visitDate,
        formatGps(v.gpsLat, v.gpsLng),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [visits, query]);

  function openCreateModal() {
    setEditingVisit(null);
    setForm({ ...emptyForm, visitDate: todayIso() });
    setPdfFile(null);
    setGpsMessage('');
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(visit) {
    setEditingVisit(visit);
    setForm({
      memberId: visit.memberId != null ? String(visit.memberId) : '',
      visitDate: visit.visitDate || todayIso(),
      notes: visit.notes || '',
      gpsLat: visit.gpsLat != null ? String(visit.gpsLat) : '',
      gpsLng: visit.gpsLng != null ? String(visit.gpsLng) : '',
    });
    setPdfFile(null);
    setGpsMessage('');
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

  async function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showFeedback('Please choose a PDF geology report.', VALIDATION_FEEDBACK_TITLE);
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
    const fromPdf = await extractCoordinatesFromPdf(file);
    if (fromPdf) {
      setForm((prev) => ({
        ...prev,
        gpsLat: String(fromPdf.lat),
        gpsLng: String(fromPdf.lng),
      }));
      setGpsMessage('Coordinates detected from the PDF.');
    } else {
      setGpsMessage('No coordinates found in PDF — use device location on save.');
    }
  }

  async function onCaptureGps() {
    setGpsLoading(true);
    setGpsMessage('');
    const { lat, lng, error: gpsError } = await captureDeviceGps();
    setGpsLoading(false);
    if (lat != null && lng != null) {
      setForm((prev) => ({ ...prev, gpsLat: String(lat), gpsLng: String(lng) }));
      setGpsMessage('Device location captured.');
      return;
    }
    setGpsMessage(gpsError || 'Could not capture device location.');
  }

  async function buildPayload({ autoGps = false } = {}) {
    let gpsLat = form.gpsLat.trim() ? Number(form.gpsLat) : null;
    let gpsLng = form.gpsLng.trim() ? Number(form.gpsLng) : null;

    if (autoGps && (gpsLat == null || gpsLng == null || !Number.isFinite(gpsLat) || !Number.isFinite(gpsLng))) {
      const { lat, lng } = await captureDeviceGps();
      if (lat != null && lng != null) {
        gpsLat = lat;
        gpsLng = lng;
        setForm((prev) => ({ ...prev, gpsLat: String(lat), gpsLng: String(lng) }));
      }
    }

    const payload = {
      memberId: Number(form.memberId),
      visitDate: form.visitDate,
      notes: form.notes.trim() || null,
      gpsLat: Number.isFinite(gpsLat) ? gpsLat : null,
      gpsLng: Number.isFinite(gpsLng) ? gpsLng : null,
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

    if (!form.memberId) {
      showFeedback('Select the mining site (member) you visited.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!form.visitDate) {
      showFeedback('Visit date is required.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!editingVisit && !pdfFile) {
      showFeedback('Attach the geology report PDF.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload({ autoGps: true });
      if (editingVisit?.id != null) {
        await updateFieldVisit(String(editingVisit.id), payload);
      } else {
        await createFieldVisit(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(normalizeError(err), editingVisit ? 'Could not update field visit' : 'Could not record field visit');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(visit) {
    try {
      await deleteFieldVisit(String(visit.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete field visit');
    }
  }

  function canMutateVisit(visit) {
    return canMutateOwnReport(visit, currentUserId, 'geologistId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(visit) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewFieldVisit(String(visit.id), { approved: true });
      setViewVisit(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve field visit');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedback) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewFieldVisit(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedback,
      });
      setReturnTarget(null);
      setViewVisit(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return field visit');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredVisits.map((v) => ({
        visitDate: v.visitDate || '—',
        memberName: v.memberName || memberMap.get(String(v.memberId)) || '—',
        geologistName: v.geologistName || '—',
        coordinates: formatGps(v.gpsLat, v.gpsLng),
        report: v.hasPdf ? v.pdfFileName || 'Attached' : '—',
        notes: v.notes || '—',
      })),
    [filteredVisits, memberMap]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'visitDate', label: 'Visit date' },
      { key: 'memberName', label: 'Mining site' },
    ];
    if (isReviewer) cols.push({ key: 'geologistName', label: 'Geologist' });
    cols.push(
      { key: 'coordinates', label: 'GPS coordinates' },
      { key: 'report', label: 'Report PDF' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [isReviewer]);

  const exportMeta = useMemo(
    () => ({
      title: isReviewer ? 'Field visits register' : 'My field visits',
      subtitle: 'Geology site visits with GPS coordinates and uploaded report files.',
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
      filename: isReviewer ? 'field_visits_register' : 'my_field_visits',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'field_visits_register' : 'my_field_visits',
    });
  }

  return (
    <>
      <main className={`members-page field-visits-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="field-visits-header-text">
              <p>Record site visits with geology report PDFs. GPS is captured from your device and scanned from PDFs when possible.</p>
            </div>
            <div className="members-header-actions field-visits-header-actions">
              <button type="button" className="btn-secondary" onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                Export Excel
              </button>
              <button type="button" className="btn-secondary" onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                Export PDF
              </button>
              {canRecord ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Record visit
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by site, geologist, notes, or coordinates…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading field visits…</p>
            ) : (
              <div className="members-table-wrap">
                <table className="field-visits-table">
                  <thead>
                    <tr>
                      <th className="fv-col-date">Date</th>
                      {isReviewer ? <th className="fv-col-geologist">Geologist</th> : null}
                      <th className="fv-col-site">Mining site</th>
                      <th className="fv-col-gps">Coordinates</th>
                      <th className="fv-col-notes">Notes</th>
                      <th className="fv-col-status">Status</th>
                      <th className="fv-col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVisits.length === 0 ? (
                      <tr>
                        <td colSpan={isReviewer ? 7 : 6} className="members-empty">
                          No field visits recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredVisits.map((v) => {
                        const siteName = v.memberName || memberMap.get(String(v.memberId)) || '—';
                        const notesPreview = v.notes?.trim() || '';
                        return (
                          <tr key={v.id}>
                            <td data-label="Date" className="fv-col-date">
                              <span className="fv-date">{v.visitDate || '—'}</span>
                            </td>
                            {isReviewer ? (
                              <td data-label="Geologist" className="fv-col-geologist">
                                <span className="fv-truncate" title={v.geologistName || undefined}>
                                  {v.geologistName || '—'}
                                </span>
                              </td>
                            ) : null}
                            <td data-label="Mining site" className="fv-col-site">
                              <span className="fv-truncate" title={siteName !== '—' ? siteName : undefined}>
                                {siteName}
                              </span>
                            </td>
                            <td data-label="Coordinates" className="fv-col-gps field-visits-gps">
                              {formatGps(v.gpsLat, v.gpsLng)}
                            </td>
                            <td data-label="Notes" className="fv-col-notes">
                              <div className="field-visits-notes-cell">
                                <span
                                  className={`fv-truncate${notesPreview ? '' : ' fv-notes-empty'}`}
                                  title={notesPreview || undefined}
                                >
                                  {notesPreview || '—'}
                                </span>
                                {v.hasPdf ? (
                                  <span className="field-visits-pdf-tag" title={v.pdfFileName || 'PDF attached'}>
                                    PDF
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Status" className="fv-col-status">
                              <span className={`travel-clearance-status travel-clearance-status--${String(v.submissionStatus || '').toLowerCase()}`}>
                                <span className="travel-clearance-status-dot" aria-hidden="true" />
                                {formatSubmissionStatusShort(v.submissionStatus)}
                              </span>
                            </td>
                            <td data-label="Actions" className="actions-cell fv-col-actions">
                              <button
                                type="button"
                                className="fv-view-btn"
                                onClick={() => setViewVisit(v)}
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
          <div className="member-modal field-visit-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>
                {editingVisit?.submissionStatus === 'REJECTED'
                  ? 'Revise field visit'
                  : editingVisit
                    ? 'Update field visit'
                    : 'Record field visit'}
              </h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form field-visit-form">
              {editingVisit?.submissionStatus === 'REJECTED' ? (
                <StaffReportRejectionNotice
                  reviewerName={editingVisit.reviewerName}
                  rejectionReason={editingVisit.rejectionReason}
                  canRevise={canReviseOwnReport(editingVisit, currentUserId, 'geologistId', { isAdmin: currentUser?.role === 'ADMIN' })}
                />
              ) : null}

              <label className="member-form-field">
                <span className="member-form-label">Mining site <span className="required">*</span></span>
                <select name="memberId" value={form.memberId} onChange={onFieldChange} required>
                  <option value="">Select member</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.companyName}</option>
                  ))}
                </select>
              </label>

              <label className="member-form-field">
                <span className="member-form-label">Visit date <span className="required">*</span></span>
                <input type="date" name="visitDate" value={form.visitDate} onChange={onFieldChange} required />
              </label>

              <div className="field-visit-gps-panel">
                <div className="field-visit-gps-head">
                  <span className="member-form-label">GPS coordinates</span>
                  <button type="button" className="btn-secondary field-visit-gps-btn" onClick={onCaptureGps} disabled={gpsLoading || saving}>
                    {gpsLoading ? 'Locating…' : 'Use device location'}
                  </button>
                </div>
                <p className="field-visit-gps-value">{formatGps(form.gpsLat || null, form.gpsLng || null)}</p>
                {gpsMessage ? <p className="field-visit-gps-hint">{gpsMessage}</p> : null}
                <p className="field-visit-gps-hint">Coordinates are auto-detected from PDF when possible, otherwise captured from your device on save.</p>
              </div>

              <label className="member-form-field">
                <span className="member-form-label">
                  Geology report PDF {!editingVisit ? <span className="required">*</span> : null}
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
                {editingVisit?.hasPdf && !pdfFile ? (
                  <div className="field-visit-file-actions">
                    <span className="field-visit-file-name">Current: {editingVisit.pdfFileName || 'report.pdf'}</span>
                    <button type="button" className="btn-view field-visits-pdf-btn" onClick={() => openSavedPdfViewer(editingVisit)}>
                      View
                    </button>
                  </div>
                ) : null}
              </label>

              <label className="member-form-field">
                <span className="member-form-label">Visit notes</span>
                <textarea name="notes" value={form.notes} onChange={onFieldChange} rows={4} maxLength={2000} placeholder="Observations, formations, recommendations…" />
              </label>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving
                    ? 'Saving…'
                    : editingVisit?.submissionStatus === 'REJECTED'
                      ? 'Resubmit for review'
                      : editingVisit
                        ? 'Save changes'
                        : 'Save visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete field visit</h3>
            <p>
              Delete the visit to <strong>{deleteTarget.memberName}</strong> on <strong>{deleteTarget.visitDate}</strong>?
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Yes, delete</button>
            </div>
          </div>
        </div>
      )}

      {viewVisit ? (
        <FieldVisitViewModal
          visit={viewVisit}
          siteName={viewVisit.memberName || memberMap.get(String(viewVisit.memberId)) || 'Mining site'}
          reviewing={reviewing}
          canMutate={canMutateVisit(viewVisit)}
          canRevise={canReviseOwnReport(viewVisit, currentUserId, 'geologistId', { isAdmin: currentUser?.role === 'ADMIN' })}
          canReviewReports={canReviewReports}
          onClose={() => !reviewing && setViewVisit(null)}
          onEdit={() => {
            openEditModal(viewVisit);
            setViewVisit(null);
          }}
          onDelete={() => {
            setDeleteTarget(viewVisit);
            setViewVisit(null);
          }}
          onApprove={() => onApprove(viewVisit)}
          onReturn={() => {
            setReturnTarget(viewVisit);
            setViewVisit(null);
          }}
          onViewPdf={() => {
            openSavedPdfViewer(viewVisit);
            setViewVisit(null);
          }}
          onDownloadPdf={() => {
            downloadFieldVisitPdf(viewVisit.id, viewVisit.pdfFileName || 'geology-report.pdf');
          }}
        />
      ) : null}

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return field visit to staff"
          reportLabel="field visit"
          reviewing={reviewing}
          onClose={() => !reviewing && setReturnTarget(null)}
          onSubmit={submitReturn}
        />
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
