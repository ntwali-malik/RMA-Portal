import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { isMineEngineerStaffUser } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import {
  createMiningIncident,
  deleteMiningIncident,
  listMiningIncidentMemberOptions,
  listMiningIncidents,
  updateMiningIncident,
} from '../services/miningIncidentService';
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
  const [actionIncident, setActionIncident] = useState(null);
  const [form, setForm] = useState(() => emptyForm(currentUser));

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const [incidentData, memberData] = await Promise.all([
        listMiningIncidents(),
        listMiningIncidentMemberOptions(),
      ]);
      setIncidents(Array.isArray(incidentData) ? incidentData : []);
      setMembers(Array.isArray(memberData) ? memberData : []);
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

  function buildPayload() {
    const { location } = form;
    return {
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

    try {
      const payload = buildPayload();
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
    if (isReviewer) return true;
    if (currentUserId == null || incident.staffId == null) return false;
    return Number(incident.staffId) === Number(currentUserId);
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

  const canRecord = isReviewer || lockStaffLocation;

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
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      {showEngineerColumn ? <th>Engineer</th> : null}
                      <th>Mining company</th>
                      <th>Type</th>
                      <th>Severity</th>
                      <th>District</th>
                      <th>Location</th>
                      <th>Casualties</th>
                      <th>Status</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIncidents.length === 0 ? (
                      <tr>
                        <td colSpan={showEngineerColumn ? 10 : 9} className="members-empty">
                          No mining incidents recorded yet.
                        </td>
                      </tr>
                    ) : (
                      filteredIncidents.map((row) => (
                        <tr key={row.id}>
                          <td data-label="Date">{row.incidentDate || '—'}</td>
                          {showEngineerColumn ? <td data-label="Engineer">{row.staffName || '—'}</td> : null}
                          <td data-label="Mining company">{row.memberName || memberMap.get(String(row.memberId)) || '—'}</td>
                          <td data-label="Type">{incidentTypeLabel(row.incidentType)}</td>
                          <td data-label="Severity">
                            <span className={severityClass(row.severity)}>{severityLabel(row.severity)}</span>
                          </td>
                          <td data-label="District">{row.district || '—'}</td>
                          <td data-label="Location">{incidentLocationLabel(row)}</td>
                          <td data-label="Casualties" className="mining-incidents-impact">
                            <div className="mining-incidents-casualty-summary">
                              <span>{row.personsInjured ?? 0} injured</span>
                              {Number(row.fatalities) > 0 ? (
                                <span className="mining-incidents-fatal">{row.fatalities} deceased</span>
                              ) : (
                                <span className="mining-incidents-casualty-muted">No fatalities</span>
                              )}
                            </div>
                            {row.injuredPersonNames ? (
                              <p className="mining-incidents-names" title="Injured persons">
                                {formatPersonNamesList(row.injuredPersonNames)}
                              </p>
                            ) : null}
                            {row.deceasedPersonNames ? (
                              <p className="mining-incidents-names mining-incidents-names--deceased" title="Deceased persons">
                                {formatPersonNamesList(row.deceasedPersonNames)}
                              </p>
                            ) : null}
                          </td>
                          <td data-label="Status">
                            <span className={investigationStatusClass(row.investigationStatus)}>
                              {investigationStatusLabel(row.investigationStatus)}
                            </span>
                          </td>
                          <td data-label="Actions" className="actions-cell">
                            {canMutateIncident(row) ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open actions for incident at ${row.memberName || 'site'}`}
                                onClick={() => setActionIncident(row)}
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
          <div className="member-modal mining-incident-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editingIncident ? 'Update incident report' : 'Report mining incident'}</h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form mining-incident-form">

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
              </div>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editingIncident ? 'Save changes' : 'Save report'}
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

      {actionIncident && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionIncident(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Incident actions</h3>
            <p>{actionIncident.memberName || 'Mining company'} · {actionIncident.incidentDate || '—'}</p>
            <p className="mining-incident-action-meta">
              {incidentTypeLabel(actionIncident.incidentType)} · {severityLabel(actionIncident.severity)}
              {actionIncident.shift ? ` · ${shiftLabel(actionIncident.shift)}` : ''}
            </p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-edit"
                onClick={() => {
                  openEditModal(actionIncident);
                  setActionIncident(null);
                }}
              >
                Edit report
              </button>
              <button
                type="button"
                className="btn-delete"
                onClick={() => {
                  setDeleteTarget(actionIncident);
                  setActionIncident(null);
                }}
              >
                Delete
              </button>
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
