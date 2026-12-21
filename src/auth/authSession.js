import { getStoredToken, getStoredUserRole, setStoredUserRole } from './authStorage';
import { canOperationManagerMutateMember } from '../utils/memberRoles';
import { staffFunctionFromApi } from '../utils/staffFunctions';

function decodeBase64Url(input) {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    return atob(padded);
  } catch {
    return null;
  }
}

export function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }
  const raw = decodeBase64Url(parts[1]);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function normalizeRole(role) {
  if (role == null) {
    return null;
  }
  const raw = String(role).trim().toUpperCase();
  if (!raw) {
    return null;
  }
  return raw.startsWith('ROLE_') ? raw.slice(5) : raw;
}

function roleFromJwtPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const direct = normalizeRole(payload.role);
  if (direct) {
    return direct;
  }
  const authorities = payload.authorities || payload.roles;
  if (Array.isArray(authorities)) {
    for (const entry of authorities) {
      const parsed = normalizeRole(entry);
      if (parsed) {
        return parsed;
      }
    }
  }
  return null;
}

/** Prefer cached profile role, then JWT claims. */
export function getCurrentRole() {
  const cached = normalizeRole(getStoredUserRole());
  if (cached) {
    return cached;
  }
  return roleFromJwtPayload(parseJwtPayload(getStoredToken()));
}

/** Keep cached role aligned with the authenticated profile. */
export function syncRoleFromUser(user) {
  const next = normalizeRole(user?.role);
  if (next) {
    setStoredUserRole(next);
    return next;
  }
  return getCurrentRole();
}

export function hasRoleFor(role, ...roles) {
  const currentRole = normalizeRole(role);
  if (!currentRole) {
    return false;
  }
  // ADMIN is super-user on the frontend.
  if (currentRole === 'ADMIN') {
    return true;
  }
  return roles.some((allowed) => String(allowed || '').toUpperCase() === currentRole);
}

/** True when the portal role is ADMIN (full access to finance and operations tools). */
export function isAdminRole(role) {
  return normalizeRole(role) === 'ADMIN';
}

/** Report register tabs on the Reports page (field work + finance). */
export const FULL_REPORT_TABS = [
  'supply',
  'members',
  'expenses',
  'invoices',
  'field-visits',
  'environmental-inspections',
  'mining-incidents',
  'recovery-cases',
];

/** Admin can open every portal page, including staff field-work and reporting registers. */
export function hasFullPortalAccessFor(role) {
  return isAdminRole(role);
}

export function hasRole(...roles) {
  return hasRoleFor(getCurrentRole(), ...roles);
}

/** Full member catalog management (create and all edits). */
export function canManageMembersFor(role) {
  return hasRoleFor(role, 'ADMIN');
}

/** Register new members (Admin and Operation Manager). */
export function canCreateMembersFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR');
}

export function canManageMembers() {
  return canManageMembersFor(getCurrentRole());
}

export function canCreateMembers() {
  return canCreateMembersFor(getCurrentRole());
}

/** View members and minerals catalog pages. */
export function canViewMembersFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR');
}

export function canViewMembers() {
  return canViewMembersFor(getCurrentRole());
}

/** @param {string | null | undefined} role @param {{ roles?: string[], memberType?: string } | null | undefined} member */
export function canMutateMemberFor(role, member) {
  if (hasRoleFor(role, 'ADMIN')) {
    return true;
  }
  if (hasRoleFor(role, 'OPMGR') && canOperationManagerMutateMember(member)) {
    return true;
  }
  return false;
}

export function canMutateMember(member) {
  return canMutateMemberFor(getCurrentRole(), member);
}

/** Portal user accounts (same access as members catalog). */
export function canManageUsersFor(role) {
  return hasRoleFor(role, 'ADMIN');
}

export function canManageUsers() {
  return canManageUsersFor(getCurrentRole());
}

/** View RMA contribution history (read-only roles included). */
export function canViewMineralTransactionsFor(role, user) {
  if (hasRoleFor(role, 'ADMIN', 'FINANCE', 'MTRADER', 'EXSEC', 'OPMGR', 'CHAIRMAN')) return true;
  return isRecoveryOfficerStaffUser(user);
}

export function canViewMineralTransactions() {
  return canViewMineralTransactionsFor(getCurrentRole(), null);
}

/** Record and edit mineral contributions (buyer batches, seller lines). */
export function canManageMineralTransactionsFor(role, user) {
  if (hasRoleFor(role, 'ADMIN', 'MTRADER', 'OPMGR')) return true;
  return isRecoveryOfficerStaffUser(user, role);
}

/** Show the New record tab and contribution form (includes recovery officers). */
export function canRecordMineralContributionsFor(role, user) {
  return canManageMineralTransactionsFor(role, user);
}

export function canManageMineralTransactions() {
  const payload = parseJwtPayload(getStoredToken());
  const user = payload
    ? { role: getCurrentRole(), staffFunction: payload.staffFunction }
    : null;
  return canManageMineralTransactionsFor(getCurrentRole(), user);
}

/** Vouchers API is ADMIN-only (same access level as members and minerals). */
export function canAccessVouchersFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR');
}

export function canAccessVouchers() {
  return canAccessVouchersFor(getCurrentRole());
}

export function canManageExpensesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'OPMGR');
}

/** Expense list and dashboard metrics scoped to the logged-in submitter only. */
export function viewsOwnExpensesOnlyFor(role) {
  return hasRoleFor(role, 'STAFF', 'OPMGR');
}

export function canManageExpenses() {
  return canManageExpensesFor(getCurrentRole());
}

/** Payroll roster and salary line-item employees (Finance + Admin). */
export function canManageEmployeesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE');
}

export function canManageEmployees() {
  return canManageEmployeesFor(getCurrentRole());
}

/** Petty cash wallet, top-ups, and disbursement recording. */
export function canManagePettyCashFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE');
}

export function canManagePettyCash() {
  return canManagePettyCashFor(getCurrentRole());
}

/** Monthly trader invoices (matches backend InvoiceController). */
export function canManageInvoicesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE');
}

export function canManageInvoices() {
  return canManageInvoicesFor(getCurrentRole());
}

/** Fixed monthly contribution fee register for mineral traders (Finance + Admin). */
export function canManageTraderMonthlyContributionFeesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE');
}

export function canManageTraderMonthlyContributionFees() {
  return canManageTraderMonthlyContributionFeesFor(getCurrentRole());
}

/** Mineral trader portal: view own issued invoices and submit payments. */
export function canViewOwnInvoicesFor(role) {
  // Trader-only — do not use hasRoleFor (ADMIN bypass would show UI the /my API rejects).
  return normalizeRole(role) === 'MTRADER';
}

export function canViewOwnInvoices() {
  return canViewOwnInvoicesFor(getCurrentRole());
}

/** Operational and financial reporting views. */
export function canAccessReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN', 'STAFF', 'MTRADER', 'OPMGR');
}

/** Read invoice data inside Reports (no invoice management UI). */
export function canViewReportInvoicesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'FINANCE', 'EXSEC', 'CHAIRMAN');
}

/** Load members/minerals catalog into the shared overview for report tabs. */
export function canLoadReportCatalogFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN');
}

export function canAccessReports() {
  return canAccessReportsFor(getCurrentRole());
}

/** Logged-in portal user is a mineral trader (MTRADER role). */
export function isMineralTraderUser() {
  return getCurrentRole() === 'MTRADER';
}

/** RMA field staff with geologist function. */
export function isGeologistStaffUser(user) {
  if (!user) return false;
  if (normalizeRole(user.role) !== 'STAFF') return false;
  return staffFunctionFromApi(user.staffFunction) === 'GEOLOGIST';
}

/** RMA field staff with environmentalist function. */
export function isEnvironmentalistStaffUser(user) {
  if (!user) return false;
  if (normalizeRole(user.role) !== 'STAFF') return false;
  return staffFunctionFromApi(user.staffFunction) === 'ENVIRONMENTALIST';
}

/** RMA field staff with environmental coordinator function. */
export function isEnvironmentalCoordinatorStaffUser(user) {
  if (!user) return false;
  if (normalizeRole(user.role) !== 'STAFF') return false;
  return staffFunctionFromApi(user.staffFunction) === 'ENVIRONMENTAL_COORDINATOR';
}

/** RMA field staff with mine engineer function. */
export function isMineEngineerStaffUser(user) {
  if (!user) return false;
  if (normalizeRole(user.role) !== 'STAFF') return false;
  return staffFunctionFromApi(user.staffFunction) === 'MINE_ENGINEER';
}

/** Staff who may add and edit any member (Mine Engineers and Recovery Officers). Delete stays with Admin / Operation Manager. */
export function isMemberEditorStaffUser(user) {
  return isMineEngineerStaffUser(user) || isRecoveryOfficerStaffUser(user);
}

/** RMA field staff with recovery officer function. */
export function isRecoveryOfficerStaffUser(user, roleHint) {
  if (!user && !roleHint) return false;
  const role = normalizeRole(user?.role ?? roleHint);
  if (role !== 'STAFF') return false;
  const fn = user?.staffFunction ?? user?.staff_function;
  if (!fn) return false;
  return staffFunctionFromApi(fn) === 'RECOVERY_OFFICER';
}

/**
 * Open the field-visits page / API (includes report viewers who only need the register).
 * Submit rights are separate — see {@link canRecordFieldVisitsFor}.
 */
export function canAccessFieldVisitsFor(role, user) {
  if (canViewFieldVisitReportsFor(role)) return true;
  return isGeologistStaffUser(user);
}

/** Submit / revise geology field visits (not executive read-only roles). */
export function canRecordFieldVisitsFor(role, user) {
  if (hasFullPortalAccessFor(role) || normalizeRole(role) === 'OPMGR') return true;
  return isGeologistStaffUser(user);
}

/**
 * Open environmental inspections (includes report viewers).
 * Submit rights are separate — see {@link canRecordEnvironmentalInspectionsFor}.
 */
export function canAccessEnvironmentalInspectionsFor(role, user) {
  if (canViewEnvironmentalInspectionReportsFor(role, user)) return true;
  return isEnvironmentalistStaffUser(user);
}

/** Submit / revise environmental inspections. */
export function canRecordEnvironmentalInspectionsFor(role, user) {
  if (hasFullPortalAccessFor(role) || normalizeRole(role) === 'OPMGR') return true;
  return isEnvironmentalistStaffUser(user);
}

/**
 * Open mining incidents (includes report viewers).
 * Submit rights are separate — see {@link canRecordMiningIncidentsFor}.
 * Geologists use Reports → Area mining incidents for area-scoped read access.
 */
export function canAccessMiningIncidentsFor(role, user) {
  if (canViewMiningIncidentReportsFor(role)) return true;
  return isMineEngineerStaffUser(user);
}

/** Submit / revise mining incidents. */
export function canRecordMiningIncidentsFor(role, user) {
  if (hasFullPortalAccessFor(role) || normalizeRole(role) === 'OPMGR') return true;
  return isMineEngineerStaffUser(user);
}

/** Read mining incidents in the staff member's assigned province and district (geologists — view only). */
export function canViewAreaMiningIncidentsFor(role, user) {
  const normalizedRole = normalizeRole(role);
  if (hasFullPortalAccessFor(normalizedRole) || normalizedRole === 'OPMGR' || normalizedRole === 'EXSEC' || normalizedRole === 'CHAIRMAN') {
    return true;
  }
  return isGeologistStaffUser(user);
}

/** Field visit register in Reports (all staff visits). */
export function canViewFieldVisitReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN');
}

/** Environmental inspection register in Reports (all staff inspections). */
export function canViewEnvironmentalInspectionReportsFor(role, user) {
  if (hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN')) return true;
  return isEnvironmentalCoordinatorStaffUser(user);
}

/** Mining incident register in Reports (all staff incidents). */
export function canViewMiningIncidentReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN');
}

/**
 * Open recovery cases (includes finance / executive report viewers).
 * Submit rights are separate — see {@link canRecordRecoveryCasesFor}.
 */
export function canAccessRecoveryCasesFor(role, user) {
  if (canViewRecoveryCaseReportsFor(role)) return true;
  return isRecoveryOfficerStaffUser(user);
}

/** Submit / revise recovery cases. */
export function canRecordRecoveryCasesFor(role, user) {
  if (hasFullPortalAccessFor(role) || normalizeRole(role) === 'OPMGR') return true;
  return isRecoveryOfficerStaffUser(user);
}

/** Recovery case register in Reports (all staff cases). */
export function canViewRecoveryCaseReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'FINANCE', 'CHAIRMAN');
}

/** Submit and manage own weekly activity reports (all staff). */
export function canAccessWeeklyReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'STAFF');
}

/** Review all staff weekly reports (executive / operations oversight). */
export function canViewAllWeeklyReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'EXSEC', 'CHAIRMAN');
}

/** Submit and manage own travel clearance requests (all staff). */
export function canAccessTravelClearanceFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'STAFF');
}

/** Review travel clearance requests — Executive Secretary only (ADMIN retains system access). */
export function canReviewTravelClearancesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'EXSEC');
}

/** Submit and manage own leave clearance requests (all staff). */
export function canAccessLeaveClearanceFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR', 'STAFF');
}

/** Review leave clearance requests — Executive Secretary only (ADMIN retains system access). */
export function canReviewLeaveClearancesFor(role) {
  return hasRoleFor(role, 'ADMIN', 'EXSEC');
}

/** Approve or return staff-submitted field reports (operations oversight). */
export function canReviewStaffReportsFor(role) {
  return hasRoleFor(role, 'ADMIN', 'OPMGR');
}
