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
  MINING_CATEGORIES,
  MINING_CATEGORY_NOT_SET,
  countMiningCategories,
  memberMiningCategory,
  miningCategoryLabel,
} from '../utils/miningCategory';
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
import {
  Alert,
  Badge,
  EmptyState,
  Icon,
  IconButton,
  SkeletonRows,
  Spinner,
  btn,
  cx,
  inputBase,
} from '../components/ui/tw';

/* Styled with Tailwind — shared pieces live in components/ui/tw.js. */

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

function memberStatusTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return 'success';
  if (s === 'pending') return 'warning';
  if (s === 'inactive') return 'neutral';
  return 'neutral';
}

function expenseStatusTone(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'APPROVED') return 'success';
  if (s === 'REJECTED') return 'danger';
  if (s === 'PENDING_FINANCE' || s === 'PENDING_EXSEC' || s === 'PENDING_CHAIRMAN') return 'warning';
  return 'neutral';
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

function invoiceStatusTone(status) {
  const s = String(status || '').toUpperCase();
  if (s === 'PAID') return 'success';
  if (s === 'OVERDUE' || s === 'REJECTED') return 'danger';
  if (s === 'PARTIALLY_PAID' || s === 'ISSUED') return 'warning';
  if (s === 'CANCELLED') return 'neutral';
  return 'neutral';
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
  const [memberCategory, setMemberCategory] = useState('');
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
        const categoryOk = !memberCategory || memberMiningCategory(m) === memberCategory;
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
          memberMiningCategory(m) ? miningCategoryLabel(m.miningCategory) : null,
          formatLicenseExpiryStatus(getMemberWorstLicenseStatus(m)),
        ].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
        return statusOk && districtOk && roleOk && categoryOk && licenseOk && queryOk;
      })
      .sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || '')));
  }, [members, memberStatus, memberDistrict, memberRole, memberCategory, memberLicenseFilter, query]);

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
    return {
      active,
      districts: districts.size,
      mining,
      traders,
      expired,
      expiringSoon,
      categories: countMiningCategories(memberRows),
    };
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
          { key: 'category', label: 'Category' },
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
            category: memberMiningCategory(m) ? miningCategoryLabel(m.miningCategory) : '—',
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
        'Mining category': memberCategory
          ? (memberCategory === MINING_CATEGORY_NOT_SET ? 'Not specified' : miningCategoryLabel(memberCategory))
          : 'All',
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
    if (isRecoveryCaseTab(activeTab)) {
      const member = recoveryCaseMemberOptions.find((m) => String(m.id) === String(recoveryCaseMemberId));
      const officer = recoveryCaseOfficerOptions.find((o) => String(o.id) === String(recoveryCaseOfficerId));
      return {
        ...base,
        Month: monthLabel(month) || 'All',
        'Mineral trader': member?.name || 'All',
        'Recovery officer': activeTab === 'recovery-cases' ? officer?.name || 'All' : preparerName,
      };
    }
    if (activeTab === 'invoices') {
      return { ...base, Month: monthLabel(month) || 'All' };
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
    memberCategory,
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
    recoveryCaseMemberId,
    recoveryCaseOfficerId,
    recoveryCaseMemberOptions,
    recoveryCaseOfficerOptions,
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
      return Boolean(memberStatus || memberDistrict || memberRole || memberCategory || memberLicenseFilter);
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
    if (isRecoveryCaseTab(activeTab)) {
      return Boolean(recoveryCaseMemberId || recoveryCaseOfficerId);
    }
    if (isExpenseTab(activeTab)) {
      return Boolean(status || category);
    }
    return false;
  }, [activeTab, query, supplySellerId, supplyBuyerId, supplyMineralId, memberStatus, memberDistrict, memberRole, memberCategory, memberLicenseFilter, fieldVisitMemberId, fieldVisitGeologistId, envInspectionMemberId, envInspectionStaffId, miningIncidentMemberId, miningIncidentEngineerId, recoveryCaseMemberId, recoveryCaseOfficerId, status, category]);

  function resetFilters() {
    setQuery('');
    setStatus('');
    setCategory('');
    setMemberStatus('');
    setMemberDistrict('');
    setMemberRole('');
    setMemberCategory('');
    setMemberLicenseFilter('');
    setFieldVisitMemberId('');
    setFieldVisitGeologistId('');
    setEnvInspectionMemberId('');
    setEnvInspectionStaffId('');
    setMiningIncidentMemberId('');
    setMiningIncidentEngineerId('');
    setRecoveryCaseMemberId('');
    setRecoveryCaseOfficerId('');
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
            : isRecoveryCaseTab(activeTab)
              ? 'Search reference, trader, officer, type…'
              : isExpenseTab(activeTab)
                ? 'Search staff, reviewer, category, notes…'
                : activeTab === 'invoices'
                  ? 'Search trader, reference, mineral…'
                  : 'Search current report…';

  const tableLoading = (overviewLoading || (invoiceDataLoading && activeTab === 'invoices' && canViewReportInvoices))
    && selected.rows.length === 0;

  /** Column key → formatted total shown in the table footer (null = no footer). */
  const footerTotals = useMemo(() => {
    if (selected.rows.length === 0) return null;
    const money = (v) => formatRwf(v, { maximumFractionDigits: 0 });
    if (activeTab === 'supply') {
      return { quantity: formatQty(selected.totalQuantity), total: money(selected.totalAmount) };
    }
    if (selected.kpiMode === 'expenses') return { amount: money(selected.totalAmount) };
    if (selected.kpiMode === 'invoices') {
      return canViewReportInvoices ? { billable: money(selected.totalAmount) } : { due: money(selected.totalAmount) };
    }
    if (selected.kpiMode === 'recovery-cases') {
      return {
        expected: money(selected.recoveryCaseStats.expected),
        outstanding: money(selected.recoveryCaseStats.outstanding),
      };
    }
    return null;
  }, [activeTab, selected, canViewReportInvoices]);

  const kpis = useMemo(() => {
    const n = (v) => Number(v || 0).toLocaleString();
    const money = (v) => formatRwf(v, { maximumFractionDigits: 0 });
    switch (selected.kpiMode) {
      case 'members':
        return [
          { label: 'Members shown', value: n(selected.rows.length), icon: 'users', accent: true },
          { label: 'Active', value: n(memberStats.active), icon: 'check', tone: 'success' },
          { label: 'Districts', value: n(memberStats.districts), icon: 'pin' },
          { label: 'Expired licenses', value: n(memberStats.expired), icon: 'alert', tone: memberStats.expired ? 'danger' : 'default' },
          { label: 'Expiring soon', value: n(memberStats.expiringSoon), icon: 'clock', tone: memberStats.expiringSoon ? 'warning' : 'default' },
        ];
      case 'expenses':
        return [
          { label: 'Total requested', value: money(selected.expenseStats.totalAmount), icon: 'wallet', accent: true },
          { label: 'Requests', value: n(selected.expenseStats.total), icon: 'receipt' },
          { label: 'Approved', value: n(selected.expenseStats.approved), icon: 'check', tone: 'success', hint: money(selected.expenseStats.approvedAmount) },
          { label: 'Pending', value: n(selected.expenseStats.pending), icon: 'clock', tone: 'warning' },
          { label: 'Rejected', value: n(selected.expenseStats.rejected), icon: 'close', tone: selected.expenseStats.rejected ? 'danger' : 'default' },
        ];
      case 'invoices':
        return [
          { label: canViewReportInvoices ? 'Billable' : 'Amount due', value: money(selected.invoiceStats.billableTotal), icon: 'file', accent: true },
          { label: canViewReportInvoices ? 'Traders' : 'Invoices', value: n(selected.invoiceStats.traders), icon: 'users' },
          { label: 'Collected', value: money(selected.invoiceStats.collected), icon: 'check', tone: 'success' },
          { label: 'Outstanding', value: money(selected.invoiceStats.outstanding), icon: 'wallet', tone: selected.invoiceStats.outstanding ? 'warning' : 'default' },
          { label: 'Overdue', value: n(selected.invoiceStats.overdueCount), icon: 'alert', tone: selected.invoiceStats.overdueCount ? 'danger' : 'default' },
        ];
      case 'supply':
        return [
          { label: 'Total quantity', value: `${formatQty(umusanzuReport.totalQuantity)} kg`, icon: 'truck', accent: true },
          { label: 'Deliveries', value: n(umusanzuReport.transactionCount), icon: 'list' },
          { label: 'Minerals', value: n(umusanzuReport.mineralCount), icon: 'grid' },
          { label: 'Contribution value', value: money(umusanzuReport.totalAmount), icon: 'wallet', tone: 'success' },
        ];
      case 'field-visits':
        return [
          { label: 'Visits', value: n(selected.fieldVisitStats.total), icon: 'pin', accent: true },
          { label: 'Mining sites', value: n(selected.fieldVisitStats.sites), icon: 'grid' },
          ...(activeTab === 'field-visits' ? [{ label: 'Geologists', value: n(selected.fieldVisitStats.geologists), icon: 'users' }] : []),
          { label: 'With GPS', value: n(selected.fieldVisitStats.withGps), icon: 'pin', tone: 'success' },
          { label: 'With PDF report', value: n(selected.fieldVisitStats.withPdf), icon: 'file' },
        ];
      case 'environmental-inspections':
        return [
          { label: 'Inspections', value: n(selected.envInspectionStats.total), icon: 'leaf', accent: true },
          { label: 'Mining sites', value: n(selected.envInspectionStats.sites), icon: 'grid' },
          ...(activeTab === 'environmental-inspections' ? [{ label: 'Environmentalists', value: n(selected.envInspectionStats.staff), icon: 'users' }] : []),
          { label: 'Locations', value: n(selected.envInspectionStats.villages), icon: 'pin' },
        ];
      case 'mining-incidents':
        return [
          { label: 'Incidents', value: n(selected.miningIncidentStats.total), icon: 'shield', accent: true },
          { label: 'Mining companies', value: n(selected.miningIncidentStats.sites), icon: 'grid' },
          ...(activeTab !== 'my-mining-incidents' ? [{ label: 'Mine engineers', value: n(selected.miningIncidentStats.engineers), icon: 'users' }] : []),
          { label: 'Persons injured', value: n(selected.miningIncidentStats.injured), icon: 'alert', tone: selected.miningIncidentStats.injured ? 'warning' : 'default' },
          { label: 'Fatalities', value: n(selected.miningIncidentStats.fatalities), icon: 'alert', tone: selected.miningIncidentStats.fatalities ? 'danger' : 'default' },
        ];
      case 'recovery-cases':
        return [
          { label: 'Cases', value: n(selected.recoveryCaseStats.total), icon: 'refresh', accent: true },
          { label: 'Mineral traders', value: n(selected.recoveryCaseStats.companies), icon: 'users' },
          ...(activeTab === 'recovery-cases' ? [{ label: 'Recovery officers', value: n(selected.recoveryCaseStats.officers), icon: 'users' }] : []),
          { label: 'Expected', value: money(selected.recoveryCaseStats.expected), icon: 'wallet' },
          { label: 'Outstanding', value: money(selected.recoveryCaseStats.outstanding), icon: 'alert', tone: selected.recoveryCaseStats.outstanding ? 'danger' : 'default' },
        ];
      default:
        return [];
    }
  }, [selected, memberStats, umusanzuReport, activeTab, canViewReportInvoices]);

  function badgeTone(col, row) {
    if (col.badgeKind === 'expense') return expenseStatusTone(row.statusRaw);
    if (col.badgeKind === 'invoice') return invoiceStatusTone(row.statusRaw);
    return memberStatusTone(row.statusRaw);
  }

  function renderCell(col, row) {
    const value = row[col.key];
    const text = value == null || value === '' ? '—' : String(value);
    if (col.isRowAction) {
      return row.hasPdf ? (
        <div className="flex justify-end gap-0.5">
          <IconButton icon="eye" label={`View report for ${row.site || 'visit'}`} onClick={() => openFieldVisitPdfViewer(row)} />
          <IconButton
            icon="download"
            label={`Download report for ${row.site || 'visit'}`}
            onClick={() => downloadFieldVisitPdf(row.visitId, row.reportFileName || 'geology-report.pdf')}
          />
        </div>
      ) : <span className="text-ink-faint">—</span>;
    }
    if (col.badge) return <Badge tone={badgeTone(col, row)} dot>{text}</Badge>;
    if (col.key === 'fatalities' && Number(value) > 0) return <span className="font-bold text-danger">{text}</span>;
    if (col.key === 'injured' && Number(value) > 0) return <span className="font-bold text-warning">{text}</span>;
    if (col.key === 'report' && row.hasPdf) {
      return (
        <span className="inline-flex max-w-[200px] items-center gap-1.5 text-primary" title={text}>
          <Icon name="file" className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{text}</span>
        </span>
      );
    }
    if (text === '—' || text === 'N/A') return <span className="text-ink-faint">{text}</span>;
    if (LONG_TEXT_KEYS.has(col.key)) {
      return <span className="block max-w-[260px] truncate" title={text}>{text}</span>;
    }
    return text;
  }

  const isSupply = activeTab === 'supply';
  const reportIcon = TAB_ICONS[activeTab] || 'chart';
  const titleKey = TITLE_KEYS.find((k) => selected.columns.some((c) => c.key === k)) || selected.columns[0]?.key;
  const badgeCol = selected.columns.find((c) => c.badge);
  const dateCol = selected.columns.find((c) => c.key === 'date' || c.key === 'month');
  const thClass = 'whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted';
  const selectClass = cx(inputBase, 'h-10 cursor-pointer px-3');

  return (
    <main
      className={cx(
        'tw w-full font-sans text-ink',
        // Embedded: fill the dashboard column under the top bar and scroll on its own.
        embedded ? 'min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5' : 'min-h-screen bg-canvas p-4 sm:p-7'
      )}
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="m-0 text-2xl font-bold tracking-tight text-ink-heading">Reports</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">
              Filter RMA records and export them to Excel or PDF. Prepared by{' '}
              <span className="font-semibold text-ink-heading">{preparerName}</span> · {formatRoleLabel(role)}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button type="button" className={btn('secondary')} onClick={() => exportCurrent('excel')} disabled={selected.rows.length === 0}>
              <Icon name="grid" /> Export Excel
            </button>
            {isSupply ? (
              <button
                type="button"
                className={btn('primary')}
                onClick={exportUmusanzuCertificate}
                disabled={exportingUmusanzu || !selectedMiningCompany}
                title={!selectedMiningCompany ? 'Select a mining company to download the certificate' : 'Download UMUSANZU certificate'}
              >
                {exportingUmusanzu ? <Spinner /> : <Icon name="download" />}
                {exportingUmusanzu ? 'Generating…' : 'UMUSANZU certificate'}
              </button>
            ) : (
              <button type="button" className={btn('primary')} onClick={() => exportCurrent('pdf')} disabled={selected.rows.length === 0}>
                <Icon name="download" /> Export PDF
              </button>
            )}
          </div>
        </header>

        {/* Report categories */}
        {tabs.length > 1 ? (
          <>
            {/* Phones: a dropdown instead of a sideways-scrolling strip */}
            <label className="flex flex-col gap-1.5 md:hidden">
              <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Report</span>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-primary">
                  <Icon name={TAB_ICONS[activeTab] || 'chart'} />
                </span>
                <select
                  value={activeTab}
                  onChange={(e) => onTabChange(e.target.value)}
                  className={cx(inputBase, 'h-11 cursor-pointer pl-10 pr-3 font-semibold')}
                >
                  {tabs.map((tab) => <option key={tab} value={tab}>{tabLabel(tab)}</option>)}
                </select>
              </div>
            </label>

            {/* Tablet / desktop: underline tabs that wrap instead of scrolling */}
            <nav className="hidden flex-wrap gap-x-1 border-b border-border md:flex" aria-label="Report categories">
              {tabs.map((tab) => {
                const active = activeTab === tab;
                return (
                  <button
                    type="button"
                    key={tab}
                    onClick={() => onTabChange(tab)}
                    aria-current={active ? 'page' : undefined}
                    title={tabLabel(tab)}
                    className={cx(
                      '-mb-px inline-flex cursor-pointer items-center gap-2 whitespace-nowrap border-0 border-b-2 border-solid bg-transparent px-3 pb-3 pt-2 text-sm font-semibold transition',
                      'focus:outline-none focus-visible:rounded-t-lg focus-visible:bg-primary-soft',
                      active
                        ? 'border-primary text-primary'
                        : 'border-transparent text-ink-muted hover:border-border-strong hover:text-ink-heading'
                    )}
                  >
                    <Icon name={TAB_ICONS[tab] || 'chart'} className={cx('h-4 w-4', active ? 'text-primary' : 'text-ink-faint')} />
                    {SHORT_TAB_LABELS[tab] || tabLabel(tab)}
                  </button>
                );
              })}
            </nav>
          </>
        ) : null}

        {exportError ? <Alert onDismiss={() => setExportError('')}>{exportError}</Alert> : null}

        {/* Filters */}
        <section className="rounded-rma-lg border border-border bg-surface p-4 shadow-rma sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="m-0 inline-flex items-center gap-2 text-sm font-bold text-ink-heading">
              <Icon name="filter" className="h-4 w-4 text-ink-muted" /> Filters
            </h3>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-primary hover:underline"
              >
                <Icon name="close" className="h-3.5 w-3.5" /> Clear filters
              </button>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {isSupply ? (
              <>
                <FilterField label="From">
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={selectClass} />
                </FilterField>
                <FilterField label="To">
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={selectClass} />
                </FilterField>
                <FilterField label="Mining company">
                  <select value={supplySellerId} onChange={(e) => { setSupplySellerId(e.target.value); setExportError(''); }} className={selectClass}>
                    <option value="">Select mining company…</option>
                    {miningCompanies.map((m) => <option key={m.id} value={m.id}>{m.companyName}</option>)}
                  </select>
                </FilterField>
                <FilterField label="Mineral trader">
                  <select value={supplyBuyerId} onChange={(e) => setSupplyBuyerId(e.target.value)} className={selectClass}>
                    <option value="">All traders</option>
                    {mineralTraders.map((m) => <option key={m.id} value={m.id}>{m.companyName}</option>)}
                  </select>
                </FilterField>
                <FilterField label="Mineral">
                  <select value={supplyMineralId} onChange={(e) => setSupplyMineralId(e.target.value)} className={selectClass}>
                    <option value="">All minerals</option>
                    {minerals.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </FilterField>
              </>
            ) : null}
            {usesMonthFilter(activeTab) ? (
              <FilterField label="Month">
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={selectClass} />
              </FilterField>
            ) : null}
            {activeTab === 'members' ? (
              <>
                <FilterField label="Status">
                  <select value={memberStatus} onChange={(e) => setMemberStatus(e.target.value)} className={selectClass}>
                    <option value="">All statuses</option>
                    {MEMBER_STATUSES.map((s) => <option key={s} value={s}>{normalizeMemberStatus(s)}</option>)}
                  </select>
                </FilterField>
                <FilterField label="District">
                  <select value={memberDistrict} onChange={(e) => setMemberDistrict(e.target.value)} className={selectClass}>
                    <option value="">All districts</option>
                    {districtOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </FilterField>
                <FilterField label="Role">
                  <select value={memberRole} onChange={(e) => setMemberRole(e.target.value)} className={selectClass}>
                    {MEMBER_ROLE_FILTERS.map((r) => <option key={r.value || 'all'} value={r.value}>{r.label}</option>)}
                  </select>
                </FilterField>
                <FilterField label="Mining category">
                  <select value={memberCategory} onChange={(e) => setMemberCategory(e.target.value)} className={selectClass}>
                    <option value="">All categories</option>
                    {MINING_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    <option value={MINING_CATEGORY_NOT_SET}>Not specified</option>
                  </select>
                </FilterField>
                <FilterField label="License">
                  <select value={memberLicenseFilter} onChange={(e) => setMemberLicenseFilter(e.target.value)} className={selectClass}>
                    <option value="">All licenses</option>
                    <option value="ATTENTION">Needs attention</option>
                    <option value="EXPIRED">Expired</option>
                    <option value="EXPIRING_SOON">Expiring soon (60 days)</option>
                    <option value="VALID">Valid</option>
                  </select>
                </FilterField>
              </>
            ) : null}
            {isExpenseTab(activeTab) ? (
              <>
                <FilterField label="Status">
                  <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
                    <option value="">All statuses</option>
                    {EXPENSE_STATUSES.map((s) => <option key={s} value={s}>{normalizeStatus(s)}</option>)}
                  </select>
                </FilterField>
                <FilterField label="Category">
                  <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
                    <option value="">All categories</option>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
                  </select>
                </FilterField>
              </>
            ) : null}
            {isFieldVisitTab(activeTab) ? (
              <FilterField label="Mining site">
                <select value={fieldVisitMemberId} onChange={(e) => setFieldVisitMemberId(e.target.value)} className={selectClass}>
                  <option value="">All sites</option>
                  {fieldVisitMemberOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {activeTab === 'field-visits' ? (
              <FilterField label="Geologist">
                <select value={fieldVisitGeologistId} onChange={(e) => setFieldVisitGeologistId(e.target.value)} className={selectClass}>
                  <option value="">All geologists</option>
                  {fieldVisitGeologistOptions.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {isEnvInspectionTab(activeTab) ? (
              <FilterField label="Mining site">
                <select value={envInspectionMemberId} onChange={(e) => setEnvInspectionMemberId(e.target.value)} className={selectClass}>
                  <option value="">All sites</option>
                  {envInspectionMemberOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {activeTab === 'environmental-inspections' ? (
              <FilterField label="Environmentalist">
                <select value={envInspectionStaffId} onChange={(e) => setEnvInspectionStaffId(e.target.value)} className={selectClass}>
                  <option value="">All environmentalists</option>
                  {envInspectionStaffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {isMiningIncidentTab(activeTab) ? (
              <FilterField label="Mining company">
                <select value={miningIncidentMemberId} onChange={(e) => setMiningIncidentMemberId(e.target.value)} className={selectClass}>
                  <option value="">All companies</option>
                  {miningIncidentMemberOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {(activeTab === 'mining-incidents' || activeTab === 'area-mining-incidents') ? (
              <FilterField label="Mine engineer">
                <select value={miningIncidentEngineerId} onChange={(e) => setMiningIncidentEngineerId(e.target.value)} className={selectClass}>
                  <option value="">All engineers</option>
                  {miningIncidentEngineerOptions.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {isRecoveryCaseTab(activeTab) ? (
              <FilterField label="Mineral trader">
                <select value={recoveryCaseMemberId} onChange={(e) => setRecoveryCaseMemberId(e.target.value)} className={selectClass}>
                  <option value="">All traders</option>
                  {recoveryCaseMemberOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            {activeTab === 'recovery-cases' ? (
              <FilterField label="Recovery officer">
                <select value={recoveryCaseOfficerId} onChange={(e) => setRecoveryCaseOfficerId(e.target.value)} className={selectClass}>
                  <option value="">All officers</option>
                  {recoveryCaseOfficerOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </FilterField>
            ) : null}
            <FilterField label="Search" className="sm:col-span-2 lg:col-span-2">
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-faint">
                  <Icon name="search" />
                </span>
                <input
                  type="search"
                  placeholder={searchPlaceholder}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={cx(inputBase, 'h-10 pl-9 pr-3')}
                />
              </div>
            </FilterField>
          </div>

          {activeTab === 'members' ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">Mining category</span>
              {MINING_CATEGORIES.map((c) => (
                <CategoryChip
                  key={c.value}
                  label={c.plural}
                  count={memberStats.categories[c.value]}
                  active={memberCategory === c.value}
                  onClick={() => setMemberCategory(memberCategory === c.value ? '' : c.value)}
                />
              ))}
              {memberStats.categories[MINING_CATEGORY_NOT_SET] > 0 ? (
                <CategoryChip
                  label="Category not set"
                  count={memberStats.categories[MINING_CATEGORY_NOT_SET]}
                  active={memberCategory === MINING_CATEGORY_NOT_SET}
                  onClick={() => setMemberCategory(memberCategory === MINING_CATEGORY_NOT_SET ? '' : MINING_CATEGORY_NOT_SET)}
                />
              ) : null}
            </div>
          ) : null}
        </section>

        {/* KPIs */}
        {kpis.length ? (
          <section className="grid grid-cols-2 gap-3 md:[grid-template-columns:repeat(auto-fit,minmax(180px,1fr))]" aria-label="Report summary">
            {kpis.map((k) => <KpiTile key={k.label} {...k} />)}
          </section>
        ) : null}

        {isSupply && !selectedMiningCompany ? (
          <Alert tone="info">Select a mining company to view its supply records and download the UMUSANZU certificate.</Alert>
        ) : null}

        {/* Report table */}
        <section className="overflow-hidden rounded-rma-lg border border-border bg-surface shadow-rma">
          <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                <Icon name={reportIcon} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="m-0 truncate text-base font-bold text-ink-heading">
                  {isSupply ? selectedMiningCompany?.companyName || 'UMUSANZU' : selected.title}
                </h3>
                <p className="m-0 truncate text-xs text-ink-muted">
                  {isSupply
                    ? `${formatPeriodLabel(dateFrom, dateTo)}${selectedMiningCompany?.tinNumber ? ` · TIN ${selectedMiningCompany.tinNumber}` : ''}`
                    : selected.subtitle}
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-ink-muted sm:self-auto">
              {overviewLoading || (invoiceDataLoading && activeTab === 'invoices') ? (
                <><Spinner className="h-3 w-3 border-border-strong border-t-primary" /> Loading…</>
              ) : (
                `${selected.rows.length.toLocaleString()} ${isSupply ? 'record' : 'row'}${selected.rows.length === 1 ? '' : 's'}`
              )}
            </span>
          </div>

          {tableLoading ? (
            <SkeletonRows rows={6} />
          ) : selected.rows.length === 0 ? (
            <EmptyState
              icon={isSupply && !selectedMiningCompany ? 'truck' : hasActiveFilters ? 'search' : reportIcon}
              title={
                isSupply
                  ? (selectedMiningCompany ? 'No supply records in this period' : 'No mining company selected')
                  : 'No records for these filters'
              }
              text={
                isSupply && !selectedMiningCompany
                  ? 'Choose a mining company in the filters above.'
                  : hasActiveFilters
                    ? 'Try a different search or clear the filters.'
                    : usesMonthFilter(activeTab) ? `Nothing recorded for ${monthLabel(month) || 'this period'}.` : 'Try another date range.'
              }
              action={hasActiveFilters ? (
                <button type="button" className={btn('secondary')} onClick={resetFilters}>Clear filters</button>
              ) : null}
            />
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border bg-canvas">
                      {selected.columns.map((col, i) => (
                        <th
                          key={col.key}
                          className={cx(
                            thClass,
                            NUMERIC_KEYS.has(col.key) || col.isRowAction ? 'text-right' : 'text-left',
                            i === 0 && 'pl-5',
                            i === selected.columns.length - 1 && 'pr-5'
                          )}
                        >
                          {col.label || <span className="sr-only">Actions</span>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selected.rows.map((row, idx) => (
                      <tr key={`report-row-${idx}`} className="border-b border-border transition-colors last:border-b-0 hover:bg-[#fbfaf8]">
                        {selected.columns.map((col, i) => (
                          <td
                            key={col.key}
                            className={cx(
                              'px-4 py-3 align-middle',
                              NUMERIC_KEYS.has(col.key) || col.isRowAction ? 'whitespace-nowrap text-right tabular-nums' : 'whitespace-nowrap',
                              MONO_KEYS.has(col.key) && 'font-mono text-xs',
                              col.key === titleKey ? 'font-semibold text-ink-heading' : 'text-ink',
                              i === 0 && 'pl-5',
                              i === selected.columns.length - 1 && 'pr-5'
                            )}
                          >
                            {renderCell(col, row)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {footerTotals ? (
                    <tfoot>
                      <tr className="border-t-2 border-border-strong bg-canvas">
                        {selected.columns.map((col, i) => (
                          <td
                            key={col.key}
                            className={cx(
                              'whitespace-nowrap px-4 py-3 font-bold text-ink-heading',
                              NUMERIC_KEYS.has(col.key) && 'text-right tabular-nums',
                              i === 0 && 'pl-5',
                              i === selected.columns.length - 1 && 'pr-5'
                            )}
                          >
                            {i === 0 ? (isSupply ? 'Period total' : 'Total') : footerTotals[col.key] || ''}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="m-0 list-none divide-y divide-border p-0 md:hidden">
                {selected.rows.map((row, idx) => {
                  const actionCol = selected.columns.find((c) => c.isRowAction);
                  const rest = selected.columns.filter(
                    (c) => c.key !== titleKey && c !== badgeCol && c !== dateCol && !c.isRowAction
                  );
                  return (
                    <li key={`report-card-${idx}`} className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="m-0 truncate font-semibold text-ink-heading">{String(row[titleKey] ?? '—')}</p>
                          {dateCol && dateCol.key !== titleKey ? (
                            <p className="m-0 text-xs text-ink-muted">{String(row[dateCol.key] ?? '—')}</p>
                          ) : null}
                        </div>
                        {badgeCol ? renderCell(badgeCol, row) : null}
                      </div>
                      {rest.length ? (
                        <dl className="m-0 mt-3 grid grid-cols-2 gap-x-3 gap-y-2 rounded-rma bg-canvas px-3 py-2.5 text-xs">
                          {rest.map((col) => (
                            <div key={col.key} className={cx('min-w-0', LONG_TEXT_KEYS.has(col.key) && 'col-span-2')}>
                              <dt className="text-ink-muted">{col.label}</dt>
                              <dd className={cx('m-0 break-words font-semibold text-ink-heading', MONO_KEYS.has(col.key) && 'font-mono')}>
                                {String(row[col.key] ?? '—')}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                      {actionCol && row.hasPdf ? (
                        <div className="mt-3 flex gap-2">
                          <button type="button" className={btn('secondary', 'sm', 'flex-1')} onClick={() => openFieldVisitPdfViewer(row)}>
                            <Icon name="eye" /> View report
                          </button>
                          <button
                            type="button"
                            className={btn('secondary', 'sm', 'flex-1')}
                            onClick={() => downloadFieldVisitPdf(row.visitId, row.reportFileName || 'geology-report.pdf')}
                          >
                            <Icon name="download" /> Download
                          </button>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {footerTotals ? (
                <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-t-2 border-border-strong bg-canvas px-4 py-3 text-sm md:hidden">
                  <span className="font-bold text-ink-heading">{isSupply ? 'Period total' : 'Total'}</span>
                  {selected.columns.filter((c) => footerTotals[c.key]).map((c) => (
                    <span key={c.key} className="text-ink-muted">
                      {c.label}: <span className="font-bold tabular-nums text-ink-heading">{footerTotals[c.key]}</span>
                    </span>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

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

/* ---------- presentation helpers ---------- */

const TAB_ICONS = {
  supply: 'truck',
  members: 'users',
  expenses: 'receipt',
  'my-expenses': 'receipt',
  invoices: 'file',
  'field-visits': 'pin',
  'my-field-visits': 'pin',
  'environmental-inspections': 'leaf',
  'my-environmental-inspections': 'leaf',
  'mining-incidents': 'shield',
  'area-mining-incidents': 'shield',
  'my-mining-incidents': 'shield',
  'recovery-cases': 'refresh',
  'my-recovery-cases': 'refresh',
};

/** Compact labels for the tab bar (full name stays in the tooltip, dropdown and exports). */
const SHORT_TAB_LABELS = {
  'environmental-inspections': 'Environment',
  'my-environmental-inspections': 'My inspections',
  'mining-incidents': 'Incidents',
  'area-mining-incidents': 'Area incidents',
  'my-mining-incidents': 'My incidents',
  'recovery-cases': 'Recovery',
  'my-recovery-cases': 'My recovery cases',
};

/** Columns shown right-aligned with tabular numbers. */
const NUMERIC_KEYS = new Set([
  'quantity', 'unitPrice', 'total', 'billable', 'balance', 'due', 'paid', 'amount',
  'expected', 'recovered', 'outstanding', 'transactions', 'injured', 'fatalities',
]);

/** Free-text columns: truncated in the table (full text on hover). */
const LONG_TEXT_KEYS = new Set([
  'notes', 'feedback', 'summary', 'location', 'injuredNames', 'deceasedNames', 'minerals', 'email', 'roles',
]);

const MONO_KEYS = new Set(['tin', 'reference', 'miningLicense', 'traderLicense', 'coordinates']);

/** First of these present in the columns is the row's headline (bold in table, title on mobile cards). */
const TITLE_KEYS = ['company', 'trader', 'site', 'staff', 'reference', 'month'];

function FilterField({ label, children, className = '' }) {
  return (
    <label className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <span className="text-xs font-semibold text-ink-muted">{label}</span>
      {children}
    </label>
  );
}

function CategoryChip({ label, count, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cx(
        'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition',
        active ? 'border-primary bg-primary text-white' : 'border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink-heading'
      )}
    >
      {label}
      <span className={cx('rounded-full px-1.5 text-[10px] tabular-nums', active ? 'bg-white/20' : 'bg-canvas')}>
        {Number(count || 0).toLocaleString()}
      </span>
    </button>
  );
}

function KpiTile({ label, value, hint, icon, tone = 'default', accent = false }) {
  if (accent) {
    return (
      <div className="col-span-2 flex items-center gap-3 rounded-rma bg-gradient-to-br from-primary to-primary-hover p-4 text-white shadow-rma-md md:col-span-1">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15">
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="m-0 text-xs font-semibold uppercase tracking-wide text-white/75">{label}</p>
          <p className="m-0 mt-0.5 truncate text-lg font-bold tabular-nums">{value}</p>
          {hint ? <p className="m-0 truncate text-xs text-white/75">{hint}</p> : null}
        </div>
      </div>
    );
  }
  const tones = {
    default: { value: 'text-ink-heading', icon: 'bg-canvas text-ink-muted' },
    success: { value: 'text-success', icon: 'bg-success-bg text-success' },
    warning: { value: 'text-warning', icon: 'bg-warning-bg text-warning' },
    danger: { value: 'text-danger', icon: 'bg-danger-bg text-danger' },
  }[tone];
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-rma border border-border bg-surface p-4 shadow-rma">
      <span className={cx('hidden h-10 w-10 shrink-0 place-items-center rounded-xl sm:grid', tones.icon)}>
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <p className="m-0 truncate text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
        <p className={cx('m-0 mt-0.5 truncate text-lg font-bold tabular-nums', tones.value)}>{value}</p>
        {hint ? <p className="m-0 truncate text-xs text-ink-muted">{hint}</p> : null}
      </div>
    </div>
  );
}
