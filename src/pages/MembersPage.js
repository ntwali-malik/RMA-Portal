import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  createMember,
  deleteMember,
  listMembers,
  updateMember,
} from '../services/memberService';
import { clearStoredToken } from '../auth/authStorage';
import { ApiError } from '../services/userService';
import { formatMemberRoles, memberRoles } from '../utils/memberRoles';
import {
  formatLicenseExpiryDate,
  formatLicenseExpiryStatus,
  getMemberLicenseEntries,
  getMemberWorstLicenseStatus,
  licenseExpiryStatusClass,
  memberMatchesLicenseFilter,
} from '../utils/memberLicenseExpiry';
import { canMutateMemberFor, canCreateMembersFor, getCurrentRole } from '../auth/authSession';
import LocationCascade from '../components/LocationCascade';
import FeedbackModal from '../components/FeedbackModal';
import { VALIDATION_FEEDBACK_TITLE, REQUEST_FEEDBACK_TITLE } from '../hooks/useFeedbackModal';
import { formatLocationPath, findProvinceForDistrict, loadRwandaLocations } from '../services/locationService';
import './membersPage.css';

const emptyForm = {
  companyName: '',
  tinNumber: '',
  miningLicenseNumber: '',
  miningLicenseExpiry: '',
  traderLicenseNumber: '',
  traderLicenseExpiry: '',
  province: '',
  district: '',
  sector: '',
  cell: '',
  village: '',
  representativeName: '',
  mineManager: '',
  mineManagerPhone: '',
  mineEngineer: '',
  mineEngineerPhone: '',
  environmentalist: '',
  environmentalistPhone: '',
  geologist: '',
  geologistPhone: '',
  operationsManager: '',
  operationsManagerContact: '',
  chiefFinanceOfficer: '',
  chiefFinanceOfficerContact: '',
  phone: '',
  email: '',
  roleMiningCompany: true,
  roleMineralTrader: false,
  status: 'ACTIVE',
};

const LICENSE_FILTERS = [
  { value: '', label: 'All licenses' },
  { value: 'ATTENTION', label: 'Needs attention' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'EXPIRING_SOON', label: 'Expiring soon' },
  { value: 'VALID', label: 'Valid' },
];

const MINING_FIELD_KEYS = [
  'mineManager',
  'mineManagerPhone',
  'mineEngineer',
  'mineEngineerPhone',
  'environmentalist',
  'environmentalistPhone',
  'geologist',
  'geologistPhone',
];

const TRADER_FIELD_KEYS = [
  'operationsManager',
  'operationsManagerContact',
  'chiefFinanceOfficer',
  'chiefFinanceOfficerContact',
];

function blankFields(keys) {
  return Object.fromEntries(keys.map((k) => [k, '']));
}

function normalizeLocationPart(value) {
  return String(value || '').trim().toLowerCase();
}

function findMiningLocationConflict(members, form, excludeId) {
  if (!form.roleMiningCompany) return null;
  if (!form.province?.trim() || !form.district?.trim() || !form.sector?.trim() || !form.cell?.trim() || !form.village?.trim()) {
    return null;
  }
  return members.find((member) => {
    if (excludeId != null && Number(member.id) === Number(excludeId)) return false;
    if (!memberRoles(member).includes('MINING_COMPANY')) return false;
    return normalizeLocationPart(member.province) === normalizeLocationPart(form.province)
      && normalizeLocationPart(member.district) === normalizeLocationPart(form.district)
      && normalizeLocationPart(member.sector) === normalizeLocationPart(form.sector)
      && normalizeLocationPart(member.cell) === normalizeLocationPart(form.cell)
      && normalizeLocationPart(member.village) === normalizeLocationPart(form.village);
  }) || null;
}

function buildMemberPayload(form) {
  const roles = [];
  if (form.roleMiningCompany) roles.push('MINING_COMPANY');
  if (form.roleMineralTrader) roles.push('MINERAL_TRADER');
  const payload = {
    companyName: form.companyName,
    tinNumber: form.tinNumber,
    province: form.province?.trim() || null,
    district: form.district,
    sector: form.sector?.trim() || null,
    cell: form.cell?.trim() || null,
    village: form.village?.trim() || null,
    representativeName: form.representativeName,
    phone: form.phone,
    email: form.email,
    roles,
    status: form.status,
  };
  if (form.roleMiningCompany) {
    payload.miningLicenseNumber = form.miningLicenseNumber?.trim() || null;
    payload.miningLicenseExpiry = form.miningLicenseExpiry?.trim() || null;
    MINING_FIELD_KEYS.forEach((key) => {
      payload[key] = form[key]?.trim() || null;
    });
  } else {
    payload.miningLicenseNumber = null;
    payload.miningLicenseExpiry = null;
    MINING_FIELD_KEYS.forEach((key) => {
      payload[key] = null;
    });
  }
  if (form.roleMineralTrader) {
    payload.traderLicenseNumber = form.traderLicenseNumber?.trim() || null;
    payload.traderLicenseExpiry = form.traderLicenseExpiry?.trim() || null;
    TRADER_FIELD_KEYS.forEach((key) => {
      payload[key] = form[key]?.trim() || null;
    });
  } else {
    payload.traderLicenseNumber = null;
    payload.traderLicenseExpiry = null;
    TRADER_FIELD_KEYS.forEach((key) => {
      payload[key] = null;
    });
  }
  return payload;
}

function toDateInputValue(value) {
  if (!value) return '';
  const raw = String(value).trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  return iso ? iso[1] : '';
}

function LicenseStatusPill({ status }) {
  if (!status) return null;
  return (
    <span className={licenseExpiryStatusClass(status)}>
      {formatLicenseExpiryStatus(status)}
    </span>
  );
}

function PersonnelContactRow({ nameLabel, nameField, contactLabel, contactField, form, onFieldChange }) {
  return (
    <div className="member-personnel-row">
      <label className="member-form-field">
        <span className="member-form-label">{nameLabel}</span>
        <input
          name={nameField}
          value={form[nameField]}
          onChange={onFieldChange}
          maxLength={150}
          placeholder="Full name"
        />
      </label>
      <label className="member-form-field">
        <span className="member-form-label">{contactLabel}</span>
        <input
          name={contactField}
          type="tel"
          value={form[contactField]}
          onChange={onFieldChange}
          maxLength={50}
          placeholder="Phone number"
        />
      </label>
    </div>
  );
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (error.status === 403) {
      return 'You do not have permission to manage members. Sign in with an ADMIN account.';
    }
    return typeof error.body === 'string' && error.body
      ? error.body
      : error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

export default function MembersPage({
  embedded = false,
  userRole = getCurrentRole(),
  canCreateMembers = canCreateMembersFor(userRole),
  canMutateMember = (member) => canMutateMemberFor(userRole, member),
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [licenseFilter, setLicenseFilter] = useState(() => {
    const raw = String(searchParams.get('license') || '').trim().toUpperCase();
    return LICENSE_FILTERS.some((f) => f.value === raw) ? raw : '';
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [actionMember, setActionMember] = useState(null);
  const [viewMember, setViewMember] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);

  function showFeedback(message, title = REQUEST_FEEDBACK_TITLE) {
    if (!message) return;
    setFeedback({ message, title, variant: 'error' });
  }

  function clearFeedback() {
    setFeedback(null);
  }

  async function fetchMembers() {
    setLoading(true);
    clearFeedback();
    try {
      const data = await listMembers();
      setMembers(Array.isArray(data) ? data : []);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      showFeedback(normalizeError(e), 'Could not load members');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const raw = String(searchParams.get('license') || '').trim().toUpperCase();
    if (LICENSE_FILTERS.some((f) => f.value === raw)) {
      setLicenseFilter(raw);
    }
  }, [searchParams]);

  function openCreateModal() {
    setEditingMember(null);
    setForm(emptyForm);
    clearFeedback();
    setIsModalOpen(true);
  }

  async function openEditModal(member) {
    setActionMember(null);
    setEditingMember(member);
    let province = member.province || '';
    if (!province && member.district) {
      try {
        const tree = await loadRwandaLocations();
        province = findProvinceForDistrict(tree, member.district);
      } catch {
        /* location tree unavailable; user can re-select province */
      }
    }
    setForm({
      companyName: member.companyName || '',
      tinNumber: member.tinNumber || '',
      miningLicenseNumber: member.miningLicenseNumber || '',
      miningLicenseExpiry: toDateInputValue(member.miningLicenseExpiry),
      traderLicenseNumber: member.traderLicenseNumber || '',
      traderLicenseExpiry: toDateInputValue(member.traderLicenseExpiry),
      province,
      district: member.district || '',
      sector: member.sector || '',
      cell: member.cell || '',
      village: member.village || '',
      representativeName: member.representativeName || '',
      mineManager: member.mineManager || '',
      mineManagerPhone: member.mineManagerPhone || '',
      mineEngineer: member.mineEngineer || '',
      mineEngineerPhone: member.mineEngineerPhone || '',
      environmentalist: member.environmentalist || '',
      environmentalistPhone: member.environmentalistPhone || '',
      geologist: member.geologist || '',
      geologistPhone: member.geologistPhone || '',
      operationsManager: member.operationsManager || '',
      operationsManagerContact: member.operationsManagerContact || '',
      chiefFinanceOfficer: member.chiefFinanceOfficer || '',
      chiefFinanceOfficerContact: member.chiefFinanceOfficerContact || '',
      phone: member.phone || '',
      email: member.email || '',
      roleMiningCompany: memberRoles(member).includes('MINING_COMPANY'),
      roleMineralTrader: memberRoles(member).includes('MINERAL_TRADER'),
      status: member.status || 'ACTIVE',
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
    setForm((prev) => {
      const next = {
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      };
      if (name === 'roleMiningCompany' && !checked) {
        Object.assign(next, blankFields(MINING_FIELD_KEYS), {
          miningLicenseNumber: '',
          miningLicenseExpiry: '',
        });
      }
      if (name === 'roleMineralTrader' && !checked) {
        Object.assign(next, blankFields(TRADER_FIELD_KEYS), {
          traderLicenseNumber: '',
          traderLicenseExpiry: '',
        });
      }
      return next;
    });
  }

  function onLocationChange(location) {
    setForm((prev) => ({
      ...prev,
      province: location.province || '',
      district: location.district || '',
      sector: location.sector || '',
      cell: location.cell || '',
      village: location.village || '',
    }));
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    clearFeedback();
    const payload = buildMemberPayload(form);
    if (!payload.roles.length) {
      showFeedback('Select at least one role (mining company and/or mineral trader).', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!payload.district?.trim()) {
      showFeedback('District is required. Select the full company location.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (!payload.province?.trim()) {
      showFeedback('Province is required. Select the full company location.', VALIDATION_FEEDBACK_TITLE);
      setSaving(false);
      return;
    }
    if (payload.roles.includes('MINING_COMPANY')) {
      if (!payload.miningLicenseNumber?.trim()) {
        showFeedback('Mining license number is required for mining companies.', VALIDATION_FEEDBACK_TITLE);
        setSaving(false);
        return;
      }
      if (!payload.miningLicenseExpiry) {
        showFeedback('Mining license expiry date is required for mining companies.', VALIDATION_FEEDBACK_TITLE);
        setSaving(false);
        return;
      }
      if (!payload.sector?.trim() || !payload.cell?.trim() || !payload.village?.trim()) {
        showFeedback('Mining companies require the full site location down to village level.', VALIDATION_FEEDBACK_TITLE);
        setSaving(false);
        return;
      }
      const locationConflict = findMiningLocationConflict(members, form, editingMember?.id);
      if (locationConflict) {
        showFeedback(
          `Another mining company (${locationConflict.companyName}) is already registered at this location.`,
          VALIDATION_FEEDBACK_TITLE,
        );
        setSaving(false);
        return;
      }
    }
    if (payload.roles.includes('MINERAL_TRADER')) {
      if (!payload.traderLicenseNumber?.trim()) {
        showFeedback('Trader license number is required for mineral traders.', VALIDATION_FEEDBACK_TITLE);
        setSaving(false);
        return;
      }
      if (!payload.traderLicenseExpiry) {
        showFeedback('Trader license expiry date is required for mineral traders.', VALIDATION_FEEDBACK_TITLE);
        setSaving(false);
        return;
      }
    }
    try {
      if (editingMember?.id != null) {
        await updateMember(editingMember.id, payload);
      } else {
        await createMember(payload);
      }
      setIsModalOpen(false);
      await fetchMembers();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      showFeedback(normalizeError(err), editingMember ? 'Could not update member' : 'Could not create member');
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(member) {
    setActionMember(null);
    try {
      await deleteMember(member.id);
      setDeleteTarget(null);
      await fetchMembers();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        clearStoredToken();
        navigate('/login', { replace: true });
        return;
      }
      showFeedback(normalizeError(e), 'Could not delete member');
    }
  }

  function requestDelete(member) {
    setActionMember(null);
    setDeleteTarget(member);
  }

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (!memberMatchesLicenseFilter(m, licenseFilter)) return false;
      if (!q) return true;
      const licenseStatusLabels = getMemberLicenseEntries(m)
        .map((e) => formatLicenseExpiryStatus(e.status))
        .join(' ');
      return [
        m.companyName,
        m.tinNumber,
        m.miningLicenseNumber,
        m.traderLicenseNumber,
        m.miningLicenseExpiry,
        m.traderLicenseExpiry,
        licenseStatusLabels,
        m.district,
        m.representativeName,
        m.email,
        m.phone,
        m.status,
      ]
        .concat([
          ...memberRoles(m),
          m.mineManager,
          m.mineManagerPhone,
          m.mineEngineer,
          m.mineEngineerPhone,
          m.environmentalist,
          m.environmentalistPhone,
          m.geologist,
          m.geologistPhone,
          m.operationsManager,
          m.operationsManagerContact,
          m.chiefFinanceOfficer,
          m.chiefFinanceOfficerContact,
        ])
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [members, query, licenseFilter]);

  const licenseAttention = useMemo(() => {
    let expired = 0;
    let soon = 0;
    let missing = 0;
    members.forEach((m) => {
      getMemberLicenseEntries(m).forEach((entry) => {
        if (entry.status === 'EXPIRED') expired += 1;
        else if (entry.status === 'EXPIRING_SOON') soon += 1;
        else if (entry.status === 'MISSING') missing += 1;
      });
    });
    return { expired, soon, missing, total: expired + soon + missing };
  }, [members]);

  return (
    <>
      <main className={`members-page members-list-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div />
            <div className="members-header-actions">
              {canCreateMembers ? (
                <button type="button" className="btn-primary" onClick={openCreateModal}>
                  Add Member
                </button>
              ) : null}
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by company, TIN, license, district, email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="members-license-filter">
              <span className="sr-only">License status</span>
              <select value={licenseFilter} onChange={(e) => setLicenseFilter(e.target.value)}>
                {LICENSE_FILTERS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          </section>

          {licenseAttention.total > 0 ? (
            <section className="members-license-alert" aria-live="polite">
              <div className="members-license-alert-text">
                <strong>License follow-up</strong>
                <span>
                  {[
                    licenseAttention.expired ? `${licenseAttention.expired} expired` : null,
                    licenseAttention.soon ? `${licenseAttention.soon} expiring soon` : null,
                    licenseAttention.missing ? `${licenseAttention.missing} missing expiry` : null,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
              {licenseFilter !== 'ATTENTION' ? (
                <button type="button" className="btn-secondary members-license-alert-btn" onClick={() => setLicenseFilter('ATTENTION')}>
                  Show needs attention
                </button>
              ) : null}
            </section>
          ) : null}

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading members...</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th className="members-col-company">Company</th>
                      <th className="members-col-type">Type</th>
                      <th className="members-col-status">Status</th>
                      <th className="members-col-actions" scope="col">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="members-empty">
                          No members found.
                        </td>
                      </tr>
                    ) : (
                      filteredMembers.map((member) => {
                        const worstLicense = getMemberWorstLicenseStatus(member);
                        return (
                        <tr key={member.id}>
                          <td data-label="Company">
                            <div className="member-company-cell">
                              <span className="member-company-name">{member.companyName}</span>
                              {member.district ? (
                                <span className="member-company-meta">{member.district}</span>
                              ) : null}
                              {worstLicense && worstLicense !== 'VALID' ? (
                                <LicenseStatusPill status={worstLicense} />
                              ) : null}
                            </div>
                          </td>
                          <td data-label="Type">
                            <span className="member-type-badge">{formatMemberRoles(member) || '—'}</span>
                          </td>
                          <td data-label="Status">
                            <span className={`status-chip status-${String(member.status || '').toLowerCase()}`}>
                              {member.status}
                            </span>
                          </td>
                          <td data-label="Actions" className="actions-cell">
                            <button
                              type="button"
                              className="action-icon-btn"
                              aria-label={`Open actions for ${member.companyName}`}
                              onClick={() => setActionMember(member)}
                            >
                              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                                <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                              </svg>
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
          <div className="member-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="member-modal-head">
              <div>
                <h2>{editingMember ? 'Update Member' : 'Create Member'}</h2>
                <p>Provide company, role, personnel, and contact details.</p>
              </div>
              <button
                type="button"
                className="member-modal-close"
                onClick={closeModal}
                aria-label="Close member form"
                disabled={saving}
              >
                ×
              </button>
            </div>
            <form onSubmit={onSubmit}>
              <section className="member-form-section">
                <h3>Company details</h3>
                <div className="member-form-grid member-form-grid--two">
                  <label className="member-form-field">
                    <span className="member-form-label">Company Name</span>
                    <input name="companyName" value={form.companyName} onChange={onFieldChange} required maxLength={200} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">TIN Number</span>
                    <input name="tinNumber" value={form.tinNumber} onChange={onFieldChange} required maxLength={64} />
                  </label>
                  <label className="member-form-field member-form-field--full">
                    <span className="member-form-label">Company location</span>
                    <LocationCascade
                      required
                      requireFullLocation={form.roleMiningCompany}
                      value={{
                        province: form.province,
                        district: form.district,
                        sector: form.sector,
                        cell: form.cell,
                        village: form.village,
                      }}
                      onChange={onLocationChange}
                    />
                    {form.roleMiningCompany ? (
                      <p className="member-form-hint">
                        Mining companies must have a unique site address. No two mining companies can share the same province, district, sector, cell, and village.
                      </p>
                    ) : null}
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Representative Name</span>
                    <input name="representativeName" value={form.representativeName} onChange={onFieldChange} required maxLength={150} />
                  </label>
                </div>
              </section>

              <fieldset className="member-roles-fieldset">
                <legend>Roles</legend>
                <p className="member-roles-hint">Select one or both roles for this member.</p>
                <div className="member-roles-grid">
                  <label className={`member-role-card${form.roleMiningCompany ? ' is-selected' : ''}`}>
                    <input
                      type="checkbox"
                      name="roleMiningCompany"
                      checked={form.roleMiningCompany}
                      onChange={onFieldChange}
                    />
                    <span className="member-role-card-content">
                      <span className="member-role-card-title">Mining company</span>
                      <span className="member-role-card-sub">Includes mine manager, engineer, environmentalist, and geologist.</span>
                    </span>
                  </label>
                  <label className={`member-role-card${form.roleMineralTrader ? ' is-selected' : ''}`}>
                    <input
                      type="checkbox"
                      name="roleMineralTrader"
                      checked={form.roleMineralTrader}
                      onChange={onFieldChange}
                    />
                    <span className="member-role-card-content">
                      <span className="member-role-card-title">Mineral trader</span>
                      <span className="member-role-card-sub">Includes operations manager and finance officer details.</span>
                    </span>
                  </label>
                </div>
              </fieldset>

              {form.roleMiningCompany ? (
                <section className="member-form-section">
                  <h3>Mining company license & personnel</h3>
                  <div className="member-form-grid member-form-grid--two">
                    <label className="member-form-field">
                      <span className="member-form-label">Mining license number</span>
                      <input
                        name="miningLicenseNumber"
                        value={form.miningLicenseNumber}
                        onChange={onFieldChange}
                        required
                        maxLength={64}
                        placeholder="Unique mining company license"
                      />
                    </label>
                    <label className="member-form-field">
                      <span className="member-form-label">Mining license expiry</span>
                      <input
                        type="date"
                        name="miningLicenseExpiry"
                        value={form.miningLicenseExpiry}
                        onChange={onFieldChange}
                        required
                      />
                    </label>
                  </div>
                  <div className="member-personnel-grid">
                    <PersonnelContactRow
                      nameLabel="Mine Manager"
                      nameField="mineManager"
                      contactLabel="Phone"
                      contactField="mineManagerPhone"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                    <PersonnelContactRow
                      nameLabel="Mine Engineer"
                      nameField="mineEngineer"
                      contactLabel="Phone"
                      contactField="mineEngineerPhone"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                    <PersonnelContactRow
                      nameLabel="Environmentalist"
                      nameField="environmentalist"
                      contactLabel="Phone"
                      contactField="environmentalistPhone"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                    <PersonnelContactRow
                      nameLabel="Geologist"
                      nameField="geologist"
                      contactLabel="Phone"
                      contactField="geologistPhone"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                  </div>
                </section>
              ) : null}

              {form.roleMineralTrader ? (
                <section className="member-form-section">
                  <h3>Mineral trader license & personnel</h3>
                  <div className="member-form-grid member-form-grid--two">
                    <label className="member-form-field">
                      <span className="member-form-label">Trader license number</span>
                      <input
                        name="traderLicenseNumber"
                        value={form.traderLicenseNumber}
                        onChange={onFieldChange}
                        required
                        maxLength={64}
                        placeholder="Unique mineral trader license"
                      />
                    </label>
                    <label className="member-form-field">
                      <span className="member-form-label">Trader license expiry</span>
                      <input
                        type="date"
                        name="traderLicenseExpiry"
                        value={form.traderLicenseExpiry}
                        onChange={onFieldChange}
                        required
                      />
                    </label>
                  </div>
                  <div className="member-personnel-grid">
                    <PersonnelContactRow
                      nameLabel="Operations Manager"
                      nameField="operationsManager"
                      contactLabel="Phone"
                      contactField="operationsManagerContact"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                    <PersonnelContactRow
                      nameLabel="Chief Finance Officer"
                      nameField="chiefFinanceOfficer"
                      contactLabel="Phone"
                      contactField="chiefFinanceOfficerContact"
                      form={form}
                      onFieldChange={onFieldChange}
                    />
                  </div>
                </section>
              ) : null}

              <section className="member-form-section">
                <h3>Contact and status</h3>
                <div className="member-form-grid member-form-grid--two">
                  <label className="member-form-field">
                    <span className="member-form-label">Phone</span>
                    <input name="phone" value={form.phone} onChange={onFieldChange} required maxLength={50} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Email</span>
                    <input name="email" type="email" value={form.email} onChange={onFieldChange} required maxLength={255} />
                  </label>
                  <label className="member-form-field">
                    <span className="member-form-label">Status</span>
                    <select name="status" value={form.status} onChange={onFieldChange} required>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PENDING">PENDING</option>
                      <option value="INACTIVE">INACTIVE</option>
                    </select>
                  </label>
                </div>
              </section>

              <div className="member-modal-actions">
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingMember ? 'Update Member' : 'Create Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionMember && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionMember(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Choose action</h3>
            <p>{actionMember.companyName}</p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-view"
                onClick={() => { setViewMember(actionMember); setActionMember(null); }}
              >
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true" style={{ marginRight: 6, verticalAlign: 'middle' }}>
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                View Details
              </button>
              {canMutateMember(actionMember) ? (
                <button type="button" className="btn-edit" onClick={() => openEditModal(actionMember)}>
                  Edit
                </button>
              ) : null}
              {canMutateMember(actionMember) ? (
                <button type="button" className="btn-delete" onClick={() => requestDelete(actionMember)}>
                  Delete
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {viewMember && (
        <div className="member-view-overlay" role="presentation" onClick={() => setViewMember(null)}>
          <div className="member-view-dialog" role="dialog" aria-modal="true" aria-label={`Details for ${viewMember.companyName}`} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="member-view-close" aria-label="Close" onClick={() => setViewMember(null)}>
              ×
            </button>

            <div className="member-view-head">
              <div className="member-view-avatar" aria-hidden="true">
                {String(viewMember.companyName || 'M').charAt(0).toUpperCase()}
              </div>
              <div className="member-view-head-info">
                <h2>{viewMember.companyName}</h2>
                <div className="member-view-head-meta">
                  <span className="member-view-tin">{viewMember.tinNumber}</span>
                  <span className="member-view-sep" aria-hidden="true">·</span>
                  <span className={`status-chip status-${String(viewMember.status || '').toLowerCase()}`}>
                    {viewMember.status}
                  </span>
                  <span className="member-view-sep" aria-hidden="true">·</span>
                  <span className="member-view-type-badge">{formatMemberRoles(viewMember)}</span>
                </div>
              </div>
            </div>

            <div className="member-view-body">
              <div className="member-view-section">
                <h3>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" aria-hidden="true"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><polyline points="9 22 9 12 15 12 15 22" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  Company Info
                </h3>
                <dl className="member-view-dl">
                  <dt>Company Name</dt><dd>{viewMember.companyName || '—'}</dd>
                  <dt>TIN Number</dt><dd>{viewMember.tinNumber || '—'}</dd>
                  {memberRoles(viewMember).includes('MINING_COMPANY') ? (
                    <>
                      <dt>Mining license</dt><dd>{viewMember.miningLicenseNumber || '—'}</dd>
                      <dt>Mining license expiry</dt>
                      <dd className="member-license-expiry-dd">
                        <span>{formatLicenseExpiryDate(viewMember.miningLicenseExpiry)}</span>
                        <LicenseStatusPill status={getMemberLicenseEntries(viewMember).find((e) => e.kind === 'mining')?.status} />
                      </dd>
                    </>
                  ) : null}
                  {memberRoles(viewMember).includes('MINERAL_TRADER') ? (
                    <>
                      <dt>Trader license</dt><dd>{viewMember.traderLicenseNumber || '—'}</dd>
                      <dt>Trader license expiry</dt>
                      <dd className="member-license-expiry-dd">
                        <span>{formatLicenseExpiryDate(viewMember.traderLicenseExpiry)}</span>
                        <LicenseStatusPill status={getMemberLicenseEntries(viewMember).find((e) => e.kind === 'trader')?.status} />
                      </dd>
                    </>
                  ) : null}
                  <dt>Location</dt>
                  <dd>
                    {formatLocationPath([
                      viewMember.province,
                      viewMember.district,
                      viewMember.sector,
                      viewMember.cell,
                      viewMember.village,
                    ]) || viewMember.district || '—'}
                  </dd>
                  <dt>Roles</dt><dd>{formatMemberRoles(viewMember) || '—'}</dd>
                </dl>
              </div>

              <div className="member-view-section">
                <h3>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" aria-hidden="true"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="9" cy="7" r="4" stroke="currentColor" strokeWidth="1.8"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  Representative
                </h3>
                <p className="member-view-person-name">{viewMember.representativeName || '—'}</p>
              </div>

              {memberRoles(viewMember).includes('MINING_COMPANY') ? (
                <div className="member-view-section">
                  <h3>Mining company personnel</h3>
                  <div className="member-view-team-grid">
                    {[
                      { role: 'Mine Manager', name: viewMember.mineManager, contact: viewMember.mineManagerPhone },
                      { role: 'Mine Engineer', name: viewMember.mineEngineer, contact: viewMember.mineEngineerPhone },
                      { role: 'Environmentalist', name: viewMember.environmentalist, contact: viewMember.environmentalistPhone },
                      { role: 'Geologist', name: viewMember.geologist, contact: viewMember.geologistPhone },
                    ].map(({ role, name, contact }) => (
                      <div key={role} className="member-view-team-card">
                        <span className="member-view-team-role">{role}</span>
                        <span className="member-view-team-name">{name || '—'}</span>
                        <span className="member-view-person-contact">{contact || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {memberRoles(viewMember).includes('MINERAL_TRADER') ? (
                <div className="member-view-section">
                  <h3>Mineral trader personnel</h3>
                  <div className="member-view-team-grid">
                    {[
                      { role: 'Operations Manager', name: viewMember.operationsManager, contact: viewMember.operationsManagerContact },
                      { role: 'Accountant / CFO', name: viewMember.chiefFinanceOfficer, contact: viewMember.chiefFinanceOfficerContact },
                    ].map(({ role, name, contact }) => (
                      <div key={role} className="member-view-team-card">
                        <span className="member-view-team-role">{role}</span>
                        <span className="member-view-team-name">{name || '—'}</span>
                        <span className="member-view-person-contact">{contact || '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="member-view-section">
                <h3>
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" aria-hidden="true"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6A19.79 19.79 0 012.12 4.18 2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  Contact
                </h3>
                <dl className="member-view-dl">
                  <dt>Phone</dt><dd>{viewMember.phone || '—'}</dd>
                  <dt>Email</dt><dd>{viewMember.email || '—'}</dd>
                </dl>
              </div>
            </div>

            <div className="member-view-footer">
              <button type="button" className="btn-secondary" onClick={() => setViewMember(null)}>
                Close
              </button>
              {canMutateMember(viewMember) ? (
                <button type="button" className="btn-primary" onClick={() => { setViewMember(null); openEditModal(viewMember); }}>
                  Edit Member
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <path d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m-1 0v13a1 1 0 01-1 1H10a1 1 0 01-1-1V6m3 4v6m4-6v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <h3>Delete Member</h3>
            <p>
              Are you sure you want to delete <strong>{deleteTarget.companyName}</strong>? This action cannot be undone.
            </p>
            <div className="delete-modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button type="button" className="btn-delete" onClick={() => onDelete(deleteTarget)}>
                Yes, Delete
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

