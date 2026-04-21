import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createVoucher,
  deleteVoucher,
  getVoucherById,
  listVouchers,
  loadVoucherPageOptions,
  updateVoucher,
} from '../services/voucherService';
import { ApiError } from '../services/userService';
import { getCurrentRole } from '../auth/authSession';
import './membersPage.css';

const SIG_ROLES = ['COMPTOIR_REP', 'VERIFIER', 'MINE_MEMBER'];

const CERT_LABELS = {
  COMPTOIR_REP: 'I certify this voucher as Comptoir representative',
  VERIFIER: 'I certify this voucher as Verifier',
  MINE_MEMBER: 'I certify this voucher as Mine member',
};

const SIG_ROLE_TITLES = {
  COMPTOIR_REP: 'Comptoir representative',
  VERIFIER: 'Verifier',
  MINE_MEMBER: 'Mine member',
};

function emptySigState() {
  return {
    COMPTOIR_REP: { certified: false, signedByName: '' },
    VERIFIER: { certified: false, signedByName: '' },
    MINE_MEMBER: { certified: false, signedByName: '' },
  };
}

function emptyLine() {
  return { mineralId: '', quantityKg: '', unitPrice: '' };
}

const emptyForm = {
  memberId: '',
  recordingDate: '',
  status: 'DRAFT',
  fieldAgentUserId: '',
  items: [emptyLine()],
  sig: emptySigState(),
};

/** Device GPS for voucher (not manually typed). */
function captureDeviceGps() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ lat: null, lng: null, error: 'Geolocation not supported in this browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          error: null,
        });
      },
      (err) => {
        resolve({
          lat: null,
          lng: null,
          error: err?.message || 'Location permission denied or unavailable.',
        });
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  });
}

function normalizeError(error) {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Your session expired. Please sign in again.';
    }
    if (error.status === 403) {
      return 'You do not have permission to manage vouchers. Sign in with an ADMIN account.';
    }
    return typeof error.body === 'string' && error.body
      ? error.body
      : error.message || 'Request failed';
  }
  return 'Unexpected error. Please try again.';
}

function formatMoney(n) {
  if (n == null || n === '') return '—';
  const num = Number(n);
  if (Number.isNaN(num)) return String(n);
  return num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function formatGps(lat, lng) {
  if (lat == null || lng == null) return '—';
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

function formatInstant(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

function apiLineDisplayTotal(item) {
  const q = Number(item?.quantityKg);
  const u = Number(item?.unitPrice);
  if (Number.isFinite(q) && Number.isFinite(u) && q > 0 && u > 0) {
    return formatMoney(Math.round(q * u * 10000) / 10000);
  }
  if (item?.lineTotal != null) return formatMoney(item.lineTotal);
  if (item?.amount != null) return formatMoney(item.amount);
  return '—';
}

/** @param {Record<string, unknown> | null | undefined} sig */
function pickSignatureImage(sig) {
  if (!sig || typeof sig !== 'object') return null;
  const u = sig.signatureUrl || sig.imageUrl || sig.url;
  if (typeof u === 'string' && (u.startsWith('http') || u.startsWith('data:'))) return u;
  const raw = sig.signatureImageBase64 || sig.imageBase64 || sig.signatureBase64;
  if (typeof raw === 'string' && raw.length > 20) {
    return raw.startsWith('data:') ? raw : `data:image/png;base64,${raw}`;
  }
  return null;
}

function findSignatureByRole(signatures, role) {
  if (!Array.isArray(signatures)) return null;
  return signatures.find((s) => s && String(s.role) === role) || null;
}

function parseNum(s) {
  const n = Number(String(s).replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}

function lineTotal(line) {
  const q = parseNum(line.quantityKg);
  const u = parseNum(line.unitPrice);
  if (!Number.isFinite(q) || !Number.isFinite(u) || q <= 0 || u <= 0) return null;
  return Math.round(q * u * 10000) / 10000;
}

function formGrandTotal(items) {
  if (!Array.isArray(items)) return null;
  let sum = 0;
  let any = false;
  for (const line of items) {
    const t = lineTotal(line);
    if (t != null) {
      sum += t;
      any = true;
    }
  }
  return any ? Math.round(sum * 10000) / 10000 : null;
}

function signaturesPayloadFromForm(sig) {
  return SIG_ROLES.map((role) => ({
    role,
    certified: Boolean(sig[role]?.certified),
    signedByName: sig[role]?.signedByName?.trim() || '',
  }));
}

function itemsPayloadFromForm(items) {
  return items.map((line) => ({
    mineralId: Number(line.mineralId),
    quantityKg: parseNum(line.quantityKg),
    unitPrice: parseNum(line.unitPrice),
  }));
}

function hydrateSignaturesFromApi(signatures) {
  const sig = emptySigState();
  if (!Array.isArray(signatures)) return sig;
  for (const s of signatures) {
    if (s?.role && sig[s.role] != null) {
      sig[s.role] = { certified: Boolean(s.certified), signedByName: s.signedByName || '' };
    }
  }
  return sig;
}

function hydrateItemsFromApi(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return [emptyLine()];
  }
  return items.map((i) => ({
    mineralId: String(i.mineralId ?? ''),
    quantityKg: i.quantityKg != null ? String(i.quantityKg) : '',
    unitPrice: i.unitPrice != null ? String(i.unitPrice) : '',
  }));
}

export default function VouchersPage({ embedded = false }) {
  const isAdmin = getCurrentRole() === 'ADMIN';
  const [rows, setRows] = useState([]);
  const [members, setMembers] = useState([]);
  const [fieldAgents, setFieldAgents] = useState([]);
  const [minerals, setMinerals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [actionRow, setActionRow] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [gpsHint, setGpsHint] = useState('');
  const [viewOpen, setViewOpen] = useState(false);
  const [viewLoading, setViewLoading] = useState(false);
  const [viewData, setViewData] = useState(null);
  const [viewError, setViewError] = useState('');

  function closeViewVoucher() {
    setViewOpen(false);
    setViewData(null);
    setViewError('');
    setViewLoading(false);
  }

  async function openViewVoucher(id) {
    setActionRow(null);
    setViewOpen(true);
    setViewLoading(true);
    setViewData(null);
    setViewError('');
    try {
      const v = await getVoucherById(id);
      setViewData(v);
    } catch (e) {
      setViewError(normalizeError(e));
    } finally {
      setViewLoading(false);
    }
  }

  const fetchVouchersPage = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [voucherData, opts] = await Promise.all([listVouchers(), loadVoucherPageOptions()]);
      setRows(Array.isArray(voucherData) ? voucherData : []);
      setMembers(Array.isArray(opts?.members) ? opts.members : []);
      setFieldAgents(Array.isArray(opts?.fieldAgents) ? opts.fieldAgents : []);
      setMinerals(Array.isArray(opts?.minerals) ? opts.minerals : []);
    } catch (e) {
      setError(normalizeError(e));
      setRows([]);
      setMembers([]);
      setFieldAgents([]);
      setMinerals([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVouchersPage();
  }, [fetchVouchersPage]);

  const computedTotal = useMemo(() => formGrandTotal(form.items), [form.items]);

  function openCreateModal() {
    setEditing(null);
    setForm({
      ...emptyForm,
      recordingDate: new Date().toISOString().slice(0, 10),
      items: [emptyLine()],
      sig: emptySigState(),
    });
    setGpsHint('Location is captured automatically from this device when you save (browser will ask permission).');
    setError('');
    setIsModalOpen(true);
  }

  async function openEditModal(id) {
    setActionRow(null);
    setGpsHint('Saving will refresh GPS from this device when possible.');
    setError('');
    setSaving(true);
    try {
      const v = await getVoucherById(id);
      setEditing(v);
      setForm({
        memberId: String(v.memberId ?? ''),
        recordingDate: v.recordingDate ? String(v.recordingDate).slice(0, 10) : '',
        status: v.status || 'DRAFT',
        fieldAgentUserId: String(v.fieldAgentId ?? ''),
        items: hydrateItemsFromApi(v.items),
        sig: hydrateSignaturesFromApi(v.signatures),
      });
      setIsModalOpen(true);
    } catch (e) {
      setError(normalizeError(e));
    } finally {
      setSaving(false);
    }
  }

  function closeModal() {
    if (saving) return;
    setIsModalOpen(false);
  }

  function onFieldChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function setLineField(index, field, value) {
    setForm((prev) => {
      const items = [...prev.items];
      const row = { ...items[index], [field]: value };
      if (field === 'mineralId' && value) {
        const m = minerals.find((x) => String(x.id) === String(value));
        if (m && (row.unitPrice === '' || row.unitPrice == null)) {
          row.unitPrice = m.price != null ? String(m.price) : '';
        }
      }
      items[index] = row;
      return { ...prev, items };
    });
  }

  function addLine() {
    setForm((prev) => ({ ...prev, items: [...prev.items, emptyLine()] }));
  }

  function removeLine(index) {
    setForm((prev) => {
      const next = prev.items.filter((_, i) => i !== index);
      return { ...prev, items: next.length ? next : [emptyLine()] };
    });
  }

  function onSigChange(role, field, value) {
    setForm((prev) => ({
      ...prev,
      sig: {
        ...prev.sig,
        [role]: { ...prev.sig[role], [field]: value },
      },
    }));
  }

  const statusOptions = useMemo(() => {
    if (isAdmin) {
      return ['DRAFT', 'SUBMITTED', 'APPROVED'];
    }
    return ['DRAFT', 'SUBMITTED'];
  }, [isAdmin]);

  function validateFormForSubmit() {
    const memberId = Number(form.memberId);
    if (!editing && !Number.isFinite(memberId)) {
      return 'Select a member.';
    }
    if (!form.recordingDate) {
      return 'Recording date is required.';
    }
    if (!Array.isArray(form.items) || form.items.length === 0) {
      return 'Add at least one line item.';
    }
    for (let i = 0; i < form.items.length; i += 1) {
      const line = form.items[i];
      const mid = Number(line.mineralId);
      const q = parseNum(line.quantityKg);
      const u = parseNum(line.unitPrice);
      if (!Number.isFinite(mid)) {
        return `Line ${i + 1}: select a mineral.`;
      }
      if (!Number.isFinite(q) || q <= 0) {
        return `Line ${i + 1}: quantity (kg) must be a positive number.`;
      }
      if (!Number.isFinite(u) || u <= 0) {
        return `Line ${i + 1}: unit price must be a positive number.`;
      }
    }
    if (form.status === 'SUBMITTED' || form.status === 'APPROVED') {
      for (const role of SIG_ROLES) {
        const block = form.sig[role];
        if (!block?.certified || !String(block.signedByName || '').trim()) {
          return `Status ${form.status} requires all three certifications with name filled (${SIG_ROLE_TITLES[role]}).`;
        }
      }
    }
    return '';
  }

  async function onSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    const msg = validateFormForSubmit();
    if (msg) {
      setError(msg);
      setSaving(false);
      return;
    }

    const gps = await captureDeviceGps();
    if (gps.error && gps.lat == null) {
      setGpsHint(`Note: ${gps.error} Voucher will save without GPS coordinates.`);
    } else {
      setGpsHint(`GPS captured for this save: ${formatGps(gps.lat, gps.lng)}`);
    }

    const itemsPayload = itemsPayloadFromForm(form.items);
    const sigPayload = signaturesPayloadFromForm(form.sig);

    try {
      if (editing?.id != null) {
        const payload = {
          recordingDate: form.recordingDate,
          status: form.status,
          items: itemsPayload,
          signatures: sigPayload,
        };
        if (gps.lat != null && gps.lng != null) {
          payload.gpsLat = gps.lat;
          payload.gpsLng = gps.lng;
        }
        await updateVoucher(editing.id, payload);
      } else {
        const payload = {
          memberId: Number(form.memberId),
          recordingDate: form.recordingDate,
          status: form.status,
          items: itemsPayload,
          signatures: sigPayload,
        };
        if (gps.lat != null && gps.lng != null) {
          payload.gpsLat = gps.lat;
          payload.gpsLng = gps.lng;
        }
        if (isAdmin && form.fieldAgentUserId) {
          const aid = Number(form.fieldAgentUserId);
          if (Number.isFinite(aid)) {
            payload.fieldAgentUserId = aid;
          }
        }
        await createVoucher(payload);
      }
      setIsModalOpen(false);
      await fetchVouchersPage();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(row) {
    setActionRow(null);
    try {
      await deleteVoucher(row.id);
      setDeleteTarget(null);
      await fetchVouchersPage();
    } catch (e) {
      setError(normalizeError(e));
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((v) => {
      const itemBits = (v.items || []).flatMap((i) => [i.mineralName, i.mineralId]);
      return [
        v.voucherNumber,
        v.memberCompanyName,
        v.recordingDate,
        v.totalAmount,
        v.status,
        v.fieldAgentEmail,
        v.gpsLat,
        v.gpsLng,
        ...itemBits,
      ]
        .filter((x) => x != null && x !== '')
        .some((x) => String(x).toLowerCase().includes(q));
    });
  }, [rows, query]);

  return (
    <>
      <main className={`members-page${embedded ? ' members-embedded' : ''}`}>
        <div className="members-shell">
          <header className="members-header">
            <div />
            <div className="members-header-actions">
              <button type="button" className="btn-primary" onClick={openCreateModal}>
                New voucher
              </button>
            </div>
          </header>

          <section className="members-toolbar">
            <input
              type="search"
              placeholder="Search by voucher #, member, minerals, status, agent..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </section>

          {error ? <p className="members-error" role="alert">{error}</p> : null}

          <section className="members-table-card">
            {loading ? (
              <p className="members-loading">Loading vouchers...</p>
            ) : (
              <div className="members-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Voucher #</th>
                      <th>Member</th>
                      <th>Lines</th>
                      <th>Recording date</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>GPS</th>
                      <th>Field agent</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="members-empty">
                          No vouchers found.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((v) => (
                        <tr key={v.id}>
                          <td data-label="Voucher #">{v.voucherNumber}</td>
                          <td data-label="Member">{v.memberCompanyName}</td>
                          <td data-label="Lines">{(v.items || []).length}</td>
                          <td data-label="Date">{v.recordingDate}</td>
                          <td data-label="Total">{formatMoney(v.totalAmount)}</td>
                          <td data-label="Status">
                            <span className={`status-chip status-${String(v.status || '').toLowerCase()}`}>
                              {v.status}
                            </span>
                          </td>
                          <td data-label="GPS">{formatGps(v.gpsLat, v.gpsLng)}</td>
                          <td data-label="Agent">{v.fieldAgentEmail}</td>
                          <td data-label="Actions" className="actions-cell">
                            <button
                              type="button"
                              className="action-icon-btn"
                              aria-label={`Open actions for ${v.voucherNumber}`}
                              onClick={() => setActionRow(v)}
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
          <div
            className="member-modal voucher-modal-wide"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>{editing ? 'Update voucher' : 'Create voucher'}</h2>
            <p className="members-toolbar" style={{ margin: '0 0 12px', fontSize: '0.78rem', color: '#64748b' }}>
              {gpsHint}
            </p>
            <form onSubmit={onSubmit} className="voucher-form-grid">
              {!editing ? (
                <label style={{ gridColumn: '1 / -1' }}>
                  Member
                  <select
                    name="memberId"
                    value={form.memberId}
                    onChange={onFieldChange}
                    required
                    disabled={!!editing}
                  >
                    <option value="">Select member</option>
                    {members.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.companyName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {isAdmin && !editing ? (
                <label style={{ gridColumn: '1 / -1' }}>
                  Field agent (optional)
                  <select name="fieldAgentUserId" value={form.fieldAgentUserId} onChange={onFieldChange}>
                    <option value="">Me (current admin user)</option>
                    {fieldAgents.map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        {u.displayName} ({u.email})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label>
                Recording date
                <input name="recordingDate" type="date" value={form.recordingDate} onChange={onFieldChange} required />
              </label>
              <label>
                Status
                <select name="status" value={form.status} onChange={onFieldChange} required>
                  {statusOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <div className="voucher-lines-block" style={{ gridColumn: '1 / -1' }}>
                <div className="voucher-lines-head">
                  <strong>Line items</strong>
                  <span className="voucher-total-pill">
                    Total (computed): {computedTotal != null ? formatMoney(computedTotal) : '—'}
                  </span>
                  <button type="button" className="btn-outline btn-sm" onClick={addLine}>
                    Add line
                  </button>
                </div>
                <div className="voucher-lines-table">
                  <div className="voucher-line-row voucher-line-header">
                    <span>Mineral</span>
                    <span>Qty (kg)</span>
                    <span>Unit price</span>
                    <span>Line total</span>
                    <span />
                  </div>
                  {form.items.map((line, index) => (
                    <div className="voucher-line-row" key={index}>
                      <select
                        value={line.mineralId}
                        onChange={(e) => setLineField(index, 'mineralId', e.target.value)}
                        aria-label={`Mineral line ${index + 1}`}
                      >
                        <option value="">Select mineral</option>
                        {minerals.map((m) => (
                          <option key={m.id} value={String(m.id)}>
                            {m.name} ({m.unit}) — {formatMoney(m.price)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        placeholder="kg"
                        value={line.quantityKg}
                        onChange={(e) => setLineField(index, 'quantityKg', e.target.value)}
                        aria-label={`Quantity kg line ${index + 1}`}
                      />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        placeholder="Price / unit"
                        value={line.unitPrice}
                        onChange={(e) => setLineField(index, 'unitPrice', e.target.value)}
                        aria-label={`Unit price line ${index + 1}`}
                      />
                      <span className="voucher-line-total">{formatMoney(lineTotal(line))}</span>
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => removeLine(index)}
                        disabled={form.items.length <= 1}
                        aria-label={`Remove line ${index + 1}`}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="voucher-sig-block" style={{ gridColumn: '1 / -1' }}>
                <strong>Certifications (no image)</strong>
                <p style={{ margin: '6px 0 10px', fontSize: '0.78rem', color: '#64748b' }}>
                  For <strong>Submitted</strong> or <strong>Approved</strong>, all three roles must be checked with a
                  printed name. The server records the time when you save.
                </p>
                {SIG_ROLES.map((role) => (
                  <div key={role} className="voucher-sig-row">
                    <label className="voucher-sig-check">
                      <input
                        type="checkbox"
                        checked={Boolean(form.sig[role]?.certified)}
                        onChange={(e) => onSigChange(role, 'certified', e.target.checked)}
                      />
                      <span>{CERT_LABELS[role]}</span>
                    </label>
                    <label className="voucher-sig-name">
                      {SIG_ROLE_TITLES[role]} — printed name
                      <input
                        type="text"
                        value={form.sig[role]?.signedByName || ''}
                        onChange={(e) => onSigChange(role, 'signedByName', e.target.value)}
                        placeholder="Full name"
                        disabled={!form.sig[role]?.certified}
                      />
                    </label>
                  </div>
                ))}
              </div>

              <div className="member-modal-actions" style={{ gridColumn: '1 / -1' }}>
                <button type="button" className="btn-secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? 'Saving…' : editing ? 'Update voucher' : 'Create voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionRow && (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionRow(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Choose action</h3>
            <p>{actionRow.voucherNumber}</p>
            <div className="row-action-buttons">
              <button type="button" className="btn-view" onClick={() => openViewVoucher(actionRow.id)}>
                View details
              </button>
              <button type="button" className="btn-edit" onClick={() => openEditModal(actionRow.id)}>
                Edit
              </button>
              <button type="button" className="btn-delete" onClick={() => { setActionRow(null); setDeleteTarget(actionRow); }}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {viewOpen && (
        <div className="voucher-view-overlay" role="presentation" onClick={() => !viewLoading && closeViewVoucher()}>
          <div
            className="voucher-view-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="voucher-view-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="voucher-view-close" onClick={closeViewVoucher} aria-label="Close">
              ×
            </button>
            {viewLoading ? (
              <div className="voucher-view-loading">
                <div className="voucher-view-spinner" aria-hidden />
                Loading voucher…
              </div>
            ) : null}
            {!viewLoading && viewError ? (
              <div className="voucher-view-body">
                <p className="members-error" role="alert">
                  {viewError}
                </p>
                <div className="member-modal-actions" style={{ marginTop: 12 }}>
                  <button type="button" className="btn-secondary" onClick={closeViewVoucher}>
                    Close
                  </button>
                </div>
              </div>
            ) : null}
            {!viewLoading && viewData && !viewError ? (
              <>
                <header className="voucher-view-head">
                  <h2 id="voucher-view-title">{viewData.voucherNumber || 'Voucher'}</h2>
                  <div className="voucher-view-head-meta">
                    <span
                      className={`status-chip status-${String(viewData.status || '').toLowerCase()}`}
                    >
                      {viewData.status || '—'}
                    </span>
                    {viewData.memberCompanyName ? <span>{viewData.memberCompanyName}</span> : null}
                    {viewData.recordingDate ? <span>Recorded {String(viewData.recordingDate).slice(0, 10)}</span> : null}
                  </div>
                </header>
                <div className="voucher-view-body">
                  <section className="voucher-view-section">
                    <h3>Summary</h3>
                    <dl className="voucher-view-dl">
                      <dt>Voucher #</dt>
                      <dd>{viewData.voucherNumber ?? '—'}</dd>
                      <dt>Member</dt>
                      <dd>{viewData.memberCompanyName ?? '—'}</dd>
                      <dt>Member ID</dt>
                      <dd>{viewData.memberId != null ? String(viewData.memberId) : '—'}</dd>
                      <dt>Recording date</dt>
                      <dd>{viewData.recordingDate ?? '—'}</dd>
                      <dt>Total amount</dt>
                      <dd>{formatMoney(viewData.totalAmount)}</dd>
                      <dt>Field agent</dt>
                      <dd>{viewData.fieldAgentEmail ?? '—'}</dd>
                      <dt>GPS</dt>
                      <dd>{formatGps(viewData.gpsLat, viewData.gpsLng)}</dd>
                      <dt>Created</dt>
                      <dd>{formatInstant(viewData.createdAt)}</dd>
                      <dt>Last updated</dt>
                      <dd>{formatInstant(viewData.updatedAt)}</dd>
                    </dl>
                  </section>

                  <section className="voucher-view-section">
                    <h3>Line items</h3>
                    <div className="voucher-view-table-wrap">
                      <table className="voucher-view-table">
                        <thead>
                          <tr>
                            <th>Mineral</th>
                            <th className="num">Qty (kg)</th>
                            <th className="num">Unit price</th>
                            <th className="num">Line total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(viewData.items || []).length === 0 ? (
                            <tr>
                              <td colSpan={4} style={{ color: '#94a3b8' }}>
                                No line items.
                              </td>
                            </tr>
                          ) : (
                            (viewData.items || []).map((line, idx) => (
                              <tr key={line.id ?? idx}>
                                <td>{line.mineralName || line.mineralId || '—'}</td>
                                <td className="num">{line.quantityKg != null ? String(line.quantityKg) : '—'}</td>
                                <td className="num">{formatMoney(line.unitPrice)}</td>
                                <td className="num">{apiLineDisplayTotal(line)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="voucher-view-section">
                    <h3>Certifications & signatures</h3>
                    <p style={{ margin: '0 0 12px', fontSize: '0.78rem', color: '#64748b' }}>
                      Typed certifications are shown below. If the API stores drawn signatures, they appear under each
                      role.
                    </p>
                    <div className="voucher-view-sig-grid">
                      {SIG_ROLES.map((role) => {
                        const sig = findSignatureByRole(viewData.signatures, role);
                        const img = pickSignatureImage(sig);
                        const certified = Boolean(sig?.certified);
                        const name = sig?.signedByName || sig?.signedBy || '';
                        const at =
                          sig?.signedAt ||
                          sig?.certifiedAt ||
                          sig?.timestamp ||
                          sig?.createdAt;
                        return (
                          <div key={role} className="voucher-view-sig-card">
                            <strong>{SIG_ROLE_TITLES[role]}</strong>
                            <span className={`voucher-view-sig-badge ${certified ? 'on' : 'off'}`}>
                              {certified ? '✓ Certified' : 'Not certified'}
                            </span>
                            <div className="voucher-view-sig-name">
                              <span style={{ color: '#94a3b8', fontWeight: 600 }}>Printed name: </span>
                              {name ? <strong style={{ color: '#0f172a' }}>{name}</strong> : '—'}
                            </div>
                            <div className="voucher-view-sig-time">Recorded: {formatInstant(at)}</div>
                            {img ? (
                              <img className="voucher-view-sig-img" src={img} alt={`Signature — ${SIG_ROLE_TITLES[role]}`} />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <div className="member-modal-actions" style={{ marginTop: 4 }}>
                    <button type="button" className="btn-primary" onClick={closeViewVoucher}>
                      Close
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="delete-modal-overlay" role="presentation" onClick={() => setDeleteTarget(null)}>
          <div className="delete-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <path
                  d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m-1 0v13a1 1 0 01-1 1H10a1 1 0 01-1-1V6m3 4v6m4-6v6"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <h3>Delete voucher</h3>
            <p>
              Delete <strong>{deleteTarget.voucherNumber}</strong>? This cannot be undone.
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
      )}
    </>
  );
}
