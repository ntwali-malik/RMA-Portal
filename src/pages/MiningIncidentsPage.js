import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isMineEngineerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import {
  createMiningIncident,
  deleteMiningIncident,
  downloadMiningIncidentPdf,
  fetchMiningIncidentPdfBlob,
  listMiningIncidentMemberOptions,
  listMiningIncidents,
  reviewMiningIncident,
  updateMiningIncident,
} from '../services/miningIncidentService';
import StaffReportReturnModal from '../components/StaffReportReturnModal';
import StaffReportRejectionNotice from '../components/StaffReportRejectionNotice';
import StaffReportReviewButtons from '../components/StaffReportReviewButtons';
import PdfViewerModal from '../components/PdfViewerModal';
import { canMutateOwnReport, canReviseOwnReport, formatSubmissionStatusShort } from '../utils/staffReportStatus';
import { ApiError } from '../services/userService';
import {
  INCIDENT_TYPES,
  INVESTIGATION_STATUS,
  SEVERITY_LEVELS,
  SHIFT_OPTIONS,
  formatMiningIncidentLocation,
  formatPersonNamesList,
  incidentTypeLabel,
  investigationStatusClass,
  investigationStatusLabel,
  severityClass,
  severityLabel,
  shiftLabel,
} from '../utils/miningIncidentFormat';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './miningIncidentsPage.css';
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
    incidentDate: todayIso(),
    incidentTime: '',
    incidentType: '',
    severity: '',
    shift: '',
    workArea: '',
    location: staffAssignedLocation(user),
    personsInjured: '0',
    fatalities: '0',
    injuredPersonNames: '',
    deceasedPersonNames: '',
    equipmentInvolved: '',
    immediateCause: '',
    correctiveActions: '',
    operationsSuspended: false,
    investigationStatus: 'OPEN',
    notes: '',
  };
}

function incidentLocationLabel(row) {
  return formatMiningIncidentLocation(row);
}

function incidentLocationParts(row) {
  const village = String(row?.village || '').trim();
  const sector = String(row?.sector || '').trim();
  const cell = String(row?.cell || '').trim();
  const secondary = [sector, cell].filter(Boolean).join(' · ');
  return {
    primary: village || cell || sector || '—',
    secondary: village ? secondary : [cell].filter(Boolean).join(' · '),
    full: incidentLocationLabel(row),
  };
}

function casualtyNamesTitle(row) {
  const parts = [];
  const injured = formatPersonNamesList(row.injuredPersonNames);
  const deceased = formatPersonNamesList(row.deceasedPersonNames);
  if (injured && injured !== '—') parts.push(`Injured: ${injured}`);
  if (deceased && deceased !== '—') parts.push(`Deceased: ${deceased}`);
  return parts.join('\n') || undefined;
}

function DetailRow({ label, children }) {
  return (
    <div className="tc-detail-row">
      <dt className="tc-detail-label">{label}</dt>
      <dd className="tc-detail-value">{children}</dd>
    </div>
  );
}

function MiningIncidentViewModal({
  incident,
  companyName,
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
  if (!incident) return null;

  const location = incidentLocationParts(incident);
  const injured = Number(incident.personsInjured) || 0;
  const fatalities = Number(incident.fatalities) || 0;
  const injuredNames = formatPersonNamesList(incident.injuredPersonNames);
  const deceasedNames = formatPersonNamesList(incident.deceasedPersonNames);

  return (
    <div className="member-modal-overlay" role="presentation" onClick={() => !reviewing && onClose()}>
      <div
        className="member-modal travel-clearance-view-modal mining-incident-view-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mi-view-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="tc-view-hero">
          <div className="tc-view-hero-top">
            <div className="tc-view-hero-text">
              <p className="tc-view-eyebrow">Mining incident · {incident.incidentDate || '—'}</p>
              <h2 id="mi-view-title">{companyName}</h2>
              <p className="tc-view-subtitle">{incidentTypeLabel(incident.incidentType)}</p>
            </div>
            <button type="button" className="tc-view-close" aria-label="Close" onClick={() => !reviewing && onClose()} disabled={reviewing}>
              ×
            </button>
          </div>
          <div className="tc-view-hero-badges">
            <span className={severityClass(incident.severity)}>{severityLabel(incident.severity)}</span>
            <span className={investigationStatusClass(incident.investigationStatus)}>
              {investigationStatusLabel(incident.investigationStatus)}
            </span>
            <span className={`travel-clearance-status travel-clearance-status--${String(incident.submissionStatus || '').toLowerCase()}`}>
              <span className="travel-clearance-status-dot" aria-hidden="true" />
              {formatSubmissionStatusShort(incident.submissionStatus)}
            </span>
            {incident.hasPdf ? <span className="tc-view-chip">PDF attached</span> : null}
            {incident.shift ? <span className="tc-view-chip">{shiftLabel(incident.shift)}</span> : null}
          </div>
        </header>

        <div className="tc-view-scroll">
          {incident.submissionStatus === 'REJECTED' ? (
            <div className="tc-detail-section">
              <StaffReportRejectionNotice
                reviewerName={incident.reviewerName}
                rejectionReason={incident.rejectionReason}
                canRevise={canRevise}
              />
            </div>
          ) : null}

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Incident summary</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Date">{incident.incidentDate || '—'}</DetailRow>
              <DetailRow label="Mining company">{companyName}</DetailRow>
              {incident.staffName ? <DetailRow label="Mine engineer">{incident.staffName}</DetailRow> : null}
              <DetailRow label="Type">{incidentTypeLabel(incident.incidentType)}</DetailRow>
              <DetailRow label="Severity">
                <span className={severityClass(incident.severity)}>{severityLabel(incident.severity)}</span>
              </DetailRow>
              <DetailRow label="Work area">{incident.workArea || '—'}</DetailRow>
              <DetailRow label="Shift">{shiftLabel(incident.shift)}</DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Location</h3>
            <dl className="tc-detail-list">
              <DetailRow label="District">{incident.district || '—'}</DetailRow>
              <DetailRow label="Sector">{incident.sector || '—'}</DetailRow>
              <DetailRow label="Cell">{incident.cell || '—'}</DetailRow>
              <DetailRow label="Village">{incident.village || location.primary}</DetailRow>
              <DetailRow label="Full path">{location.full}</DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Casualties</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Injured">
                <div className="mi-view-casualty-block">
                  <span className={`mi-chip mi-chip--injured${injured ? '' : ' is-muted'}`}>{injured} injured</span>
                  {injuredNames && injuredNames !== '—' ? (
                    <p className="mi-view-names">{injuredNames}</p>
                  ) : null}
                </div>
              </DetailRow>
              <DetailRow label="Deceased">
                <div className="mi-view-casualty-block">
                  {fatalities > 0 ? (
                    <span className="mi-chip mi-chip--fatal">{fatalities} deceased</span>
                  ) : (
                    <span className="mi-chip mi-chip--ok">0 deceased</span>
                  )}
                  {deceasedNames && deceasedNames !== '—' ? (
                    <p className="mi-view-names mi-view-names--deceased">{deceasedNames}</p>
                  ) : null}
                </div>
              </DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section">
            <h3 className="tc-detail-section-title">Investigation & notes</h3>
            <dl className="tc-detail-list">
              <DetailRow label="Investigation">
                <span className={investigationStatusClass(incident.investigationStatus)}>
                  {investigationStatusLabel(incident.investigationStatus)}
                </span>
              </DetailRow>
              <DetailRow label="Review status">
                <span className={`travel-clearance-status travel-clearance-status--${String(incident.submissionStatus || '').toLowerCase()}`}>
                  <span className="travel-clearance-status-dot" aria-hidden="true" />
                  {formatSubmissionStatusShort(incident.submissionStatus)}
                </span>
              </DetailRow>
              {incident.reviewerName ? <DetailRow label="Reviewed by">{incident.reviewerName}</DetailRow> : null}
              <DetailRow label="Notes">
                {incident.notes?.trim() ? incident.notes : '—'}
              </DetailRow>
            </dl>
          </section>

          <section className="tc-detail-section tc-detail-section--document">
            <h3 className="tc-detail-section-title">Incident report</h3>
            {incident.hasPdf ? (
              <div className="tc-view-pdf-card">
                <div className="tc-view-pdf-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <div className="tc-view-pdf-copy">
                  <strong>{incident.pdfFileName || 'mining-incident.pdf'}</strong>
                  <span>Attached incident report PDF</span>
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
            {incident.hasPdf ? (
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
                  {incident.submissionStatus === 'REJECTED' ? 'Revise & resubmit' : 'Edit report'}
                </button>
              </>
            ) : null}
            <StaffReportReviewButtons
              submissionStatus={incident.submissionStatus}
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
    if (error.status === 403) return 'You do not have permission to record mining incidents.';
    if (typeof error.body === 'string' && error.body) return error.body;
    if (error.body && typeof error.body === 'object') {
      if (typeof error.body.error === 'string' && error.body.error) return error.body.error;
      if (typeof error.body.message === 'string' && error.body.message) return error.body.message;
    }
    return error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function MiningIncidentsPage({
  embedded = false,
  currentUserId = null,
  isReviewer = false,
  currentUser = null,
  canRecord: canRecordProp = null,
  canReviewReports = false,
}) {
  const lockStaffLocation = isMineEngineerStaffUser(currentUser) && !isReviewer;
  const showEngineerColumn = isReviewer || lockStaffLocation;
  const [incidents, setIncidents] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, showFeedback, clearFeedback } = useFeedbackModal();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewIncident, setViewIncident] = useState(null);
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

  async function openSavedPdfViewer(incident) {
    const fileName = incident.pdfFileName || 'mining-incident.pdf';
    setPdfViewer({
      title: incident.memberName || 'Mining incident report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadMiningIncidentPdf(incident.id, fileName),
    });
    try {
      const blob = await fetchMiningIncidentPdfBlob(incident.id);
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
      const incidentData = await listMiningIncidents();
      setIncidents(Array.isArray(incidentData) ? incidentData : []);
      try {
        const memberData = await listMiningIncidentMemberOptions();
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
      showFeedback(normalizeError(e), 'Could not load mining incidents');
      setIncidents([]);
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

  const filteredIncidents = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return incidents;
    return incidents.filter((row) =>
      [
        row.memberName,
        row.staffName,
        row.incidentType,
        row.severity,
        row.workArea,
        row.notes,
        row.injuredPersonNames,
        row.deceasedPersonNames,
        row.district,
        row.incidentDate,
        incidentTypeLabel(row.incidentType),
        severityLabel(row.severity),
        investigationStatusLabel(row.investigationStatus),
        incidentLocationLabel(row),
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q))
    );
  }, [incidents, query]);

  function openCreateModal() {
    setEditingIncident(null);
    setForm(emptyForm(currentUser));
    setPdfFile(null);
    clearFeedback();
    setIsModalOpen(true);
  }

  function openEditModal(incident) {
    setEditingIncident(incident);
    setForm({
      memberId: incident.memberId != null ? String(incident.memberId) : '',
      incidentDate: incident.incidentDate || todayIso(),
      incidentTime: incident.incidentTime ? String(incident.incidentTime).slice(0, 5) : '',
      incidentType: incident.incidentType || '',
      severity: incident.severity || '',
      shift: incident.shift || '',
      workArea: incident.workArea || '',
      location: {
        province: incident.province || '',
        district: incident.district || '',
        sector: incident.sector || '',
        cell: incident.cell || '',
        village: incident.village || '',
      },
      personsInjured: incident.personsInjured != null ? String(incident.personsInjured) : '0',
      fatalities: incident.fatalities != null ? String(incident.fatalities) : '0',
      injuredPersonNames: incident.injuredPersonNames || '',
      deceasedPersonNames: incident.deceasedPersonNames || '',
      equipmentInvolved: incident.equipmentInvolved || '',
      immediateCause: incident.immediateCause || '',
      correctiveActions: incident.correctiveActions || '',
      operationsSuspended: Boolean(incident.operationsSuspended),
      investigationStatus: incident.investigationStatus || 'OPEN',
      notes: incident.notes || '',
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
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  }

  function onLocationChange(location) {
    setForm((prev) => ({ ...prev, location }));
  }

  async function onPdfSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showFeedback('Please choose a PDF incident report.', VALIDATION_FEEDBACK_TITLE);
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
      incidentDate: form.incidentDate,
      incidentTime: form.incidentTime.trim() || null,
      incidentType: form.incidentType,
      severity: form.severity,
      shift: form.shift.trim() || null,
      workArea: form.workArea.trim() || null,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
      personsInjured: Number(form.personsInjured) || 0,
      fatalities: Number(form.fatalities) || 0,
      injuredPersonNames: form.injuredPersonNames.trim() || null,
      deceasedPersonNames: form.deceasedPersonNames.trim() || null,
      equipmentInvolved: form.equipmentInvolved.trim() || null,
      immediateCause: form.immediateCause.trim() || null,
      correctiveActions: form.correctiveActions.trim() || null,
      operationsSuspended: Boolean(form.operationsSuspended),
      investigationStatus: form.investigationStatus,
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

    if (!form.memberId) {
      showFeedback('Select the mining company where the incident occurred.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!form.incidentDate || !form.incidentType || !form.severity || !form.investigationStatus) {
      showFeedback('Incident date, type, severity, and investigation status are required.', VALIDATION_FEEDBACK_TITLE);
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
      showFeedback('Select district, sector, cell, and village for the incident location.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    const fatalitiesCount = Number(form.fatalities) || 0;
    if (fatalitiesCount > 0 && !form.deceasedPersonNames.trim()) {
      showFeedback('Enter the full names of people who died in the accident.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    const injuredCount = Number(form.personsInjured) || 0;
    if (injuredCount > 0 && !form.injuredPersonNames.trim()) {
      showFeedback('Enter the names of injured persons when injuries are recorded.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!editingIncident && !pdfFile) {
      showFeedback('Attach the incident report PDF.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }

    try {
      const payload = await buildPayload();
      if (editingIncident?.id != null) {
        await updateMiningIncident(String(editingIncident.id), payload);
      } else {
        await createMiningIncident(payload);
      }
      setIsModalOpen(false);
      await fetchData();
    } catch (err) {
      showFeedback(normalizeError(err), editingIncident ? 'Could not update incident' : 'Could not record incident');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(incident) {
    try {
      await deleteMiningIncident(String(incident.id));
      setDeleteTarget(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not delete mining incident');
    }
  }

  function canMutateIncident(incident) {
    return canMutateOwnReport(incident, currentUserId, 'staffId', {
      isAdmin: currentUser?.role === 'ADMIN',
    });
  }

  async function onApprove(incident) {
    setReviewing(true);
    clearFeedback();
    try {
      await reviewMiningIncident(String(incident.id), { approved: true });
      setViewIncident(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not approve incident report');
    } finally {
      setReviewing(false);
    }
  }

  async function submitReturn(feedback) {
    if (!returnTarget) return;
    setReviewing(true);
    clearFeedback();
    try {
      await reviewMiningIncident(String(returnTarget.id), {
        approved: false,
        rejectionReason: feedback,
      });
      setReturnTarget(null);
      setViewIncident(null);
      await fetchData();
    } catch (e) {
      showFeedback(normalizeError(e), 'Could not return incident report');
    } finally {
      setReviewing(false);
    }
  }

  const exportRows = useMemo(
    () =>
      filteredIncidents.map((row) => ({
        incidentDate: row.incidentDate || '—',
        memberName: row.memberName || memberMap.get(String(row.memberId)) || '—',
        staffName: row.staffName || '—',
        incidentType: incidentTypeLabel(row.incidentType),
        severity: severityLabel(row.severity),
        workArea: row.workArea || '—',
        district: row.district || '—',
        location: incidentLocationLabel(row),
        personsInjured: row.personsInjured ?? 0,
        injuredNames: formatPersonNamesList(row.injuredPersonNames),
        fatalities: row.fatalities ?? 0,
        deceasedNames: formatPersonNamesList(row.deceasedPersonNames),
        investigationStatus: investigationStatusLabel(row.investigationStatus),
        report: row.hasPdf ? row.pdfFileName || 'Attached' : '—',
        notes: row.notes || '—',
      })),
    [filteredIncidents, memberMap]
  );

  const exportColumns = useMemo(() => {
    const cols = [
      { key: 'incidentDate', label: 'Incident date' },
      { key: 'memberName', label: 'Mining company' },
    ];
    if (showEngineerColumn) cols.push({ key: 'staffName', label: 'Mine engineer' });
    cols.push(
      { key: 'incidentType', label: 'Incident type' },
      { key: 'severity', label: 'Severity' },
      { key: 'workArea', label: 'Work area' },
      { key: 'district', label: 'District' },
      { key: 'location', label: 'Sector · Cell · Village' },
      { key: 'personsInjured', label: 'Injured' },
      { key: 'injuredNames', label: 'Injured persons' },
      { key: 'fatalities', label: 'Fatalities' },
      { key: 'deceasedNames', label: 'Deceased persons' },
      { key: 'investigationStatus', label: 'Investigation' },
      { key: 'report', label: 'Report PDF' },
      { key: 'notes', label: 'Notes' }
    );
    return cols;
  }, [showEngineerColumn]);

  const exportMeta = useMemo(
    () => ({
      title: isReviewer ? 'Mining incidents register' : 'Mining incidents in your operating area',
      subtitle: 'Operational accidents and safety incidents at mining sites.',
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
      filename: isReviewer ? 'mining_incidents_register' : 'my_mining_incidents',
    });
  }

  async function onExportPdf() {
    await exportReportToPdf({
      ...exportMeta,
      columns: exportColumns,
      rows: exportRows,
      filename: isReviewer ? 'mining_incidents_register' : 'my_mining_incidents',
    });
  }

  const canRecord = canRecordProp != null ? Boolean(canRecordProp) : isReviewer || lockStaffLocation;

  return (
    <>
      <main className={`members-page mining-incidents-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div className="mining-incidents-header-text">
              <p>
                Record operational accidents with Rwanda administrative location (district, sector, cell, village) and document injured persons and fatalities by name.
              </p>
            </div>
            <div className="members-header-actions mining-incidents-header-actions">
              <button type="button" className="btn-secondary" onClick={onExportExcel} disabled={loading || exportRows.length === 0}>
                Export Excel
              </button>
              <button type="button" className="btn-secondary" onClick={onExportPdf} disabled={loading || exportRows.length === 0}>
                Export PDF
              </button>
              {canRecord ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Report incident
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by company, type, severity, location, or notes…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading mining incidents…</p>
            ) : (
              <div className="members-table-wrap">
                <table className="mining-incidents-table">
                  <thead>
                    <tr>
                      <th className="mi-col-date">Date</th>
                      <th className="mi-col-company">Mining company</th>
                      <th className="mi-col-type">Type</th>
                      <th className="mi-col-severity">Severity</th>
                      <th className="mi-col-casualties">Casualties</th>
                      <th className="mi-col-review">Status</th>
                      <th className="mi-col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIncidents.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="members-empty">
                          No mining incidents recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredIncidents.map((row) => {
                        const company = row.memberName || memberMap.get(String(row.memberId)) || '—';
                        const typeLabel = incidentTypeLabel(row.incidentType);
                        const injured = Number(row.personsInjured) || 0;
                        const fatalities = Number(row.fatalities) || 0;
                        const namesTitle = casualtyNamesTitle(row);
                        return (
                          <tr key={row.id}>
                            <td data-label="Date" className="mi-col-date">
                              <span className="mi-date">{row.incidentDate || '—'}</span>
                            </td>
                            <td data-label="Mining company" className="mi-col-company">
                              <div className="mi-company-cell">
                                <span className="mi-truncate" title={company !== '—' ? company : undefined}>
                                  {company}
                                </span>
                                {row.hasPdf ? (
                                  <span className="field-visits-pdf-tag" title={row.pdfFileName || 'PDF attached'}>
                                    PDF
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td data-label="Type" className="mi-col-type">
                              <span className="mi-truncate" title={typeLabel}>
                                {typeLabel}
                              </span>
                            </td>
                            <td data-label="Severity" className="mi-col-severity">
                              <span className={severityClass(row.severity)}>{severityLabel(row.severity)}</span>
                            </td>
                            <td data-label="Casualties" className="mi-col-casualties mining-incidents-impact">
                              <div className="mi-casualty-chips" title={namesTitle}>
                                <span className={`mi-chip mi-chip--injured${injured ? '' : ' is-muted'}`}>
                                  {injured} injured
                                </span>
                                {fatalities > 0 ? (
                                  <span className="mi-chip mi-chip--fatal">{fatalities} deceased</span>
                                ) : (
                                  <span className="mi-chip mi-chip--ok">0 deceased</span>
                                )}
                              </div>
                            </td>
                            <td data-label="Status" className="mi-col-review">
                              <span className={`travel-clearance-status travel-clearance-status--${String(row.submissionStatus || '').toLowerCase()}`}>
                                <span className="travel-clearance-status-dot" aria-hidden="true" />
                                {formatSubmissionStatusShort(row.submissionStatus)}
                              </span>
                            </td>
                            <td data-label="Actions" className="actions-cell mi-col-actions">
                              <button
                                type="button"
                                className="mi-view-btn"
                                onClick={() => setViewIncident(row)}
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
          <div className="member-modal mining-incident-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>
                {editingIncident?.submissionStatus === 'REJECTED'
                  ? 'Revise incident report'
                  : editingIncident
                    ? 'Update incident report'
                    : 'Report mining incident'}
              </h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form mining-incident-form">
              {editingIncident?.submissionStatus === 'REJECTED' ? (
                <StaffReportRejectionNotice
                  reviewerName={editingIncident.reviewerName}
                  rejectionReason={editingIncident.rejectionReason}
                  canRevise={canReviseOwnReport(editingIncident, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
                />
              ) : null}

              <div className="mining-incident-form-section">
                <h3 className="mining-incident-section-title">Incident details</h3>
                <div className="mining-incident-form-grid">
                  <label className="member-form-field mining-incident-field-wide">
                    <span className="member-form-label">Mining company <span className="required">*</span></span>
                    <select name="memberId" value={form.memberId} onChange={onFieldChange} required>
                      <option value="">Select company</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>{m.companyName}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Incident date <span className="required">*</span></span>
                    <input type="date" name="incidentDate" value={form.incidentDate} onChange={onFieldChange} required />
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Incident time</span>
                    <input type="time" name="incidentTime" value={form.incidentTime} onChange={onFieldChange} />
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Incident type <span className="required">*</span></span>
                    <select name="incidentType" value={form.incidentType} onChange={onFieldChange} required>
                      <option value="">Select type</option>
                      {INCIDENT_TYPES.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Severity <span className="required">*</span></span>
                    <select name="severity" value={form.severity} onChange={onFieldChange} required>
                      <option value="">Select severity</option>
                      {SEVERITY_LEVELS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Shift</span>
                    <select name="shift" value={form.shift} onChange={onFieldChange}>
                      {SHIFT_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>

                  <label className="member-form-field mining-incident-field-wide">
                    <span className="member-form-label">Work area / zone</span>
                    <input
                      type="text"
                      name="workArea"
                      value={form.workArea}
                      onChange={onFieldChange}
                      maxLength={200}
                      placeholder="e.g. Pit 3, processing plant, haul road section B"
                    />
                  </label>
                </div>
              </div>

              <div className="mining-incident-form-section">
                <h3 className="mining-incident-section-title">Site location (Rwanda)</h3>
                <p className="mining-incident-section-hint">
                  Record the exact administrative location of the incident — district, sector, cell, and village.
                  {lockStaffLocation ? ' Province and district are set from your operating area.' : ''}
                </p>
                {form.location.district && form.location.sector && form.location.cell && form.location.village ? (
                  <div className="mining-incident-location-preview" aria-live="polite">
                    <span className="mining-incident-location-preview-label">Selected location</span>
                    <strong>{formatMiningIncidentLocation(form.location)}</strong>
                  </div>
                ) : null}
                <LocationCascade
                  value={form.location}
                  onChange={onLocationChange}
                  required
                  disabled={saving}
                  lockProvince={lockStaffLocation}
                  lockDistrict={lockStaffLocation}
                />
              </div>

              <div className="mining-incident-form-section mining-incident-form-section--casualties">
                <h3 className="mining-incident-section-title">Casualties & affected persons</h3>
                <p className="mining-incident-section-hint">
                  Record counts and full names. Use one name per line when listing multiple people.
                </p>
                <div className="mining-incident-form-grid">
                  <label className="member-form-field">
                    <span className="member-form-label">Persons injured</span>
                    <input type="number" name="personsInjured" min="0" value={form.personsInjured} onChange={onFieldChange} />
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">
                      Fatalities{Number(form.fatalities) > 0 ? <span className="required"> *</span> : null}
                    </span>
                    <input type="number" name="fatalities" min="0" value={form.fatalities} onChange={onFieldChange} />
                  </label>

                  <label className="member-form-field mining-incident-field-wide">
                    <span className="member-form-label">
                      Names of injured persons{Number(form.personsInjured) > 0 ? <span className="required"> *</span> : null}
                    </span>
                    <textarea
                      name="injuredPersonNames"
                      value={form.injuredPersonNames}
                      onChange={onFieldChange}
                      rows={3}
                      maxLength={2000}
                      placeholder={'Jean Baptiste Uwimana\nMarie Claire Mukamana'}
                    />
                  </label>

                  <label className="member-form-field mining-incident-field-wide">
                    <span className="member-form-label">
                      Names of people who died{Number(form.fatalities) > 0 ? <span className="required"> *</span> : null}
                    </span>
                    <textarea
                      name="deceasedPersonNames"
                      value={form.deceasedPersonNames}
                      onChange={onFieldChange}
                      rows={3}
                      maxLength={2000}
                      placeholder={'Full legal name of each person who died in the accident'}
                      className={Number(form.fatalities) > 0 ? 'mining-incident-textarea--required' : ''}
                    />
                  </label>
                </div>
              </div>

              <div className="mining-incident-form-section">
                <h3 className="mining-incident-section-title">Impact & response</h3>
                <div className="mining-incident-form-grid">
                  <label className="member-form-field mining-incident-field-wide">
                    <span className="member-form-label">Equipment involved</span>
                    <input
                      type="text"
                      name="equipmentInvolved"
                      value={form.equipmentInvolved}
                      onChange={onFieldChange}
                      maxLength={300}
                      placeholder="Excavator, conveyor, drill rig, etc."
                    />
                  </label>

                  <label className="member-form-field mining-incident-checkbox">
                    <input
                      type="checkbox"
                      name="operationsSuspended"
                      checked={form.operationsSuspended}
                      onChange={onFieldChange}
                    />
                    <span>Operations suspended at site</span>
                  </label>

                  <label className="member-form-field">
                    <span className="member-form-label">Investigation status <span className="required">*</span></span>
                    <select name="investigationStatus" value={form.investigationStatus} onChange={onFieldChange} required>
                      {INVESTIGATION_STATUS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="member-form-field">
                  <span className="member-form-label">Immediate cause</span>
                  <textarea
                    name="immediateCause"
                    value={form.immediateCause}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={2000}
                    placeholder="What directly led to the incident?"
                  />
                </label>

                <label className="member-form-field">
                  <span className="member-form-label">Corrective actions taken</span>
                  <textarea
                    name="correctiveActions"
                    value={form.correctiveActions}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={2000}
                    placeholder="Containment, evacuation, repairs, notifications…"
                  />
                </label>

                <label className="member-form-field">
                  <span className="member-form-label">Additional notes</span>
                  <textarea
                    name="notes"
                    value={form.notes}
                    onChange={onFieldChange}
                    rows={3}
                    maxLength={2000}
                    placeholder="Witnesses, follow-up inspections, regulator contact…"
                  />
                </label>

                <label className="member-form-field">
                  <span className="member-form-label">
                    Incident report PDF {!editingIncident ? <span className="required">*</span> : null}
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
                  {editingIncident?.hasPdf && !pdfFile ? (
                    <div className="field-visit-file-actions">
                      <span className="field-visit-file-name">Current: {editingIncident.pdfFileName || 'mining-incident.pdf'}</span>
                      <button type="button" className="btn-view field-visits-pdf-btn" onClick={() => openSavedPdfViewer(editingIncident)}>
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
                    : editingIncident?.submissionStatus === 'REJECTED'
                      ? 'Resubmit for review'
                      : editingIncident
                        ? 'Save changes'
                        : 'Save report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Delete incident report</h3>
            <p>
              Delete the incident at <strong>{deleteTarget.memberName}</strong> on <strong>{deleteTarget.incidentDate}</strong>?
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>Yes, delete</button>
            </div>
          </div>
        </div>
      )}

      {viewIncident ? (
        <MiningIncidentViewModal
          incident={viewIncident}
          companyName={viewIncident.memberName || memberMap.get(String(viewIncident.memberId)) || 'Mining company'}
          reviewing={reviewing}
          canMutate={canMutateIncident(viewIncident)}
          canRevise={canReviseOwnReport(viewIncident, currentUserId, 'staffId', { isAdmin: currentUser?.role === 'ADMIN' })}
          canReviewReports={canReviewReports}
          onClose={() => !reviewing && setViewIncident(null)}
          onEdit={() => {
            openEditModal(viewIncident);
            setViewIncident(null);
          }}
          onDelete={() => {
            setDeleteTarget(viewIncident);
            setViewIncident(null);
          }}
          onApprove={() => onApprove(viewIncident)}
          onReturn={() => {
            setReturnTarget(viewIncident);
            setViewIncident(null);
          }}
          onViewPdf={() => {
            openSavedPdfViewer(viewIncident);
            setViewIncident(null);
          }}
          onDownloadPdf={() => {
            downloadMiningIncidentPdf(viewIncident.id, viewIncident.pdfFileName || 'mining-incident.pdf');
          }}
        />
      ) : null}

      {returnTarget ? (
        <StaffReportReturnModal
          title="Return incident report to staff"
          reportLabel="incident report"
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
