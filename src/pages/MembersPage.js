import { useEffect, useMemo, useState } from 'react';
import {
  createMember,
  deleteMember,
  listMembers,
  updateMember,
} from '../services/memberService';
import { ApiError } from '../services/userService';
import './membersPage.css';

const emptyForm = {
  companyName: '',
  tinNumber: '',
  district: '',
  representativeName: '',
  phone: '',
  email: '',
  status: 'ACTIVE',
};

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

export default function MembersPage({ embedded = false }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [actionMember, setActionMember] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);

  async function fetchMembers() {
    setLoading(true);
    setError('');
    try {
      const data = await listMembers();
      setMembers(Array.isArray(data) ? data : []);
    } catch (e) {
      setError(normalizeError(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMembers();
  }, []);

  function openCreateModal() {
    setEditingMember(null);
    setForm(emptyForm);
    setError('');
    setIsModalOpen(true);
  }

  function openEditModal(member) {
    setActionMember(null);
    setEditingMember(member);
    setForm({
      companyName: member.companyName || '',
      tinNumber: member.tinNumber || '',
      district: member.district || '',
      representativeName: member.representativeName || '',
      phone: member.phone || '',
      email: member.email || '',
      status: member.status || 'ACTIVE',
    });
    setError('');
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

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingMember?.id != null) {
        await updateMember(editingMember.id, form);
      } else {
        await createMember(form);
      }
      setIsModalOpen(false);
      await fetchMembers();
    } catch (err) {
      setError(normalizeError(err));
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
      setError(normalizeError(e));
    }
  }

  function requestDelete(member) {
    setActionMember(null);
    setDeleteTarget(member);
  }

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      [m.companyName, m.tinNumber, m.district, m.representativeName, m.email, m.phone, m.status]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [members, query]);

  return (
    <>
      <main className={`members-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div />
            <div className="members-header-actions">
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                Add Member
              </button>
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by company, TIN, district, email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          {error ? <p className="members-error" role="alert">{error}</p> : null}

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading members...</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Company</th>
                      <th>TIN Number</th>
                      <th>District</th>
                      <th>Representative</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="members-empty">
                          No members found.
                        </td>
                      </tr>
                    ) : (
                      filteredMembers.map((member) => (
                        <tr key={member.id}>
                          <td data-label="Company">{member.companyName}</td>
                          <td data-label="TIN Number">{member.tinNumber}</td>
                          <td data-label="District">{member.district}</td>
                          <td data-label="Representative">{member.representativeName}</td>
                          <td data-label="Phone">{member.phone}</td>
                          <td data-label="Email">{member.email}</td>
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
          <div className="member-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>{editingMember ? 'Update Member' : 'Create Member'}</h2>
            <form onSubmit={onSubmit}>
              <label>
                Company Name
                <input name="companyName" value={form.companyName} onChange={onFieldChange} required maxLength={200} />
              </label>
              <label>
                TIN Number
                <input name="tinNumber" value={form.tinNumber} onChange={onFieldChange} required maxLength={64} />
              </label>
              <label>
                District
                <input name="district" value={form.district} onChange={onFieldChange} required maxLength={100} />
              </label>
              <label>
                Representative Name
                <input name="representativeName" value={form.representativeName} onChange={onFieldChange} required maxLength={150} />
              </label>
              <label>
                Phone
                <input name="phone" value={form.phone} onChange={onFieldChange} required maxLength={50} />
              </label>
              <label>
                Email
                <input name="email" type="email" value={form.email} onChange={onFieldChange} required maxLength={255} />
              </label>
              <label>
                Status
                <select name="status" value={form.status} onChange={onFieldChange} required>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </label>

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
              <button type="button" className="btn-edit" onClick={() => openEditModal(actionMember)}>
                Edit
              </button>
              <button type="button" className="btn-delete" onClick={() => requestDelete(actionMember)}>
                Delete
              </button>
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
    </>
  );
}

