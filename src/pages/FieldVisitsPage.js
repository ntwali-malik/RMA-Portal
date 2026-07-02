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
  updateFieldVisit,
} from '../services/fieldVisitService';
import PdfViewerModal from '../components/PdfViewerModal';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { captureDeviceGps, formatGps } from '../utils/deviceGps';
import { extractCoordinatesFromPdf } from '../utils/pdfCoordinates';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './fieldVisitsPage.css';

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
    if (error.status === 403) return 'You do not have permission to record field visits.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function FieldVisitsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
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
  const [actionVisit, setActionVisit] = useState(null);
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
      const [visitData, memberData] = await Promise.all([
        listFieldVisits(),
        listFieldVisitMemberOptions(),
      ]);
      setVisits(Array.isArray(visitData) ? visitData : []);
      setMembers(Array.isArray(memberData) ? memberData : []);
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
    if (isReviewer) return true;
    if (currentUserId == null || visit.geologistId == null) return false;
    return Number(visit.geologistId) === Number(currentUserId);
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
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                Record visit
              </button>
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
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      {isReviewer ? <th>Geologist</th> : null}
                      <th>Mining site</th>
                      <th>Coordinates</th>
                      <th>Notes</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVisits.length === 0 ? (
                      <tr>
                        <td colSpan={isReviewer ? 6 : 5} className="members-empty">
                          No field visits recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredVisits.map((v) => (
                        <tr key={v.id}>
                          <td data-label="Date">{v.visitDate || '—'}</td>
                          {isReviewer ? <td data-label="Geologist">{v.geologistName || '—'}</td> : null}
                          <td data-label="Mining site">{v.memberName || memberMap.get(String(v.memberId)) || '—'}</td>
                          <td data-label="Coordinates" className="field-visits-gps">
                            {formatGps(v.gpsLat, v.gpsLng)}
                          </td>
                          <td data-label="Notes">
                            <div className="field-visits-notes-cell">
                              {v.notes ? <span>{v.notes}</span> : null}
                              {v.hasPdf ? (
                                <span className="field-visits-pdf-tag" title={v.pdfFileName || 'PDF attached'}>
                                  PDF
                                </span>
                              ) : null}
                              {!v.notes && !v.hasPdf ? '—' : null}
                            </div>
                          </td>
                          <td data-label="Actions" className="actions-cell">
                            {v.hasPdf || canMutateVisit(v) ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open actions for visit to ${v.memberName || 'site'}`}
                                onClick={() => setActionVisit(v)}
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
          <div className="member-modal field-visit-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editingVisit ? 'Update field visit' : 'Record field visit'}</h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form field-visit-form">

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
                  {saving ? 'Saving…' : editingVisit ? 'Save changes' : 'Save visit'}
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

      {actionVisit && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionVisit(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Visit actions</h3>
            <p>{actionVisit.memberName || 'Mining site'} · {actionVisit.visitDate || '—'}</p>
            {actionVisit.hasPdf ? (
              <p className="field-visit-action-file">{actionVisit.pdfFileName || 'geology-report.pdf'}</p>
            ) : null}
            <div className="row-action-buttons">
              {actionVisit.hasPdf ? (
                <>
                  <button
                    type="button"
                    className="btn-view"
                    onClick={() => {
                      openSavedPdfViewer(actionVisit);
                      setActionVisit(null);
                    }}
                  >
                    View report
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      downloadFieldVisitPdf(actionVisit.id, actionVisit.pdfFileName || 'geology-report.pdf');
                      setActionVisit(null);
                    }}
                  >
                    Download report
                  </button>
                </>
              ) : null}
              {canMutateVisit(actionVisit) ? (
                <>
                  <button
                    type="button"
                    className="btn-edit"
                    onClick={() => {
                      openEditModal(actionVisit);
                      setActionVisit(null);
                    }}
                  >
                    Edit visit
                  </button>
                  <button
                    type="button"
                    className="btn-delete"
                    onClick={() => {
                      setDeleteTarget(actionVisit);
                      setActionVisit(null);
                    }}
                  >
                    Delete
                  </button>
                </>
              ) : null}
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
