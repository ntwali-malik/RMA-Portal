import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  canViewReportInvoicesFor,
  FULL_REPORT_TABS,
  getCurrentRole,
  hasFullPortalAccessFor,
  isGeologistStaffUser,
  isEnvironmentalistStaffUser,
  isEnvironmentalCoordinatorStaffUser,
  isMineEngineerStaffUser,
  isRecoveryOfficerStaffUser,
  normalizeRole,
} from '../auth/authSession';
import { getMonthlyInvoiceSummary, getReceivablesSummary } from '../services/invoiceService';
import { formatGps } from '../utils/deviceGps';
import { formatLocationPath } from '../services/locationService';
import { recoveryStatusLabel, recoveryTypeLabel } from '../utils/recoveryCaseFormat';
import { formatMiningIncidentLocation, formatPersonNamesList, incidentTypeLabel, investigationStatusLabel, severityLabel } from '../utils/miningIncidentFormat';
import { formatPortalUserName } from '../utils/userDisplayName';
import { formatExpenseAmount, formatRwf } from '../utils/currencyFormat';
import { formatMemberRoles, memberHasRole } from '../utils/memberRoles';
import {
  formatLicenseExpiryDate,
  formatLicenseExpiryStatus,
  getMemberWorstLicenseStatus,
  getMemberLicenseEntries,
  memberMatchesLicenseFilter,
} from '../utils/memberLicenseExpiry';
import { ES_LABEL, formatExpenseStatusLabel } from '../utils/roleLabels';
import { requiresChairmanApproval } from '../utils/expenseApproval';
import { exportReportToExcel, exportReportToPdf, formatRoleLabel } from '../utils/reportExport';
import {
  defaultDateRange,
  filterSupplyTransactions,
  formatPeriodLabel,
  summarizeUmusanzuReport,
} from '../utils/supplyChainReport';
import { exportUmusanzuPdf } from '../utils/umusanzuPdf';
import PdfViewerModal from '../components/PdfViewerModal';
import { downloadFieldVisitPdf, fetchFieldVisitPdfBlob } from '../services/fieldVisitService';
import { ApiError } from '../services/userService';
import './membersPage.css';
import './reportsPage.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EXPENSE_STATUSES = ['PENDING_FINANCE', 'PENDING_EXSEC', 'PENDING_CHAIRMAN', 'APPROVED', 'REJECTED'];
const CATEGORIES = ['TRANSPORT', 'OFFICE_SUPPLIES', 'INTERNET', 'UTILITIES', 'MAINTENANCE', 'SALARY', 'OTHER'];
const MEMBER_STATUSES = ['ACTIVE', 'PENDING', 'INACTIVE'];
const MEMBER_ROLE_FILTERS = [
  { value: '', label: 'All roles' },
  { value: 'MINING_COMPANY', label: 'Mining company' },
  { value: 'MINERAL_TRADER', label: 'Mineral trader' },
];

function normalizeStatus(status) {
  return formatExpenseStatusLabel(status);
}

function normalizeMemberStatus(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'ACTIVE') return 'Active';
  if (s === 'PENDING') return 'Pending';
  if (s === 'INACTIVE') return 'Inactive';
  return status || '—';
}

function memberStatusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return 'reports-status reports-status--active';
  if (s === 'pending') return 'reports-status reports-status--pending';
  if (s === 'inactive') return 'reports-status reports-status--inactive';
  return 'reports-status';
}

function expenseStatusClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'APPROVED') return 'reports-status reports-status--active';
  if (s === 'REJECTED') return 'reports-status reports-status--rejected';
  if (s === 'PENDING_FINANCE' || s === 'PENDING_EXSEC' || s === 'PENDING_CHAIRMAN') return 'reports-status reports-status--pending';
  return 'reports-status';
}

function normalizeInvoiceMonth(value) {
  if (!value) return '';
  const match = String(value).trim().match(/^(\d{4}-\d{2})/);
  return match ? match[1] : '';
}

function invoiceStatusLabel(status) {
  const s = String(status || '').toUpperCase();
  if (!s) return 'Not issued';
  if (s === 'PARTIALLY_PAID') return 'Partially paid';
  return normalizeStatus(status);
}

function invoiceStatusClass(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'PAID') return 'reports-status reports-status--active';
  if (s === 'OVERDUE' || s === 'REJECTED') return 'reports-status reports-status--rejected';
  if (s === 'PARTIALLY_PAID' || s === 'ISSUED') return 'reports-status reports-status--pending';
  if (s === 'CANCELLED') return 'reports-status reports-status--inactive';
  return 'reports-status reports-status--inactive';
}

function monthLabel(yyyyMm) {
  if (!yyyyMm) return '';
  const [year, m] = String(yyyyMm).split('-');
  const idx = Number(m) - 1;
  if (idx < 0 || idx > 11) return yyyyMm;
  return `${MONTHS[idx]} ${year}`;
}

function defaultMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function allowedTabsByRole(role, user) {
  const normalizedRole = normalizeRole(role);
  if (hasFullPortalAccessFor(normalizedRole)) return FULL_REPORT_TABS;
  if (normalizedRole === 'FINANCE') return ['expenses', 'invoices', 'recovery-cases'];
  if (normalizedRole === 'EXSEC') return FULL_REPORT_TABS;
  if (normalizedRole === 'CHAIRMAN') return FULL_REPORT_TABS;
  if (normalizedRole === 'STAFF') {
    if (isGeologistStaffUser(user)) return ['my-field-visits', 'area-mining-incidents', 'my-expenses'];
    if (isEnvironmentalistStaffUser(user)) return ['my-environmental-inspections', 'my-expenses'];
    if (isEnvironmentalCoordinatorStaffUser(user)) return ['environmental-inspections', 'my-expenses'];
    if (isMineEngineerStaffUser(user)) return ['my-mining-incidents', 'my-expenses'];
    if (isRecoveryOfficerStaffUser(user)) return ['supply', 'my-recovery-cases', 'my-expenses'];
    return ['my-expenses'];
  }
  if (normalizedRole === 'MTRADER') return ['invoices'];
  if (normalizedRole === 'OPMGR') {
    return ['supply', 'members', 'field-visits', 'environmental-inspections', 'mining-incidents', 'recovery-cases'];
  }
  return ['my-expenses'];
}

function tabLabel(tab) {
  if (tab === 'supply') return 'UMUSANZU';
  if (tab === 'members') return 'Members';
  if (tab === 'expenses') return 'Expenses';
  if (tab === 'invoices') return 'Invoices';
  if (tab === 'field-visits') return 'Field visits';
  if (tab === 'my-field-visits') return 'My field visits';
  if (tab === 'environmental-inspections') return 'Environmental inspections';
  if (tab === 'my-environmental-inspections') return 'My environmental inspections';
  if (tab === 'mining-incidents') return 'Mining incidents';
  if (tab === 'area-mining-incidents') return 'Area mining incidents';
  if (tab === 'my-mining-incidents') return 'My mining incidents';
  if (tab === 'recovery-cases') return 'Recovery cases';
  if (tab === 'my-recovery-cases') return 'My recovery cases';
  return 'My expenses';
}

function isExpenseTab(tab) {
  return tab === 'expenses' || tab === 'my-expenses';
}

function isFieldVisitTab(tab) {
  return tab === 'field-visits' || tab === 'my-field-visits';
}

function isEnvInspectionTab(tab) {
  return tab === 'environmental-inspections' || tab === 'my-environmental-inspections';
}

function isMiningIncidentTab(tab) {
  return tab === 'mining-incidents' || tab === 'area-mining-incidents' || tab === 'my-mining-incidents';
}

function isRecoveryCaseTab(tab) {
  return tab === 'recovery-cases' || tab === 'my-recovery-cases';
}

function usesMonthFilter(tab) {
  return tab !== 'members' && tab !== 'supply';
}

function formatQty(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('en-RW', { maximumFractionDigits: 4 });
}

export default function ReportsPage({ embedded = false, overview = {}, overviewLoading = false, currentUserId = null, currentUser = null }) {
  const location = useLocation();
  const role = normalizeRole(currentUser?.role) || normalizeRole(getCurrentRole()) || 'GUEST';
  const preparerName = formatPortalUserName(currentUser) || currentUser?.email || 'Unknown user';
  const preparerEmail = currentUser?.email || '—';
  const generatedBy = useMemo(
    () => ({
      name: preparerName,
      email: preparerEmail,
      role,
    }),
    [preparerName, preparerEmail, role]
  );
  const tabs = useMemo(() => allowedTabsByRole(role, currentUser), [role, currentUser]);
  const initialRange = defaultDateRange();
  const [activeTab, setActiveTab] = useState(tabs[0] || 'my-expenses');
  const [month, setMonth] = useState(defaultMonth());
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [supplySellerId, setSupplySellerId] = useState('');
  const [supplyBuyerId, setSupplyBuyerId] = useState('');
  const [supplyMineralId, setSupplyMineralId] = useState('');
  const [memberLicenseFilter, setMemberLicenseFilter] = useState('');

  useEffect(() => {
    const st = location.state;
    if (!st || typeof st !== 'object') return;
    if (st.activeTab && tabs.includes(st.activeTab)) {
      setActiveTab(st.activeTab);
    }
    if (st.supplySellerId != null && st.supplySellerId !== '') {
      setSupplySellerId(String(st.supplySellerId));
    }
    if (st.dateFrom) {
      setDateFrom(String(st.dateFrom));
    }
    if (st.dateTo) {
      setDateTo(String(st.dateTo));
    }
    if (st.memberLicenseFilter != null) {
      setMemberLicenseFilter(String(st.memberLicenseFilter));
    }
  }, [location.state, tabs]);

  useEffect(() => {
    if (!tabs.includes(activeTab)) {
      setActiveTab(tabs[0] || 'my-expenses');
    }
  }, [tabs, activeTab]);

  const [exportingUmusanzu, setExportingUmusanzu] = useState(false);
  const [exportError, setExportError] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [memberStatus, setMemberStatus] = useState('');
  const [memberDistrict, setMemberDistrict] = useState('');
  const [memberRole, setMemberRole] = useState('');
  const [fieldVisitMemberId, setFieldVisitMemberId] = useState('');
  const [fieldVisitGeologistId, setFieldVisitGeologistId] = useState('');
  const [envInspectionMemberId, setEnvInspectionMemberId] = useState('');
  const [envInspectionStaffId, setEnvInspectionStaffId] = useState('');
  const [miningIncidentMemberId, setMiningIncidentMemberId] = useState('');
  const [miningIncidentEngineerId, setMiningIncidentEngineerId] = useState('');
  const [recoveryCaseMemberId, setRecoveryCaseMemberId] = useState('');
  const [recoveryCaseOfficerId, setRecoveryCaseOfficerId] = useState('');
  const [query, setQuery] = useState('');
  const [monthlyInvoiceSummary, setMonthlyInvoiceSummary] = useState([]);
  const [invoiceReceivables, setInvoiceReceivables] = useState(null);
  const [invoiceDataLoading, setInvoiceDataLoading] = useState(false);
  const [pdfViewer, setPdfViewer] = useState(null);
  const [actionFieldVisitRow, setActionFieldVisitRow] = useState(null);

  function closePdfViewer() {
    setPdfViewer((prev) => {
      if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
      return null;
    });
  }

  async function openFieldVisitPdfViewer(row) {
    if (!row.visitId || !row.hasPdf) return;
    const fileName = row.reportFileName || 'geology-report.pdf';
    setPdfViewer({
      title: row.site || 'Field visit report',
      fileName,
      blobUrl: null,
      loading: true,
      error: '',
      download: () => downloadFieldVisitPdf(row.visitId, fileName),
    });
    try {
      const blob = await fetchFieldVisitPdfBlob(row.visitId);
      const blobUrl = URL.createObjectURL(blob);
      setPdfViewer((prev) => (prev ? { ...prev, blobUrl, loading: false } : null));
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not load PDF';
      setPdfViewer((prev) => (prev ? { ...prev, loading: false, error: message } : null));
    }
  }

  const canViewReportInvoices = canViewReportInvoicesFor(role);

  const expenses = useMemo(() => (Array.isArray(overview.expenses) ? overview.expenses : []), [overview.expenses]);
  const transactions = useMemo(() => (Array.isArray(overview.transactions) ? overview.transactions : []), [overview.transactions]);
  const invoices = useMemo(() => (Array.isArray(overview.invoices) ? overview.invoices : []), [overview.invoices]);
  const members = useMemo(() => (Array.isArray(overview.members) ? overview.members : []), [overview.members]);
  const minerals = useMemo(() => (Array.isArray(overview.minerals) ? overview.minerals : []), [overview.minerals]);
  const fieldVisits = useMemo(() => (Array.isArray(overview.fieldVisits) ? overview.fieldVisits : []), [overview.fieldVisits]);
  const environmentalInspections = useMemo(
    () => (Array.isArray(overview.environmentalInspections) ? overview.environmentalInspections : []),
    [overview.environmentalInspections]
  );
  const miningIncidents = useMemo(
    () => (Array.isArray(overview.miningIncidents) ? overview.miningIncidents : []),
    [overview.miningIncidents]
  );
  const recoveryCases = useMemo(
    () => (Array.isArray(overview.recoveryCases) ? overview.recoveryCases : []),
    [overview.recoveryCases]
  );

  const miningCompanies = useMemo(
    () => members
      .filter((m) => memberHasRole(m, 'MINING_COMPANY'))
      .sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''))),
    [members]
  );

  const mineralTraders = useMemo(
    () => members
      .filter((m) => memberHasRole(m, 'MINERAL_TRADER'))
      .sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''))),
    [members]
  );

  const districtOptions = useMemo(() => {
    const set = new Set();
    members.forEach((m) => {
      const d = String(m.district || '').trim();
      if (d) set.add(d);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [members]);

  const scopedExpenses = useMemo(() => {
    if (role !== 'STAFF') return expenses;
    if (!Number.isFinite(currentUserId)) return [];
    return expenses.filter((e) => Number(e.staffId) === Number(currentUserId));
  }, [expenses, role, currentUserId]);

  const supplyTransactions = useMemo(
    () => filterSupplyTransactions(transactions, {
      dateFrom,
      dateTo,
      sellerId: supplySellerId,
      buyerId: supplyBuyerId,
      mineralId: supplyMineralId,
      query,
    }),
    [transactions, dateFrom, dateTo, supplySellerId, supplyBuyerId, supplyMineralId, query]
  );

  const umusanzuReport = useMemo(() => summarizeUmusanzuReport(supplyTransactions), [supplyTransactions]);
  const selectedMiningCompany = useMemo(
    () => miningCompanies.find((m) => String(m.id) === String(supplySellerId)) || null,
    [miningCompanies, supplySellerId]
  );

  const memberRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members
      .filter((m) => {
        const statusOk = !memberStatus || String(m.status || '').toUpperCase() === memberStatus;
        const districtOk = !memberDistrict || String(m.district || '').trim() === memberDistrict;
        const roleOk = !memberRole || memberHasRole(m, memberRole);
        const licenseOk = memberMatchesLicenseFilter(m, memberLicenseFilter);
        const queryOk = !q || [
          m.companyName,
          m.tinNumber,
          m.district,
          m.representativeName,
          m.email,
          m.phone,
          m.mineManager,
          m.mineEngineer,
          m.miningLicenseNumber,
          m.traderLicenseNumber,
          formatMemberRoles(m),
          formatLicenseExpiryStatus(getMemberWorstLicenseStatus(m)),
        ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
        return statusOk && districtOk && roleOk && licenseOk && queryOk;
      })
      .sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || '')));
  }, [members, memberStatus, memberDistrict, memberRole, memberLicenseFilter, query]);

  const expenseRows = useMemo(() => {
    const rows = scopedExpenses.filter((e) => {
      const date = String(e.expenseDate || e.createdAt || '');
      const monthOk = !month || date.startsWith(month);
      const statusOk = !status || String(e.status || '').toUpperCase() === status;
      const categoryOk = !category || String(e.category || '').toUpperCase() === category;
      const q = query.trim().toLowerCase();
      const queryOk = !q || [
        e.staffName,
        e.category,
        e.status,
        e.rejectionReason,
        e.financeApproverName,
        e.exsecApproverName,
      ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
      return monthOk && statusOk && categoryOk && queryOk;
    });
    return rows.sort((a, b) => String(b.expenseDate || b.createdAt || '').localeCompare(String(a.expenseDate || a.createdAt || '')));
  }, [scopedExpenses, month, status, category, query]);

  const expenseStats = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    let approvedAmount = 0;
    expenseRows.forEach((r) => {
      const s = String(r.status || '').toUpperCase();
      if (s === 'APPROVED') {
        approved += 1;
        approvedAmount += Number(r.amount) || 0;
      } else if (s === 'REJECTED') {
        rejected += 1;
      } else if (s === 'PENDING_FINANCE' || s === 'PENDING_EXSEC' || s === 'PENDING_CHAIRMAN') {
        pending += 1;
      }
    });
    return {
      total: expenseRows.length,
      totalAmount: expenseRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
      approved,
      approvedAmount,
      pending,
      rejected,
    };
  }, [expenseRows]);

  const fieldVisitSource = useMemo(() => {
    if (activeTab === 'my-field-visits') {
      if (!Number.isFinite(currentUserId)) return [];
      return fieldVisits.filter((v) => Number(v.geologistId) === Number(currentUserId));
    }
    return fieldVisits;
  }, [fieldVisits, activeTab, currentUserId]);

  const fieldVisitMemberOptions = useMemo(() => {
    const map = new Map();
    fieldVisitSource.forEach((v) => {
      if (v.memberId != null && v.memberName) {
        map.set(String(v.memberId), v.memberName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [fieldVisitSource]);

  const fieldVisitGeologistOptions = useMemo(() => {
    const map = new Map();
    fieldVisits.forEach((v) => {
      if (v.geologistId != null && v.geologistName) {
        map.set(String(v.geologistId), v.geologistName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [fieldVisits]);

  const fieldVisitRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fieldVisitSource
      .filter((v) => {
        const date = String(v.visitDate || v.createdAt || '');
        const monthOk = !month || date.startsWith(month);
        const memberOk = !fieldVisitMemberId || String(v.memberId) === String(fieldVisitMemberId);
        const geologistOk = !fieldVisitGeologistId || String(v.geologistId) === String(fieldVisitGeologistId);
        const queryOk = !q || [
          v.memberName,
          v.geologistName,
          v.notes,
          v.pdfFileName,
          formatGps(v.gpsLat, v.gpsLng),
        ].filter(Boolean).some((val) => String(val).toLowerCase().includes(q));
        return monthOk && memberOk && geologistOk && queryOk;
      })
      .sort((a, b) => String(b.visitDate || b.createdAt || '').localeCompare(String(a.visitDate || a.createdAt || '')));
  }, [fieldVisitSource, month, fieldVisitMemberId, fieldVisitGeologistId, query]);

  const fieldVisitStats = useMemo(() => {
    const sites = new Set(fieldVisitRows.map((v) => String(v.memberId)).filter(Boolean));
    const geologists = new Set(fieldVisitRows.map((v) => String(v.geologistId)).filter(Boolean));
    return {
      total: fieldVisitRows.length,
      withGps: fieldVisitRows.filter((v) => v.gpsLat != null && v.gpsLng != null).length,
      withPdf: fieldVisitRows.filter((v) => v.hasPdf).length,
      sites: sites.size,
      geologists: geologists.size,
    };
  }, [fieldVisitRows]);

  const envInspectionSource = useMemo(() => {
    if (activeTab === 'my-environmental-inspections') {
      if (!Number.isFinite(currentUserId)) return [];
      return environmentalInspections.filter((row) => Number(row.staffId) === Number(currentUserId));
    }
    return environmentalInspections;
  }, [environmentalInspections, activeTab, currentUserId]);

  const envInspectionMemberOptions = useMemo(() => {
    const map = new Map();
    envInspectionSource.forEach((row) => {
      if (row.memberId != null && row.memberName) {
        map.set(String(row.memberId), row.memberName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [envInspectionSource]);

  const envInspectionStaffOptions = useMemo(() => {
    const map = new Map();
    environmentalInspections.forEach((row) => {
      if (row.staffId != null && row.staffName) {
        map.set(String(row.staffId), row.staffName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [environmentalInspections]);

  const envInspectionRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return envInspectionSource
      .filter((row) => {
        const date = String(row.visitDate || row.createdAt || '');
        const monthOk = !month || date.startsWith(month);
        const memberOk = !envInspectionMemberId || String(row.memberId) === String(envInspectionMemberId);
        const staffOk = !envInspectionStaffId || String(row.staffId) === String(envInspectionStaffId);
        const queryOk = !q || [
          row.memberName,
          row.staffName,
          row.notes,
          row.province,
          row.district,
          row.sector,
          row.cell,
          row.village,
          formatLocationPath([row.sector, row.cell, row.village]),
        ].filter(Boolean).some((val) => String(val).toLowerCase().includes(q));
        return monthOk && memberOk && staffOk && queryOk;
      })
      .sort((a, b) => String(b.visitDate || b.createdAt || '').localeCompare(String(a.visitDate || a.createdAt || '')));
  }, [envInspectionSource, month, envInspectionMemberId, envInspectionStaffId, query]);

  const envInspectionStats = useMemo(() => {
    const sites = new Set(envInspectionRows.map((row) => String(row.memberId)).filter(Boolean));
    const staff = new Set(envInspectionRows.map((row) => String(row.staffId)).filter(Boolean));
    const villages = new Set(
      envInspectionRows
        .map((row) => formatLocationPath([row.sector, row.cell, row.village]))
        .filter(Boolean)
    );
    return {
      total: envInspectionRows.length,
      sites: sites.size,
      staff: staff.size,
      villages: villages.size,
    };
  }, [envInspectionRows]);

  const miningIncidentSource = useMemo(() => {
    if (activeTab === 'my-mining-incidents') {
      if (!Number.isFinite(currentUserId)) return [];
      return miningIncidents.filter((row) => Number(row.staffId) === Number(currentUserId));
    }
    if (activeTab === 'area-mining-incidents') {
      return miningIncidents;
    }
    return miningIncidents;
  }, [miningIncidents, activeTab, currentUserId]);

  const miningIncidentMemberOptions = useMemo(() => {
    const map = new Map();
    miningIncidentSource.forEach((row) => {
      if (row.memberId != null && row.memberName) {
        map.set(String(row.memberId), row.memberName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [miningIncidentSource]);

  const miningIncidentEngineerOptions = useMemo(() => {
    const map = new Map();
    miningIncidents.forEach((row) => {
      if (row.staffId != null && row.staffName) {
        map.set(String(row.staffId), row.staffName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [miningIncidents]);

  const miningIncidentRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return miningIncidentSource
      .filter((row) => {
        const date = String(row.incidentDate || row.createdAt || '');
        const monthOk = !month || date.startsWith(month);
        const memberOk = !miningIncidentMemberId || String(row.memberId) === String(miningIncidentMemberId);
        const engineerOk = !miningIncidentEngineerId || String(row.staffId) === String(miningIncidentEngineerId);
        const queryOk = !q || [
          row.memberName,
          row.staffName,
          row.incidentType,
          row.severity,
          row.workArea,
          row.notes,
          incidentTypeLabel(row.incidentType),
          severityLabel(row.severity),
          investigationStatusLabel(row.investigationStatus),
          formatLocationPath([row.sector, row.cell, row.village]),
        ].filter(Boolean).some((val) => String(val).toLowerCase().includes(q));
        return monthOk && memberOk && engineerOk && queryOk;
      })
      .sort((a, b) => String(b.incidentDate || b.createdAt || '').localeCompare(String(a.incidentDate || a.createdAt || '')));
  }, [miningIncidentSource, month, miningIncidentMemberId, miningIncidentEngineerId, query]);

  const miningIncidentStats = useMemo(() => {
    const sites = new Set(miningIncidentRows.map((row) => String(row.memberId)).filter(Boolean));
    const engineers = new Set(miningIncidentRows.map((row) => String(row.staffId)).filter(Boolean));
    const injured = miningIncidentRows.reduce((sum, row) => sum + Number(row.personsInjured || 0), 0);
    const fatalities = miningIncidentRows.reduce((sum, row) => sum + Number(row.fatalities || 0), 0);
    return {
      total: miningIncidentRows.length,
      sites: sites.size,
      engineers: engineers.size,
      injured,
      fatalities,
    };
  }, [miningIncidentRows]);

  const recoveryCaseSource = useMemo(() => {
    if (activeTab === 'my-recovery-cases') {
      if (!Number.isFinite(currentUserId)) return [];
      return recoveryCases.filter((row) => Number(row.staffId) === Number(currentUserId));
    }
    return recoveryCases;
  }, [recoveryCases, activeTab, currentUserId]);

  const recoveryCaseMemberOptions = useMemo(() => {
    const map = new Map();
    recoveryCaseSource.forEach((row) => {
      if (row.memberId != null && row.memberName) map.set(String(row.memberId), row.memberName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [recoveryCaseSource]);

  const recoveryCaseOfficerOptions = useMemo(() => {
    const map = new Map();
    recoveryCases.forEach((row) => {
      if (row.staffId != null && row.staffName) map.set(String(row.staffId), row.staffName);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [recoveryCases]);

  const recoveryCaseRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recoveryCaseSource
      .filter((row) => {
        const date = String(row.recoveryDate || row.createdAt || '');
        const monthOk = !month || date.startsWith(month);
        const memberOk = !recoveryCaseMemberId || String(row.memberId) === String(recoveryCaseMemberId);
        const officerOk = !recoveryCaseOfficerId || String(row.staffId) === String(recoveryCaseOfficerId);
        const queryOk = !q || [
          row.referenceNumber,
          row.memberName,
          row.staffName,
          row.recoveryType,
          row.status,
          row.summary,
          recoveryTypeLabel(row.recoveryType),
          recoveryStatusLabel(row.status),
        ].filter(Boolean).some((val) => String(val).toLowerCase().includes(q));
        return monthOk && memberOk && officerOk && queryOk;
      })
      .sort((a, b) => String(b.recoveryDate || b.createdAt || '').localeCompare(String(a.recoveryDate || a.createdAt || '')));
  }, [recoveryCaseSource, month, recoveryCaseMemberId, recoveryCaseOfficerId, query]);

  const recoveryCaseStats = useMemo(() => {
    const companies = new Set(recoveryCaseRows.map((row) => String(row.memberId)).filter(Boolean));
    const officers = new Set(recoveryCaseRows.map((row) => String(row.staffId)).filter(Boolean));
    const expected = recoveryCaseRows.reduce((sum, row) => sum + Number(row.expectedAmount || 0), 0);
    const outstanding = recoveryCaseRows.reduce((sum, row) => sum + Number(row.outstandingBalance || 0), 0);
    return { total: recoveryCaseRows.length, companies: companies.size, officers: officers.size, expected, outstanding };
  }, [recoveryCaseRows]);

  useEffect(() => {
    if (activeTab !== 'invoices' || !canViewReportInvoices || !month) {
      return undefined;
    }
    let cancelled = false;
    setInvoiceDataLoading(true);
    (async () => {
      try {
        const [summary, receivables] = await Promise.all([
          getMonthlyInvoiceSummary(month),
          getReceivablesSummary(month),
        ]);
        if (cancelled) return;
        setMonthlyInvoiceSummary(Array.isArray(summary) ? summary : []);
        setInvoiceReceivables(receivables);
      } catch {
        if (!cancelled) {
          setMonthlyInvoiceSummary([]);
          setInvoiceReceivables(null);
        }
      } finally {
        if (!cancelled) setInvoiceDataLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, canViewReportInvoices, month]);

  const invoiceRows = useMemo(() => {
    const q = query.trim().toLowerCase();

    if (canViewReportInvoices) {
      return monthlyInvoiceSummary
        .filter((row) => row.hasTransactions)
        .filter((row) => {
          if (!q) return true;
          const trader = row.trader || {};
          return [
            trader.companyName,
            trader.tinNumber,
            trader.representativeName,
            row.invoiceReference,
            ...(row.mineralTypes || []),
          ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
        })
        .sort((a, b) => String(a.trader?.companyName || '').localeCompare(String(b.trader?.companyName || '')));
    }

    return invoices
      .filter((inv) => {
        const invMonth = normalizeInvoiceMonth(inv.month || inv.billingMonth);
        const monthOk = !month || invMonth === month;
        const queryOk = !q || [
          inv.traderName,
          inv.invoiceReference,
        ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
        return monthOk && queryOk;
      })
      .sort((a, b) => String(b.month || b.billingMonth || '').localeCompare(String(a.month || a.billingMonth || '')));
  }, [canViewReportInvoices, monthlyInvoiceSummary, invoices, month, query]);

  const invoiceStats = useMemo(() => {
    if (canViewReportInvoices) {
      const billableTotal = invoiceRows.reduce((sum, row) => sum + (Number(row.totalAmount) || 0), 0);
      const issuedRows = invoiceRows.filter((row) => row.status);
      return {
        traders: invoiceRows.length,
        billableTotal,
        issuedCount: invoiceReceivables?.issuedCount ?? issuedRows.length,
        outstanding: invoiceReceivables?.totalOutstanding ?? 0,
        collected: invoiceReceivables?.totalCollected ?? 0,
        overdueCount: invoiceReceivables?.overdueCount ?? 0,
      };
    }
    const totalDue = invoiceRows.reduce((sum, inv) => sum + (Number(inv.amountDue || inv.grandTotalRwf) || 0), 0);
    const totalPaid = invoiceRows.reduce((sum, inv) => sum + (Number(inv.amountPaid) || 0), 0);
    const unpaid = invoiceRows.filter((inv) => String(inv.status || '').toUpperCase() !== 'PAID').length;
    return {
      traders: invoiceRows.length,
      billableTotal: totalDue,
      issuedCount: invoiceRows.length,
      outstanding: invoiceRows.reduce((sum, inv) => sum + (Number(inv.balanceDue) || 0), 0),
      collected: totalPaid,
      overdueCount: invoiceRows.filter((inv) => String(inv.status || '').toUpperCase() === 'OVERDUE').length,
      unpaid,
    };
  }, [canViewReportInvoices, invoiceRows, invoiceReceivables]);

  const memberStats = useMemo(() => {
    const active = memberRows.filter((m) => String(m.status || '').toUpperCase() === 'ACTIVE').length;
    const districts = new Set(memberRows.map((m) => String(m.district || '').trim()).filter(Boolean));
    const mining = memberRows.filter((m) => memberHasRole(m, 'MINING_COMPANY')).length;
    const traders = memberRows.filter((m) => memberHasRole(m, 'MINERAL_TRADER')).length;
    let expired = 0;
    let expiringSoon = 0;
    memberRows.forEach((m) => {
      getMemberLicenseEntries(m).forEach((entry) => {
        if (entry.status === 'EXPIRED') expired += 1;
        else if (entry.status === 'EXPIRING_SOON') expiringSoon += 1;
      });
    });
    return { active, districts: districts.size, mining, traders, expired, expiringSoon };
  }, [memberRows]);

  const selected = useMemo(() => {
    if (activeTab === 'supply') {
      return {
        title: 'UMUSANZU — Mining company supply certificate',
        subtitle: selectedMiningCompany
          ? `${selectedMiningCompany.companyName} · ${formatPeriodLabel(dateFrom, dateTo)}`
          : formatPeriodLabel(dateFrom, dateTo),
        kpiMode: 'supply',
        umusanzuReport,
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'trader', label: 'Mineral trader' },
          { key: 'mineral', label: 'Mineral' },
          { key: 'quantity', label: 'Qty (kg)' },
          { key: 'unitPrice', label: 'Unit price' },
          { key: 'total', label: 'Total (Rwf)' },
        ],
        rows: umusanzuReport.rows.map((r) => ({
          date: r.date,
          trader: r.traderName,
          mineral: r.mineral,
          quantity: formatQty(r.quantity),
          unitPrice: r.unitPrice != null ? formatRwf(r.unitPrice, { maximumFractionDigits: 0 }) : '—',
          total: r.totalAmount != null ? formatRwf(r.totalAmount, { maximumFractionDigits: 0 }) : '—',
        })),
        totalAmount: umusanzuReport.totalAmount,
        totalQuantity: umusanzuReport.totalQuantity,
        totalTransactions: umusanzuReport.transactionCount,
      };
    }
    if (activeTab === 'members') {
      return {
        title: 'Members Report',
        subtitle: 'Registered mining companies and mineral traders',
        kpiMode: 'members',
        columns: [
          { key: 'company', label: 'Company' },
          { key: 'tin', label: 'TIN' },
          { key: 'miningLicense', label: 'Mining license' },
          { key: 'miningExpiry', label: 'Mining expiry' },
          { key: 'traderLicense', label: 'Trader license' },
          { key: 'traderExpiry', label: 'Trader expiry' },
          { key: 'licenseStatus', label: 'License status' },
          { key: 'location', label: 'Location' },
          { key: 'district', label: 'District' },
          { key: 'representative', label: 'Representative' },
          { key: 'roles', label: 'Roles' },
          { key: 'phone', label: 'Phone' },
          { key: 'email', label: 'Email' },
          { key: 'status', label: 'Status', badge: true },
        ],
        rows: memberRows.map((m) => {
          const worst = getMemberWorstLicenseStatus(m);
          return {
            company: m.companyName || '—',
            tin: m.tinNumber || '—',
            miningLicense: m.miningLicenseNumber || '—',
            miningExpiry: memberHasRole(m, 'MINING_COMPANY') ? formatLicenseExpiryDate(m.miningLicenseExpiry) : '—',
            traderLicense: m.traderLicenseNumber || '—',
            traderExpiry: memberHasRole(m, 'MINERAL_TRADER') ? formatLicenseExpiryDate(m.traderLicenseExpiry) : '—',
            licenseStatus: formatLicenseExpiryStatus(worst),
            location: formatLocationPath([m.province, m.district, m.sector, m.cell, m.village]) || '—',
            district: m.district || '—',
            representative: m.representativeName || '—',
            roles: formatMemberRoles(m) || '—',
            phone: m.phone || '—',
            email: m.email || '—',
            status: normalizeMemberStatus(m.status),
            statusRaw: m.status,
          };
        }),
        totalAmount: 0,
        memberStats,
      };
    }
    if (activeTab === 'invoices') {
      const periodLabel = monthLabel(month) || 'selected period';
      if (canViewReportInvoices) {
        return {
          title: 'Monthly invoices report',
          subtitle: `Trader billing summary for ${periodLabel} (same source as Monthly Invoices)`,
          kpiMode: 'invoices',
          invoiceStats,
          columns: [
            { key: 'trader', label: 'Trader' },
            { key: 'transactions', label: 'Transactions' },
            { key: 'minerals', label: 'Minerals' },
            { key: 'billable', label: 'Billable (Rwf)' },
            { key: 'quantity', label: 'Quantity (kg)' },
            { key: 'status', label: 'Invoice status', badge: true, badgeKind: 'invoice' },
            { key: 'reference', label: 'Reference' },
            { key: 'balance', label: 'Balance' },
          ],
          rows: invoiceRows.map((row) => ({
            trader: row.trader?.companyName || '—',
            transactions: Number(row.transactionCount || 0).toLocaleString(),
            minerals: (row.mineralTypes || []).join(', ') || '—',
            billable: formatRwf(Number(row.totalAmount) || 0, { maximumFractionDigits: 0 }),
            quantity: formatQty(row.totalQuantity),
            status: invoiceStatusLabel(row.status),
            statusRaw: row.status || '',
            reference: row.invoiceReference || '—',
            balance: row.balanceDue != null
              ? formatRwf(Number(row.balanceDue), { maximumFractionDigits: 0 })
              : row.amountDue != null
                ? formatRwf(Number(row.amountDue), { maximumFractionDigits: 0 })
                : '—',
          })),
          totalAmount: invoiceStats.billableTotal,
        };
      }
      return {
        title: 'My invoices report',
        subtitle: `Your issued invoices for ${periodLabel}`,
        kpiMode: 'invoices',
        invoiceStats,
        columns: [
          { key: 'month', label: 'Period' },
          { key: 'reference', label: 'Reference' },
          { key: 'status', label: 'Status', badge: true, badgeKind: 'invoice' },
          { key: 'due', label: 'Amount due' },
          { key: 'paid', label: 'Paid' },
          { key: 'balance', label: 'Balance' },
        ],
        rows: invoiceRows.map((r) => ({
          month: monthLabel(normalizeInvoiceMonth(r.month || r.billingMonth)) || '—',
          reference: r.invoiceReference || '—',
          status: invoiceStatusLabel(r.status),
          statusRaw: r.status,
          due: formatRwf(Number(r.amountDue || r.grandTotalRwf || r.totalAmount || 0), { maximumFractionDigits: 0 }),
          paid: formatRwf(Number(r.amountPaid || 0), { maximumFractionDigits: 0 }),
          balance: formatRwf(Number(r.balanceDue ?? (Number(r.amountDue || 0) - Number(r.amountPaid || 0))), { maximumFractionDigits: 0 }),
        })),
        totalAmount: invoiceStats.billableTotal,
      };
    }
    if (isFieldVisitTab(activeTab)) {
      const isMy = activeTab === 'my-field-visits';
      const columns = [
        { key: 'date', label: 'Visit date' },
        ...(isMy ? [] : [{ key: 'geologist', label: 'Geologist' }]),
        { key: 'site', label: 'Mining site' },
        { key: 'coordinates', label: 'GPS coordinates' },
        { key: 'report', label: 'Report file' },
        { key: 'notes', label: 'Notes' },
        { key: 'actions', label: '', isRowAction: true },
      ];
      return {
        title: isMy ? 'My field visits' : 'Staff field visits',
        subtitle: isMy
          ? `Your geology site visits · ${monthLabel(month) || 'all periods'}`
          : `RMA geologist site visits across mining companies · ${monthLabel(month) || 'all periods'}`,
        kpiMode: 'field-visits',
        fieldVisitStats,
        columns,
        rows: fieldVisitRows.map((v) => ({
          date: v.visitDate || String(v.createdAt || '').slice(0, 10) || '—',
          geologist: v.geologistName || '—',
          site: v.memberName || '—',
          coordinates: formatGps(v.gpsLat, v.gpsLng),
          report: v.hasPdf ? v.pdfFileName || 'Attached' : '—',
          visitId: v.id,
          hasPdf: v.hasPdf,
          reportFileName: v.pdfFileName,
          notes: v.notes || '—',
        })),
        totalAmount: 0,
      };
    }
    if (isEnvInspectionTab(activeTab)) {
      const isMy = activeTab === 'my-environmental-inspections';
      const columns = [
        { key: 'date', label: 'Visit date' },
        ...(isMy ? [] : [{ key: 'staff', label: 'Environmentalist' }]),
        { key: 'site', label: 'Mining site' },
        { key: 'province', label: 'Province' },
        { key: 'district', label: 'District' },
        { key: 'location', label: 'Sector / Cell / Village' },
        { key: 'notes', label: 'Notes' },
      ];
      return {
        title: isMy ? 'My environmental inspections' : 'Staff environmental inspections',
        subtitle: isMy
          ? `Your environmental site inspections · ${monthLabel(month) || 'all periods'}`
          : `RMA environmentalist inspections across mining companies · ${monthLabel(month) || 'all periods'}`,
        kpiMode: 'environmental-inspections',
        envInspectionStats,
        columns,
        rows: envInspectionRows.map((row) => ({
          date: row.visitDate || String(row.createdAt || '').slice(0, 10) || '—',
          staff: row.staffName || '—',
          site: row.memberName || '—',
          province: row.province || '—',
          district: row.district || '—',
          location: formatLocationPath([row.sector, row.cell, row.village]) || '—',
          notes: row.notes || '—',
        })),
        totalAmount: 0,
      };
    }
    if (isMiningIncidentTab(activeTab)) {
      const isMy = activeTab === 'my-mining-incidents';
      const isArea = activeTab === 'area-mining-incidents';
      const columns = [
        { key: 'date', label: 'Incident date' },
        ...(isMy ? [] : [{ key: 'engineer', label: 'Mine engineer' }]),
        { key: 'site', label: 'Mining company' },
        { key: 'type', label: 'Type' },
        { key: 'severity', label: 'Severity' },
        { key: 'district', label: 'District' },
        { key: 'location', label: 'Sector · Cell · Village' },
        { key: 'injured', label: 'Injured' },
        { key: 'injuredNames', label: 'Injured persons' },
        { key: 'fatalities', label: 'Fatalities' },
        { key: 'deceasedNames', label: 'Deceased persons' },
        { key: 'status', label: 'Investigation' },
        { key: 'notes', label: 'Notes' },
      ];
      return {
        title: isMy ? 'My mining incidents' : isArea ? 'Area mining incidents' : 'Staff mining incidents',
        subtitle: isMy
          ? `Your operational accident reports · ${monthLabel(month) || 'all periods'}`
          : isArea
            ? `Operational accidents in your assigned province and district · ${monthLabel(month) || 'all periods'}`
          : `RMA mine engineer incident reports across mining companies · ${monthLabel(month) || 'all periods'}`,
        kpiMode: 'mining-incidents',
        miningIncidentStats,
        columns,
        rows: miningIncidentRows.map((row) => ({
          date: row.incidentDate || String(row.createdAt || '').slice(0, 10) || '—',
          engineer: row.staffName || '—',
          site: row.memberName || '—',
          type: incidentTypeLabel(row.incidentType),
          severity: severityLabel(row.severity),
          district: row.district || '—',
          location: formatMiningIncidentLocation(row),
          injured: row.personsInjured ?? 0,
          injuredNames: formatPersonNamesList(row.injuredPersonNames),
          fatalities: row.fatalities ?? 0,
          deceasedNames: formatPersonNamesList(row.deceasedPersonNames),
          status: investigationStatusLabel(row.investigationStatus),
          notes: row.notes || '—',
        })),
        totalAmount: 0,
      };
    }
    if (isRecoveryCaseTab(activeTab)) {
      const isMy = activeTab === 'my-recovery-cases';
      const columns = [
        { key: 'reference', label: 'Reference' },
        { key: 'date', label: 'Recovery date' },
        ...(isMy ? [] : [{ key: 'officer', label: 'Recovery officer' }]),
        { key: 'site', label: 'Mineral trader' },
        { key: 'type', label: 'Type' },
        { key: 'expected', label: 'Expected (Rwf)' },
        { key: 'recovered', label: 'Recovered (Rwf)' },
        { key: 'outstanding', label: 'Outstanding (Rwf)' },
        { key: 'status', label: 'Status' },
        { key: 'summary', label: 'Summary' },
      ];
      return {
        title: isMy ? 'My recovery cases' : 'Staff recovery cases',
        subtitle: isMy
          ? `Your contribution recovery follow-ups · ${monthLabel(month) || 'all periods'}`
          : `RMA recovery officer cases across mineral traders · ${monthLabel(month) || 'all periods'}`,
        kpiMode: 'recovery-cases',
        recoveryCaseStats,
        columns,
        rows: recoveryCaseRows.map((row) => ({
          reference: row.referenceNumber || '—',
          date: row.recoveryDate || String(row.createdAt || '').slice(0, 10) || '—',
          officer: row.staffName || '—',
          site: row.memberName || '—',
          type: recoveryTypeLabel(row.recoveryType),
          expected: formatRwf(Number(row.expectedAmount) || 0, { maximumFractionDigits: 0 }),
          recovered: formatRwf(Number(row.amountRecovered) || 0, { maximumFractionDigits: 0 }),
          outstanding: formatRwf(Number(row.outstandingBalance) || 0, { maximumFractionDigits: 0 }),
          status: recoveryStatusLabel(row.status),
          summary: row.summary || '—',
        })),
        totalAmount: recoveryCaseStats.outstanding,
      };
    }
    const isMy = activeTab === 'my-expenses';
    return {
      title: isMy ? 'My expenses & status' : 'Expenses & approvals',
      subtitle: `${isMy ? 'Your requests with approval progress' : 'Expense requests, reviewers, and outcomes'} · ${monthLabel(month) || 'all periods'}`,
      kpiMode: 'expenses',
      expenseStats,
      columns: [
        { key: 'date', label: 'Date' },
        { key: 'staff', label: 'Staff' },
        { key: 'category', label: 'Category' },
        { key: 'amount', label: 'Amount' },
        { key: 'status', label: 'Status', badge: true, badgeKind: 'expense' },
        { key: 'finance', label: 'Finance reviewer' },
        { key: 'exsec', label: `${ES_LABEL} reviewer` },
        { key: 'chairman', label: 'Chairman reviewer' },
        { key: 'feedback', label: 'Notes' },
      ],
      rows: expenseRows.map((r) => ({
        date: r.expenseDate || String(r.createdAt || '').slice(0, 10) || '—',
        staff: r.staffName || '—',
        category: String(r.category || '—').replace(/_/g, ' '),
        amount: formatExpenseAmount(r.amount, r.currency),
        status: normalizeStatus(r.status),
        statusRaw: r.status,
        finance: r.financeApproverName || '—',
        exsec: r.exsecApproverName || '—',
        chairman: r.chairmanApproverName || (requiresChairmanApproval(r.amount) ? '—' : 'N/A'),
        feedback: r.rejectionReason || (r.status === 'APPROVED' ? 'Approved' : 'Awaiting review'),
      })),
      totalAmount: expenseStats.totalAmount,
    };
  }, [
    activeTab,
    month,
    dateFrom,
    dateTo,
    umusanzuReport,
    selectedMiningCompany,
    invoiceRows,
    invoiceStats,
    canViewReportInvoices,
    expenseRows,
    expenseStats,
    memberRows,
    memberStats,
    fieldVisitRows,
    fieldVisitStats,
    envInspectionRows,
    envInspectionStats,
    miningIncidentRows,
    miningIncidentStats,
    recoveryCaseRows,
    recoveryCaseStats,
  ]);

  const activeFilters = useMemo(() => {
    const base = {
      'Prepared by': preparerName,
      Role: formatRoleLabel(role),
      Report: tabLabel(activeTab),
      ...(query.trim() ? { Search: query.trim() } : {}),
    };
    if (activeTab === 'supply') {
      const seller = miningCompanies.find((m) => String(m.id) === String(supplySellerId));
      const buyer = mineralTraders.find((m) => String(m.id) === String(supplyBuyerId));
      const mineral = minerals.find((m) => String(m.id) === String(supplyMineralId));
      return {
        ...base,
        Period: formatPeriodLabel(dateFrom, dateTo),
        'Mining company': seller?.companyName || 'All',
        'Mineral trader': buyer?.companyName || 'All',
        Mineral: mineral?.name || 'All',
      };
    }
    if (activeTab === 'members') {
      return {
        ...base,
        Status: memberStatus ? normalizeMemberStatus(memberStatus) : 'All',
        District: memberDistrict || 'All',
        'Member role': MEMBER_ROLE_FILTERS.find((r) => r.value === memberRole)?.label || 'All roles',
        'License status': memberLicenseFilter
          ? ({
              ATTENTION: 'Needs attention',
              EXPIRED: 'Expired',
              EXPIRING_SOON: 'Expiring soon',
              VALID: 'Valid',
            }[memberLicenseFilter] || memberLicenseFilter)
          : 'All',
      };
    }
    if (isFieldVisitTab(activeTab)) {
      const member = fieldVisitMemberOptions.find((m) => String(m.id) === String(fieldVisitMemberId));
      const geologist = fieldVisitGeologistOptions.find((g) => String(g.id) === String(fieldVisitGeologistId));
      return {
        ...base,
        Month: monthLabel(month) || 'All',
        'Mining site': member?.name || 'All',
        Geologist: activeTab === 'field-visits' ? geologist?.name || 'All' : preparerName,
      };
    }
    if (isEnvInspectionTab(activeTab)) {
      const member = envInspectionMemberOptions.find((m) => String(m.id) === String(envInspectionMemberId));
      const staff = envInspectionStaffOptions.find((s) => String(s.id) === String(envInspectionStaffId));
      return {
        ...base,
        Month: monthLabel(month) || 'All',
        'Mining site': member?.name || 'All',
        Environmentalist: activeTab === 'environmental-inspections' ? staff?.name || 'All' : preparerName,
      };
    }
    if (isMiningIncidentTab(activeTab)) {
      const member = miningIncidentMemberOptions.find((m) => String(m.id) === String(miningIncidentMemberId));
      const engineer = miningIncidentEngineerOptions.find((e) => String(e.id) === String(miningIncidentEngineerId));
      return {
        ...base,
        Month: monthLabel(month) || 'All',
        'Mining company': member?.name || 'All',
        'Mine engineer': activeTab === 'mining-incidents' ? engineer?.name || 'All' : preparerName,
      };
    }
    return {
      ...base,
      Month: monthLabel(month) || 'All',
      Status: status ? normalizeStatus(status) : 'All',
      Category: category || 'All',
    };
  }, [
    preparerName,
    role,
    activeTab,
    month,
    dateFrom,
    dateTo,
    supplySellerId,
    supplyBuyerId,
    supplyMineralId,
    query,
    memberStatus,
    memberDistrict,
    memberRole,
    memberLicenseFilter,
    fieldVisitMemberId,
    fieldVisitGeologistId,
    fieldVisitMemberOptions,
    fieldVisitGeologistOptions,
    envInspectionMemberId,
    envInspectionStaffId,
    envInspectionMemberOptions,
    envInspectionStaffOptions,
    miningIncidentMemberId,
    miningIncidentEngineerId,
    miningIncidentMemberOptions,
    miningIncidentEngineerOptions,
    status,
    category,
    miningCompanies,
    mineralTraders,
    minerals,
  ]);

  const hasActiveFilters = useMemo(() => {
    if (query.trim()) return true;
    if (activeTab === 'supply') {
      return Boolean(supplySellerId || supplyBuyerId || supplyMineralId);
    }
    if (activeTab === 'members') {
      return Boolean(memberStatus || memberDistrict || memberRole || memberLicenseFilter);
    }
    if (isFieldVisitTab(activeTab)) {
      return Boolean(fieldVisitMemberId || fieldVisitGeologistId);
    }
    if (isEnvInspectionTab(activeTab)) {
      return Boolean(envInspectionMemberId || envInspectionStaffId);
    }
    if (isMiningIncidentTab(activeTab)) {
      return Boolean(miningIncidentMemberId || miningIncidentEngineerId);
    }
    if (isExpenseTab(activeTab)) {
      return Boolean(status || category);
    }
    return false;
  }, [activeTab, query, supplySellerId, supplyBuyerId, supplyMineralId, memberStatus, memberDistrict, memberRole, memberLicenseFilter, fieldVisitMemberId, fieldVisitGeologistId, envInspectionMemberId, envInspectionStaffId, miningIncidentMemberId, miningIncidentEngineerId, status, category]);

  function resetFilters() {
    setQuery('');
    setStatus('');
    setCategory('');
    setMemberStatus('');
    setMemberDistrict('');
    setMemberRole('');
    setMemberLicenseFilter('');
    setFieldVisitMemberId('');
    setFieldVisitGeologistId('');
    setEnvInspectionMemberId('');
    setEnvInspectionStaffId('');
    setMiningIncidentMemberId('');
    setMiningIncidentEngineerId('');
    setSupplySellerId('');
    setSupplyBuyerId('');
    setSupplyMineralId('');
    const range = defaultDateRange();
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
  }

  function onTabChange(tab) {
    setActiveTab(tab);
    resetFilters();
  }

  async function exportUmusanzuCertificate() {
    if (!selectedMiningCompany) {
      setExportError('Select a mining company to generate the UMUSANZU certificate PDF.');
      return;
    }
    setExportingUmusanzu(true);
    setExportError('');
    try {
      await exportUmusanzuPdf({
        miningCompany: selectedMiningCompany,
        dateFrom,
        dateTo,
        rows: umusanzuReport.rows,
        summary: umusanzuReport,
        generatedBy,
        generatedAt: new Date(),
      });
    } catch (err) {
      setExportError(err?.message || 'Could not generate UMUSANZU PDF.');
    } finally {
      setExportingUmusanzu(false);
    }
  }

  function exportCurrent(format) {
    if (activeTab === 'supply' && format === 'pdf') {
      exportUmusanzuCertificate();
      return;
    }

    let exportColumns = selected.columns;
    let exportRows = selected.rows;

    if (activeTab === 'supply') {
      exportColumns = [
        { key: 'date', label: 'Date' },
        { key: 'trader', label: 'Mineral trader' },
        { key: 'mineral', label: 'Mineral' },
        { key: 'quantity', label: 'Qty (kg)' },
        { key: 'unitPrice', label: 'Unit price (Rwf)' },
        { key: 'total', label: 'Total (Rwf)' },
      ];
      exportRows = umusanzuReport.rows.map((r) => ({
        date: r.date,
        trader: r.traderName,
        mineral: r.mineral,
        quantity: r.quantity,
        unitPrice: r.unitPrice ?? '',
        total: r.totalAmount ?? '',
      }));
    }

    const payload = {
      title: selected.title,
      subtitle: selected.subtitle,
      generatedAt: new Date(),
      generatedBy,
      filters: activeFilters,
      columns: exportColumns.filter((c) => c.key !== 'statusRaw'),
      rows: exportRows.map((row) => {
        const copy = { ...row };
        delete copy.statusRaw;
        return copy;
      }),
      filename: `RMA_${selected.title.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`,
    };
    if (format === 'excel') exportReportToExcel(payload);
    else exportReportToPdf(payload);
  }

  const searchPlaceholder = activeTab === 'members'
    ? 'Search company, TIN, district, contact…'
    : activeTab === 'supply'
      ? 'Search company, trader, mineral…'
      : isFieldVisitTab(activeTab)
        ? 'Search geologist, site, coordinates, notes…'
        : isEnvInspectionTab(activeTab)
          ? 'Search site, location, notes, staff…'
          : isMiningIncidentTab(activeTab)
            ? 'Search company, type, severity, location…'
            : isExpenseTab(activeTab)
        ? 'Search staff, reviewer, category, notes…'
        : activeTab === 'invoices'
          ? 'Search trader, reference, mineral…'
          : 'Search current report…';

  const showTableTotals = selected.kpiMode === 'financial' || selected.kpiMode === 'supply'
    || selected.kpiMode === 'expenses' || selected.kpiMode === 'invoices';

  function statusBadgeClass(col, row) {
    if (col.badgeKind === 'expense') return expenseStatusClass(row.statusRaw);
    if (col.badgeKind === 'invoice') return invoiceStatusClass(row.statusRaw);
    return memberStatusClass(row.statusRaw);
  }

  return (
    <main className={`reports-page${embedded ? ' reports-embedded' : ''}`}>
      <section className="reports-shell">
        <div className="reports-toolbar">
          {hasActiveFilters ? (
            <button type="button" className="reports-clear-filters" onClick={resetFilters}>
              Clear filters
            </button>
          ) : (
            <span className="reports-toolbar-spacer" aria-hidden="true" />
          )}
          <div className="reports-header-actions">
            {activeTab === 'supply' ? (
              <button
                type="button"
                className="btn-primary"
                onClick={exportUmusanzuCertificate}
                disabled={exportingUmusanzu || !selectedMiningCompany}
                title={!selectedMiningCompany ? 'Select a mining company to download the certificate' : 'Download UMUSANZU certificate'}
                aria-label={!selectedMiningCompany ? 'Download certificate — select a mining company first' : 'Download UMUSANZU certificate'}
              >
                {exportingUmusanzu ? 'Generating…' : 'UMUSANZU PDF'}
              </button>
            ) : null}
            <button type="button" className="btn-secondary" onClick={() => exportCurrent('excel')}>
              Excel
            </button>
            {activeTab !== 'supply' ? (
              <button type="button" className="btn-primary" onClick={() => exportCurrent('pdf')}>
                PDF
              </button>
            ) : null}
          </div>
        </div>

        <section className="reports-tabs" aria-label="Report categories">
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab}
              className={`reports-tab${activeTab === tab ? ' is-active' : ''}`}
              onClick={() => onTabChange(tab)}
            >
              {tabLabel(tab)}
            </button>
          ))}
        </section>

        {exportError ? <p className="reports-export-error" role="alert">{exportError}</p> : null}

        {overviewLoading ? (
          <p className="reports-loading-banner" role="status">Loading report data…</p>
        ) : null}

        <section className="reports-filters-card">
          <div className={`reports-filters${activeTab === 'supply' ? ' reports-filters--supply' : ''}`}>
            {activeTab === 'supply' ? (
              <>
                <label className="reports-filter">
                  <span>From</span>
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                </label>
                <label className="reports-filter">
                  <span>To</span>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                </label>
                <label className="reports-filter">
                  <span>Mining company</span>
                  <select value={supplySellerId} onChange={(e) => { setSupplySellerId(e.target.value); setExportError(''); }}>
                    <option value="">Select mining company…</option>
                    {miningCompanies.map((m) => (
                      <option key={m.id} value={m.id}>{m.companyName}</option>
                    ))}
                  </select>
                </label>
                <label className="reports-filter">
                  <span>Mineral trader</span>
                  <select value={supplyBuyerId} onChange={(e) => setSupplyBuyerId(e.target.value)}>
                    <option value="">All traders</option>
                    {mineralTraders.map((m) => (
                      <option key={m.id} value={m.id}>{m.companyName}</option>
                    ))}
                  </select>
                </label>
                <label className="reports-filter">
                  <span>Mineral</span>
                  <select value={supplyMineralId} onChange={(e) => setSupplyMineralId(e.target.value)}>
                    <option value="">All minerals</option>
                    {minerals.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {usesMonthFilter(activeTab) ? (
              <label className="reports-filter">
                <span>Month</span>
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
              </label>
            ) : null}
            {activeTab === 'members' ? (
              <>
                <label className="reports-filter">
                  <span>Status</span>
                  <select value={memberStatus} onChange={(e) => setMemberStatus(e.target.value)}>
                    <option value="">All statuses</option>
                    {MEMBER_STATUSES.map((s) => (
                      <option key={s} value={s}>{normalizeMemberStatus(s)}</option>
                    ))}
                  </select>
                </label>
                <label className="reports-filter">
                  <span>District</span>
                  <select value={memberDistrict} onChange={(e) => setMemberDistrict(e.target.value)}>
                    <option value="">All districts</option>
                    {districtOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
                <label className="reports-filter">
                  <span>Role</span>
                  <select value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
                    {MEMBER_ROLE_FILTERS.map((r) => (
                      <option key={r.value || 'all'} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </label>
                <label className="reports-filter">
                  <span>License</span>
                  <select value={memberLicenseFilter} onChange={(e) => setMemberLicenseFilter(e.target.value)}>
                    <option value="">All licenses</option>
                    <option value="ATTENTION">Needs attention</option>
                    <option value="EXPIRED">Expired</option>
                    <option value="EXPIRING_SOON">Expiring soon (60 days)</option>
                    <option value="VALID">Valid</option>
                  </select>
                </label>
              </>
            ) : null}
            {isExpenseTab(activeTab) ? (
              <label className="reports-filter">
                <span>Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">All statuses</option>
                  {EXPENSE_STATUSES.map((s) => <option key={s} value={s}>{normalizeStatus(s)}</option>)}
                </select>
              </label>
            ) : null}
            {isExpenseTab(activeTab) ? (
              <label className="reports-filter">
                <span>Category</span>
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">All categories</option>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
                </select>
              </label>
            ) : null}
            {isFieldVisitTab(activeTab) ? (
              <label className="reports-filter">
                <span>Mining site</span>
                <select value={fieldVisitMemberId} onChange={(e) => setFieldVisitMemberId(e.target.value)}>
                  <option value="">All sites</option>
                  {fieldVisitMemberOptions.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {activeTab === 'field-visits' ? (
              <label className="reports-filter">
                <span>Geologist</span>
                <select value={fieldVisitGeologistId} onChange={(e) => setFieldVisitGeologistId(e.target.value)}>
                  <option value="">All geologists</option>
                  {fieldVisitGeologistOptions.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {isEnvInspectionTab(activeTab) ? (
              <label className="reports-filter">
                <span>Mining site</span>
                <select value={envInspectionMemberId} onChange={(e) => setEnvInspectionMemberId(e.target.value)}>
                  <option value="">All sites</option>
                  {envInspectionMemberOptions.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {activeTab === 'environmental-inspections' ? (
              <label className="reports-filter">
                <span>Environmentalist</span>
                <select value={envInspectionStaffId} onChange={(e) => setEnvInspectionStaffId(e.target.value)}>
                  <option value="">All environmentalists</option>
                  {envInspectionStaffOptions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {isMiningIncidentTab(activeTab) ? (
              <label className="reports-filter">
                <span>Mining company</span>
                <select value={miningIncidentMemberId} onChange={(e) => setMiningIncidentMemberId(e.target.value)}>
                  <option value="">All companies</option>
                  {miningIncidentMemberOptions.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {(activeTab === 'mining-incidents' || activeTab === 'area-mining-incidents') ? (
              <label className="reports-filter">
                <span>Mine engineer</span>
                <select value={miningIncidentEngineerId} onChange={(e) => setMiningIncidentEngineerId(e.target.value)}>
                  <option value="">All engineers</option>
                  {miningIncidentEngineerOptions.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {isRecoveryCaseTab(activeTab) ? (
              <label className="reports-filter">
                <span>Mineral trader</span>
                <select value={recoveryCaseMemberId} onChange={(e) => setRecoveryCaseMemberId(e.target.value)}>
                  <option value="">All traders</option>
                  {recoveryCaseMemberOptions.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            {activeTab === 'recovery-cases' ? (
              <label className="reports-filter">
                <span>Recovery officer</span>
                <select value={recoveryCaseOfficerId} onChange={(e) => setRecoveryCaseOfficerId(e.target.value)}>
                  <option value="">All officers</option>
                  {recoveryCaseOfficerOptions.map((o) => (
                    <option key={o.id} value={o.id}>{o.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className={`reports-filter reports-filter--search${!usesMonthFilter(activeTab) && activeTab !== 'supply' ? ' reports-filter--wide' : ''}`}>
              <span>Search</span>
              <input
                type="search"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className={`reports-kpi-grid${selected.kpiMode === 'supply' ? ' reports-kpi-grid--supply' : ''}${selected.kpiMode === 'expenses' ? ' reports-kpi-grid--expenses' : ''}${selected.kpiMode === 'invoices' ? ' reports-kpi-grid--invoices' : ''}`}>
          {selected.kpiMode === 'members' ? (
            <>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Shown</span>
                <strong className="reports-kpi-value">{selected.rows.length.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Active</span>
                <strong className="reports-kpi-value">{memberStats.active.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Districts</span>
                <strong className="reports-kpi-value">{memberStats.districts.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Expired licenses</span>
                <strong className="reports-kpi-value">{memberStats.expired.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Expiring soon</span>
                <strong className="reports-kpi-value">{memberStats.expiringSoon.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'expenses' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Total</span>
                <strong className="reports-kpi-value">{formatRwf(selected.expenseStats.totalAmount, { maximumFractionDigits: 0 })}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Requests</span>
                <strong className="reports-kpi-value">{selected.expenseStats.total.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Approved</span>
                <strong className="reports-kpi-value">{selected.expenseStats.approved.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Pending</span>
                <strong className="reports-kpi-value">{selected.expenseStats.pending.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'invoices' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Billable</span>
                <strong className="reports-kpi-value">{formatRwf(selected.invoiceStats.billableTotal, { maximumFractionDigits: 0 })}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Traders</span>
                <strong className="reports-kpi-value">{selected.invoiceStats.traders.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Outstanding</span>
                <strong className="reports-kpi-value">{formatRwf(selected.invoiceStats.outstanding, { maximumFractionDigits: 0 })}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Overdue</span>
                <strong className="reports-kpi-value">{selected.invoiceStats.overdueCount.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'supply' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Total quantity</span>
                <strong className="reports-kpi-value">{formatQty(umusanzuReport.totalQuantity)} kg</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Deliveries</span>
                <strong className="reports-kpi-value">{umusanzuReport.transactionCount.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Minerals</span>
                <strong className="reports-kpi-value">{umusanzuReport.mineralCount.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Contribution value</span>
                <strong className="reports-kpi-value">{formatRwf(umusanzuReport.totalAmount, { maximumFractionDigits: 0 })}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'field-visits' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Visits</span>
                <strong className="reports-kpi-value">{selected.fieldVisitStats.total.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Mining sites</span>
                <strong className="reports-kpi-value">{selected.fieldVisitStats.sites.toLocaleString()}</strong>
              </article>
              {activeTab === 'field-visits' ? (
                <article className="reports-kpi-card">
                  <span className="reports-kpi-label">Geologists</span>
                  <strong className="reports-kpi-value">{selected.fieldVisitStats.geologists.toLocaleString()}</strong>
                </article>
              ) : null}
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">With GPS</span>
                <strong className="reports-kpi-value">{selected.fieldVisitStats.withGps.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">With PDF</span>
                <strong className="reports-kpi-value">{selected.fieldVisitStats.withPdf.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'environmental-inspections' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Inspections</span>
                <strong className="reports-kpi-value">{selected.envInspectionStats.total.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Mining sites</span>
                <strong className="reports-kpi-value">{selected.envInspectionStats.sites.toLocaleString()}</strong>
              </article>
              {activeTab === 'environmental-inspections' ? (
                <article className="reports-kpi-card">
                  <span className="reports-kpi-label">Environmentalists</span>
                  <strong className="reports-kpi-value">{selected.envInspectionStats.staff.toLocaleString()}</strong>
                </article>
              ) : null}
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Locations</span>
                <strong className="reports-kpi-value">{selected.envInspectionStats.villages.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'mining-incidents' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Incidents</span>
                <strong className="reports-kpi-value">{selected.miningIncidentStats.total.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Mining companies</span>
                <strong className="reports-kpi-value">{selected.miningIncidentStats.sites.toLocaleString()}</strong>
              </article>
              {(activeTab === 'mining-incidents' || activeTab === 'area-mining-incidents') ? (
                <article className="reports-kpi-card">
                  <span className="reports-kpi-label">Mine engineers</span>
                  <strong className="reports-kpi-value">{selected.miningIncidentStats.engineers.toLocaleString()}</strong>
                </article>
              ) : null}
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Persons injured</span>
                <strong className="reports-kpi-value">{selected.miningIncidentStats.injured.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Fatalities</span>
                <strong className="reports-kpi-value">{selected.miningIncidentStats.fatalities.toLocaleString()}</strong>
              </article>
            </>
          ) : selected.kpiMode === 'recovery-cases' ? (
            <>
              <article className="reports-kpi-card reports-kpi-card--accent">
                <span className="reports-kpi-label">Cases</span>
                <strong className="reports-kpi-value">{selected.recoveryCaseStats.total.toLocaleString()}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Mineral traders</span>
                <strong className="reports-kpi-value">{selected.recoveryCaseStats.companies.toLocaleString()}</strong>
              </article>
              {activeTab === 'recovery-cases' ? (
                <article className="reports-kpi-card">
                  <span className="reports-kpi-label">Recovery officers</span>
                  <strong className="reports-kpi-value">{selected.recoveryCaseStats.officers.toLocaleString()}</strong>
                </article>
              ) : null}
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Expected</span>
                <strong className="reports-kpi-value">{formatRwf(selected.recoveryCaseStats.expected, { maximumFractionDigits: 0 })}</strong>
              </article>
              <article className="reports-kpi-card">
                <span className="reports-kpi-label">Outstanding</span>
                <strong className="reports-kpi-value">{formatRwf(selected.recoveryCaseStats.outstanding, { maximumFractionDigits: 0 })}</strong>
              </article>
            </>
          ) : null}
        </section>

        {activeTab === 'supply' ? (
          <>
            <section className="reports-table-card">
              <div className="reports-table-head reports-table-head--detail">
                <div className="reports-table-head-text">
                  <h3>{selectedMiningCompany?.companyName || 'UMUSANZU'}</h3>
                  <p className="reports-table-subtitle">
                    {formatPeriodLabel(dateFrom, dateTo)}
                    {selectedMiningCompany?.tinNumber ? ` · TIN ${selectedMiningCompany.tinNumber}` : ''}
                  </p>
                </div>
                <span className="reports-row-count">
                  {selected.rows.length} record{selected.rows.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="reports-table-wrap">
                <table>
                  <thead>
                    <tr>
                      {selected.columns.map((col) => <th key={col.key}>{col.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.rows.length === 0 ? (
                      <tr>
                        <td colSpan={selected.columns.length} className="reports-empty">
                          {selectedMiningCompany
                            ? 'No supply records in this period.'
                            : 'Select a mining company to view records.'}
                        </td>
                      </tr>
                    ) : (
                      selected.rows.map((row, idx) => (
                        <tr key={`umusanzu-${idx}`}>
                          {selected.columns.map((col) => (
                            <td key={`${col.key}-${idx}`} data-label={col.label}>{String(row[col.key] ?? '—')}</td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                  {selected.rows.length > 0 ? (
                    <tfoot>
                      <tr className="reports-total-row reports-total-row--header">
                        <td colSpan={3}><strong>Total</strong></td>
                        <td><strong>{formatQty(selected.totalQuantity)}</strong></td>
                        <td />
                        <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            </section>
          </>
        ) : (
          <section className="reports-table-card">
            <div className="reports-table-head">
              <h3>{tabLabel(activeTab)}</h3>
              <span className="reports-row-count">
              {invoiceDataLoading && activeTab === 'invoices' && canViewReportInvoices
                ? 'Loading…'
                : `${selected.rows.length} row${selected.rows.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <div className="reports-table-wrap">
            <table>
              <thead>
                <tr>
                  {selected.columns.map((col) => <th key={col.key}>{col.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {selected.rows.length === 0 ? (
                  <tr>
                    <td colSpan={selected.columns.length} className="reports-empty">
                      {invoiceDataLoading && activeTab === 'invoices' && canViewReportInvoices
                        ? 'Loading…'
                        : 'No records for this filter.'}
                    </td>
                  </tr>
                  ) : (
                    selected.rows.map((row, idx) => (
                      <tr key={`report-row-${idx}`}>
                        {selected.columns.map((col) => (
                          <td key={`${col.key}-${idx}`} data-label={col.label}>
                          {col.isRowAction ? (
                            row.hasPdf ? (
                              <button
                                type="button"
                                className="action-icon-btn"
                                aria-label={`Open report actions for ${row.site || 'visit'}`}
                                onClick={() => setActionFieldVisitRow(row)}
                              >
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
                                  <circle cx="12" cy="5" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="12" r="1.8" fill="currentColor" />
                                  <circle cx="12" cy="19" r="1.8" fill="currentColor" />
                                </svg>
                              </button>
                            ) : (
                              '—'
                            )
                          ) : col.badge ? (
                            <span className={statusBadgeClass(col, row)}>{String(row[col.key] ?? '—')}</span>
                          ) : (
                            String(row[col.key] ?? '—')
                          )}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
                {showTableTotals && selected.rows.length > 0 ? (
                  <tfoot>
                    <tr className="reports-total-row">
                      {activeTab === 'supply' ? (
                        <>
                          <td colSpan={3}><strong>Period total</strong></td>
                          <td><strong>{formatQty(selected.totalQuantity)}</strong></td>
                          <td />
                          <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                        </>
                      ) : selected.kpiMode === 'expenses' ? (
                        <>
                          <td colSpan={3}><strong>Period total</strong></td>
                          <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                          <td colSpan={4} />
                        </>
                      ) : selected.kpiMode === 'invoices' && canViewReportInvoices ? (
                        <>
                          <td colSpan={3}><strong>Period total</strong></td>
                          <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                          <td colSpan={5} />
                        </>
                      ) : selected.kpiMode === 'invoices' ? (
                        <>
                          <td colSpan={3}><strong>Total</strong></td>
                          <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                          <td colSpan={2} />
                        </>
                      ) : (
                        <>
                          <td colSpan={Math.max(1, selected.columns.length - 1)}><strong>Total</strong></td>
                          <td className="reports-amount-cell"><strong>{formatRwf(selected.totalAmount, { maximumFractionDigits: 0 })}</strong></td>
                        </>
                      )}
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          </section>
        )}
      </section>

      {actionFieldVisitRow ? (
        <div className="row-action-overlay" role="presentation" onClick={() => setActionFieldVisitRow(null)}>
          <div className="row-action-modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Report actions</h3>
            <p>{actionFieldVisitRow.site || 'Mining site'} · {actionFieldVisitRow.date || '—'}</p>
            <p className="reports-field-visit-action-file">{actionFieldVisitRow.reportFileName || 'geology-report.pdf'}</p>
            <div className="row-action-buttons">
              <button
                type="button"
                className="btn-view"
                onClick={() => {
                  openFieldVisitPdfViewer(actionFieldVisitRow);
                  setActionFieldVisitRow(null);
                }}
              >
                View report
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  downloadFieldVisitPdf(actionFieldVisitRow.visitId, actionFieldVisitRow.reportFileName || 'geology-report.pdf');
                  setActionFieldVisitRow(null);
                }}
              >
                Download report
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
    </main>
  );
}
