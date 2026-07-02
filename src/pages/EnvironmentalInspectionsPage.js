import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import {
  createEnvironmentalInspection,
  deleteEnvironmentalInspection,
  listEnvironmentalInspectionMemberOptions,
  listEnvironmentalInspections,
  updateEnvironmentalInspection,
} from '../services/environmentalInspectionService';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { useFeedbackModal, VALIDATION_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { formatLocationPath } from '../services/locationService';
import { isEnvironmentalistStaffUser } from '../auth/authSession';
import { exportReportToExcel, exportReportToPdf } from '../utils/reportExport';
import './membersPage.css';
import './environmentalInspectionsPage.css';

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
  const [actionInspection, setActionInspection] = useState(null);
  const [form, setForm] = useState(() => emptyForm(currentUser));

  const fetchData = useCallback(async () => {
    setLoading(true);
    clearFeedback();
    try {
      const [inspectionData, memberData] = await Promise.all([
        listEnvironmentalInspections(),
        listEnvironmentalInspectionMemberOptions(),
      ]);
      setInspections(Array.isArray(inspectionData) ? inspectionData : []);
      setMembers(Array.isArray(memberData) ? memberData : []);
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

  function buildPayload() {
    const { location } = form;
    return {
      memberId: Number(form.memberId),
      visitDate: form.visitDate,
      notes: form.notes.trim() || null,
      province: location.province.trim(),
      district: location.district.trim(),
      sector: location.sector.trim(),
      cell: location.cell.trim(),
      village: location.village.trim(),
    };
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

    try {
      const payload = buildPayload();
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
    if (isReviewer) return true;
    if (currentUserId == null || inspection.staffId == null) return false;
    return Number(inspection.staffId) === Number(currentUserId);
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

  const canRecord = (isReviewer || lockStaffLocation) && !isCoordinatorView;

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
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      {showStaffColumn ? <th>Staff</th> : null}
                      <th>Mining site</th>
                      <th>Province</th>
                      <th>District</th>
                      <th>Location</th>
                      <th>Notes</th>
                      <th aria-label="Actions" />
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
                      filteredInspections.map((row) => (
                        <tr key={row.id}>
                          <td data-label="Date">{row.visitDate || '—'}</td>
                          {showStaffColumn ? <td data-label="Staff">{row.staffName || '—'}</td> : null}
                          <td data-label="Mining site">{row.memberName || memberMap.get(String(row.memberId)) || '—'}</td>
                          <td data-label="Province">{row.province || '—'}</td>
                          <td data-label="District">{row.district || '—'}</td>
                          <td data-label="Location">{inspectionLocationLabel(row)}</td>
                          <td data-label="Notes">{row.notes || '—'}</td>
                          <td data-label="Actions" className="actions-cell">
                            {canMutateInspection(row) ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open actions for inspection at ${row.memberName || 'site'}`}
                                onClick={() => setActionInspection(row)}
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
          <div className="member-modal env-inspection-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-header">
              <h2>{editingInspection ? 'Update inspection' : 'Record environmental inspection'}</h2>
              <button type="button" className="member-modal-close" onClick={closeModal} disabled={saving} aria-label="Close">
                ×
              </button>
            </div>

            <form onSubmit={onSubmit} className="member-modal-form env-inspection-form">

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
                  {saving ? 'Saving…' : editingInspection ? 'Save changes' : 'Save inspection'}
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

      {actionInspection && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionInspection(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Inspection actions</h3>
            <p>{actionInspection.memberName || 'Mining site'} · {actionInspection.visitDate || '—'}</p>
            <p className="env-inspection-action-location">
              {formatLocationPath([
                actionInspection.province,
                actionInspection.district,
                actionInspection.sector,
                actionInspection.cell,
                actionInspection.village,
              ])}
            </p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-edit"
                onClick={() => {
                  openEditModal(actionInspection);
                  setActionInspection(null);
                }}
              >
                Edit inspection
              </button>
              <button
                type="button"
                className="btn-delete"
                onClick={() => {
                  setDeleteTarget(actionInspection);
                  setActionInspection(null);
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
