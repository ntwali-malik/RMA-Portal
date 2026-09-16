import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createEnvironmentalInspection,
  deleteEnvironmentalInspection,
  downloadEnvironmentalInspectionPdf,
  fetchEnvironmentalInspectionPdfBlob,
  listEnvironmentalInspectionMemberOptions,
  listEnvironmentalInspections,
  reviewEnvironmentalInspection,
  updateEnvironmentalInspection,
} from '../services/environmentalInspectionService';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import PdfViewerModal from '../components/PdfViewerModal';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import StaffReportRejectionNotice from '../components/StaffReportRejectionNotice';
import StaffReportReviewButtons from '../components/StaffReportReviewButtons';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import { isEnvironmentalistStaffUser } from '../auth/authSession';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './environmentalInspectionsPage.css';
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
    visitDate: todayIso(),
    notes: '',
    location: staffAssignedLocation(user),
  };
}

function inspectionLocationLabel(inspection) {
  return formatLocationPath([
    inspection?.sector,
    inspection?.cell,
    inspection?.village,
  ]) || '—';
}

function inspectionFullLocationLabel(inspection) {
  return formatLocationPath([
    inspection?.province,
    inspection?.district,
    inspection?.sector,
    inspection?.cell,
    inspection?.village,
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

function EnvironmentalInspectionViewModal({
  inspection,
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
  if (!inspection) return null;

  return (
    <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && onClose()}>
      <div
        className="member-modal travel-clearance-view-modal env-inspection-view-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ei-view-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tc-view-hero">
          <div className="tc-view-hero-top">
            <div className="tc-view-hero-text">
              <p className="tc-view-eyebrow">Environmental inspection · {inspection.visitDate || '—'}</p>
              <h2 id="ei-view-title">{siteName}</h2>
              {inspection.staffName ? (
                <p className="tc-view-subtitle">Recorded by {inspection.staffName}</p>
              ) : null}
            </div>
            <button type="button" className="tc-view-close" aria-label="Close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
              ×
            </button>
          </div>
          <div className="tc-view-hero-badges">
            <span className={`travel-clearance-status travel-clearance-status--${String(inspection.submissionStatus || '').toLowerCase()}`}>
              <span className="travel-clearance-status-dot" aria-hidden="true" />
              {formatSubmissionStatusShort(inspection.submissionStatus)}
            </span>
            {inspection.hasPdf ? <span className="tc-view-chip">PDF attached</span> : null}
            {inspection.district ? <span className="tc-view-chip">{inspection.district}</span> : null}
            {inspection.province ? <span className="tc-view-chip">{inspection.province}</span> : null}
          </div>
        </header>

        <div className="tc-view-scroll">
          {inspection.submissionStatus === 'REJECTED' ? (
            <div className="tc-detail-section">
              <StaffReportRejectionNotice
                reviewerName={inspection.reviewerName}
                rejectionReason={inspection.rejectionReason}
                canRevise={canRevise}
              />
            </div>
          ) : null}

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Inspection summary</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Visit date">{inspection.visitDate || '—'}</DetailRow>
              <DetailRow label="Mining site">{siteName}</DetailRow>
              {inspection.staffName ? <DetailRow label="Staff">{inspection.staffName}</DetailRow> : null}
              <DetailRow label="Status">
                <span className={`travel-clearance-status travel-clearance-status--${String(inspection.submissionStatus || '').toLowerCase()}`}>
                  <span className="travel-clearance-status-dot" aria-hidden="true" />
                  {formatSubmissionStatusShort(inspection.submissionStatus)}
                </span>
              </DetailRow>
              {inspection.reviewerName ? <DetailRow label="Reviewed by">{inspection.reviewerName}</DetailRow> : null}
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Location</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Province">{inspection.province || '—'}</DetailRow>
              <DetailRow label="District">{inspection.district || '—'}</DetailRow>
              <DetailRow label="Sector">{inspection.sector || '—'}</DetailRow>
              <DetailRow label="Cell">{inspection.cell || '—'}</DetailRow>
              <DetailRow label="Village">{inspection.village || '—'}</DetailRow>
              <DetailRow label="Full path">{inspectionFullLocationLabel(inspection)}</DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Notes</h3>
            <p className={`ei-view-notes${inspection.notes?.trim() ? '' : ' ei-view-notes--empty'}`}>
              {inspection.notes?.trim() || 'No notes recorded.'}
            </p>
          </section>

          <section className="tc-detail-section tc-detail-section--document">
            <h3 className="tc-detail-section-title">Inspection report</h3>
            {inspection.hasPdf ? (
              <div className="tc-view-pdf-card">
                <div className="tc-view-pdf-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <div className="tc-view-pdf-copy">
                  <strong>{inspection.pdfFileName || 'environmental-inspection.pdf'}</strong>
                  <span>Attached inspection report PDF</span>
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
            {inspection.hasPdf ? (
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
                  {inspection.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit inspection'}
                </button>
              </>
            ) : null}
            <StaffReportReviewButtons
              submissionStatus={inspection.submissionStatus}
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

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session expired. Please sign in again.';
    if (error.status === 403) return 'You do not have permission to record environmental inspections.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function EnvironmentalInspectionsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  isCoordinatorView = false,
  currentUser = null,
  canRecord: canRecordProp = null,
  canReviewReports = false,
}) {
  const lockStaffLocation = isEnvironmentalistStaffUser(currentUser) && !isReviewer && !isCoordinatorView;
  const [inspections, setInspections] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInspection, setEditingInspection] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewInspection, setViewInspection] = useState(null);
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

  async function openSavedPdfViewer(inspection) {
    const fileName = inspection.pdfFileName || 'environmental-inspection.pdf';
    setPdfViewer({
      title: inspection.memberName || 'Environmental inspection report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadEnvironmentalInspectionPdf(inspection.id, fileName),
    });
    try {
      const blob = await fetchEnvironmentalInspectionPdfBlob(inspection.id);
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
      const inspectionData = await listEnvironmentalInspections();
      setInspections(Array.isArray(inspectionData) ? inspectionData : []);
      try {
        const memberData = await listEnvironmentalInspectionMemberOptions();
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
      showFeedback(normalizeError(e), 'Could not load environmental inspections');
      setInspections([]);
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

  const filteredInspections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return inspections;
    return inspections.filter((row) =>
      [
        row.memberName,
        row.staffName,
        row.notes,
        row.visitDate,
        row.province,
        row.district,
        row.sector,
        row.cell,
        row.village,
        inspectionLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [inspections, query]);

  function openCreateModal() {
    setEditingInspection(null);
    setForm(emptyForm(currentUser));
    setPdfFile(null);
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(inspection) {
    setEditingInspection(inspection);
    setForm({
      memberId: inspection.memberId != null ? String(inspection.memberId) : '',
      visitDate: inspection.visitDate || todayIso(),
      notes: inspection.notes || '',
      location: {
        province: inspection.province || '',
        district: inspection.district || '',
        sector: inspection.sector || '',
        cell: inspection.cell || '',
        village: inspection.village || '',
      },
    });
    setPdfFile(null);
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

  function onLocationChange(location) {
    setForm((prev) => ({ ...prev, location }));
  }

  async function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showFeedback('Please choose a PDF inspection report.', VALIDATION_FEEDBACK_TITLE);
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
      visitDate: form.visitDate,
      notes: form.notes.trim() || null,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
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
      showFeedback('Select the mining site (member) you inspected.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!form.visitDate) {
      showFeedback('Visit date is required.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    const { location } = form;
    if (!location.province || !location.district) {
      showFeedback('Province and district are required. Ask an administrator to set your operating area if they are missing.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!location.sector || !location.cell || !location.village) {
      showFeedback('Select sector, cell, and village for the inspection location.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!editingInspection && !pdfFile) {
      showFeedback('Attach the inspection report PDF.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload();
      if (editingInspection?.id != null) {
        await updateEnvironmentalInspection(String(editingInspection.id), payload);
      } else {
        await createEnvironmentalInspection(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(normalizeError(err), editingInspection ? 'Could not update inspection' : 'Could not record inspection');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(inspection) {
    try {
      await deleteEnvironmentalInspection(String(inspection.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete environmental inspection');
    }
  }

  function canMutateInspection(inspection) {
    if (isCoordinatorView) return false;
    return canMutateOwnReport(inspection, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(inspection) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewEnvironmentalInspection(String(inspection.id), { approved: true });
      setViewInspection(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve inspection');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedback) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewEnvironmentalInspection(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedback,
      });
      setReturnTarget(null);
      setViewInspection(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return inspection');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredInspections.map((row) => ({
        visitDate: row.visitDate || '—',
        memberName: row.memberName || memberMap.get(String(row.memberId)) || '—',
        staffName: row.staffName || '—',
        province: row.province || '—',
        district: row.district || '—',
        location: inspectionLocationLabel(row),
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
        notes: row.notes || '—',
      })),
    [filteredInspections, memberMap]
  );

  const showStaffColumn = isReviewer || isCoordinatorView;
  const registerView = isReviewer || isCoordinatorView;

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'visitDate', label: 'Visit date' },
      { key: 'memberName', label: 'Mining site' },
    ];
    if (showStaffColumn) cols.push({ key: 'staffName', label: 'Environmentalist' });
    cols.push(
      { key: 'province', label: 'Province' },
      { key: 'district', label: 'District' },
      { key: 'location', label: 'Sector / Cell / Village' },
      { key: 'report', label: 'Report PDF' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [showStaffColumn]);

  const exportMeta = useMemo(
    () => ({
      title: registerView ? 'Environmental inspections register' : 'My environmental inspections',
      subtitle: isCoordinatorView
        ? 'Area-wide environmental inspection oversight register.'
        : 'Site environmental inspections with Rwanda administrative location.',
      generatedBy: {
        name: currentUser
          ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim() || currentUser.email
          : '',
        email: currentUser?.email,
        role: currentUser?.role,
      },
      filters: query.trim() ? { Search: query.trim() } : {},
    }),
    [currentUser, registerView, isCoordinatorView, query]
  );

  function onExportExcel() {
    exportReportToExcel({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: registerView ? 'environmental_inspections_register' : 'my_environmental_inspections',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: registerView ? 'environmental_inspections_register' : 'my_environmental_inspections',
    });
  }

  const canRecord =
    canRecordProp != null
      ? Boolean(canRecordProp) && !isCoordinatorView
      : (isReviewer || lockStaffLocation) && !isCoordinatorView;

  return (
    <>
      <main className={`members-page env-inspections-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="env-inspections-header-text">
              <p>
                Record environmental site inspections. Province and district are taken from your operating area; select sector, cell, and village for each visit.
              </p>
            </div>
            <div className="members-header-actions env-inspections-header-actions">
              <button type="button" className="btn-secondary" onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                Export Excel
              </button>
              <button type="button" className="btn-secondary" onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                Export PDF
              </button>
              {canRecord ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Record inspection
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by site, location, notes, or staff…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading environmental inspections…</p>
            ) : (
              <div className="members-table-wrap">
                <table className="env-inspections-table">
                  <thead>
                    <tr>
                      <th className="ei-col-date">Date</th>
                      {showStaffColumn ? <th className="ei-col-staff">Staff</th> : null}
                      <th className="ei-col-site">Mining site</th>
                      <th className="ei-col-district">District</th>
                      <th className="ei-col-location">Location</th>
                      <th className="ei-col-notes">Notes</th>
                      <th className="ei-col-status">Status</th>
                      <th className="ei-col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInspections.length === 0 ? (
                      <tr>
                        <td colSpan={showStaffColumn ? 8 : 7} className="members-empty">
                          No environmental inspections recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredInspections.map((row) => {
                        const siteName = row.memberName || memberMap.get(String(row.memberId)) || '—';
                        const locationLabel = inspectionLocationLabel(row);
                        const notesPreview = row.notes?.trim() || '';
                        return (
                          <tr key={row.id}>
                            <td data-label="Date" className="ei-col-date">
                              <span className="ei-date">{row.visitDate || '—'}</span>
                            </td>
                            {showStaffColumn ? (
                              <td data-label="Staff" className="ei-col-staff">
                                <span className="ei-truncate" title={row.staffName || undefined}>
                                  {row.staffName || '—'}
                                </span>
                              </td>
                            ) : null}
                            <td data-label="Mining site" className="ei-col-site">
                              <span className="ei-truncate" title={siteName !== '—' ? siteName : undefined}>
                                {siteName}
                              </span>
                            </td>
                            <td data-label="District" className="ei-col-district">
                              <span className="ei-truncate" title={row.district || undefined}>
                                {row.district || '—'}
                              </span>
                            </td>
                            <td data-label="Location" className="ei-col-location">
                              <span className="ei-truncate" title={locationLabel !== '—' ? locationLabel : undefined}>
                                {locationLabel}
                              </span>
                            </td>
                            <td data-label="Notes" className="ei-col-notes">
                              <div className="ei-notes-cell">
                                <span
                                  className={`ei-truncate${notesPreview ? '' : ' ei-notes-empty'}`}
                                  title={notesPreview || undefined}
                                >
                                  {notesPreview || '—'}
                                </span>
                                {row.hasPdf ? (
                                  <span className="field-visits-pdf-tag" title={row.pdfFileName || 'PDF attached'}>
                                    PDF
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Status" className="ei-col-status">
                              <span className={`travel-clearance-status travel-clearance-status--${String(row.submissionStatus || '').toLowerCase()}`}>
                                <span className="travel-clearance-status-dot" aria-hidden="true" />
                                {formatSubmissionStatusShort(row.submissionStatus)}
                              </span>
                            </td>
                            <td data-label="Actions" className="actions-cell ei-col-actions">
                              <button
                                type="button"
                                className="ei-view-btn"
                                onClick={() => setViewInspection(row)}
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
          <div className="member-modal env-inspection-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>
                {editingInspection?.submissionStatus === 'REJECTED'
                  ? 'Revise environmental inspection'
                  : editingInspection
                    ? 'Update inspection'
                    : 'Record environmental inspection'}
              </h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form env-inspection-form">
              {editingInspection?.submissionStatus === 'REJECTED' ? (
                <StaffReportRejectionNotice
                  reviewerName={editingInspection.reviewerName}
                  rejectionReason={editingInspection.rejectionReason}
                  canRevise={canReviseOwnReport(editingInspection, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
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

              <div className="member-form-field">
                <span className="member-form-label">Inspection location <span className="required">*</span></span>
                <LocationCascade
                  value={form.location}
                  onChange={onLocationChange}
                  required
                  disabled={saving}
                  lockProvince={lockStaffLocation}
                  lockDistrict={lockStaffLocation}
                />
              </div>

              <label className="member-form-field">
                <span className="member-form-label">
                  Inspection report PDF {!editingInspection ? <span className="required">*</span> : null}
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
                {editingInspection?.hasPdf && !pdfFile ? (
                  <div className="field-visit-file-actions">
                    <span className="field-visit-file-name">Current: {editingInspection.pdfFileName || 'environmental-inspection.pdf'}</span>
                    <button type="button" className="btn-view field-visits-pdf-btn" onClick={() => openSavedPdfViewer(editingInspection)}>
                      View
                    </button>
                  </div>
                ) : null}
              </label>

              <label className="member-form-field">
                <span className="member-form-label">Inspection notes</span>
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={onFieldChange}
                  rows={4}
                  maxLength={2000}
                  placeholder="Environmental observations, compliance notes, follow-up actions…"
                />
              </label>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving
                    ? 'Saving…'
                    : editingInspection?.submissionStatus === 'REJECTED'
                      ? 'Resubmit for review'
                      : editingInspection
                        ? 'Save changes'
                        : 'Save inspection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete inspection</h3>
            <p>
              Delete the inspection at <strong>{deleteTarget.memberName}</strong> on <strong>{deleteTarget.visitDate}</strong>?
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Yes, delete</button>
            </div>
          </div>
        </div>
      )}

      {viewInspection ? (
        <EnvironmentalInspectionViewModal
          inspection={viewInspection}
          siteName={viewInspection.memberName || memberMap.get(String(viewInspection.memberId)) || 'Mining site'}
          reviewing={reviewing}
          canMutate={canMutateInspection(viewInspection)}
          canRevise={canReviseOwnReport(viewInspection, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
          canReviewReports={!isCoordinatorView && canReviewReports}
          onClose={() => !reviewing && setViewInspection(null)}
          onEdit={() => {
            openEditModal(viewInspection);
            setViewInspection(null);
          }}
          onDelete={() => {
            setDeleteTarget(viewInspection);
            setViewInspection(null);
          }}
          onApprove={() => onApprove(viewInspection)}
          onReturn={() => {
            setReturnTarget(viewInspection);
            setViewInspection(null);
          }}
          onViewPdf={() => {
            openSavedPdfViewer(viewInspection);
            setViewInspection(null);
          }}
          onDownloadPdf={() => {
            downloadEnvironmentalInspectionPdf(viewInspection.id, viewInspection.pdfFileName || 'environmental-inspection.pdf');
          }}
        />
      ) : null}

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return inspection to staff"
          reportLabel="inspection"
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
