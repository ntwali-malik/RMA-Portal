import { formatLocationPath } from '../services/locationService';

export const INCIDENT_TYPES = [
  { value: 'COLLAPSE', label: 'Ground collapse / cave-in' },
  { value: 'EQUIPMENT_FAILURE', label: 'Equipment failure' },
  { value: 'FIRE', label: 'Fire' },
  { value: 'FALL', label: 'Fall from height' },
  { value: 'EXPLOSION', label: 'Explosion / blasting incident' },
  { value: 'GAS_LEAK', label: 'Gas leak / poor ventilation' },
  { value: 'VEHICLE', label: 'Vehicle / haulage incident' },
  { value: 'ELECTRICAL', label: 'Electrical incident' },
  { value: 'FLOODING', label: 'Flooding / water ingress' },
  { value: 'THEFT', label: 'Theft' },
  { value: 'OTHER', label: 'Other operational incident' },
];

export const SEVERITY_LEVELS = [
  { value: 'MINOR', label: 'Minor' },
  { value: 'MODERATE', label: 'Moderate' },
  { value: 'MAJOR', label: 'Major' },
  { value: 'FATAL', label: 'Fatal' },
];

export const SHIFT_OPTIONS = [
  { value: '', label: 'Not specified' },
  { value: 'DAY', label: 'Day shift' },
  { value: 'NIGHT', label: 'Night shift' },
  { value: 'OTHER', label: 'Other' },
];

export const INVESTIGATION_STATUS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In progress' },
  { value: 'CLOSED', label: 'Closed' },
];

function findOption(options, value) {
  if (!value) return null;
  const normalized = String(value).trim();
  return options.find((o) => o.value === normalized || o.label === normalized) || null;
}

export function incidentTypeLabel(value) {
  return findOption(INCIDENT_TYPES, value)?.label || String(value || '—').replace(/_/g, ' ');
}

export function severityLabel(value) {
  return findOption(SEVERITY_LEVELS, value)?.label || String(value || '—').replace(/_/g, ' ');
}

export function shiftLabel(value) {
  if (!value) return '—';
  return findOption(SHIFT_OPTIONS, value)?.label || String(value).replace(/_/g, ' ');
}

export function investigationStatusLabel(value) {
  return findOption(INVESTIGATION_STATUS, value)?.label || String(value || '—').replace(/_/g, ' ');
}

export function severityClass(value) {
  const s = String(value || '').toUpperCase();
  if (s === 'FATAL') return 'incident-severity incident-severity--fatal';
  if (s === 'MAJOR') return 'incident-severity incident-severity--major';
  if (s === 'MODERATE') return 'incident-severity incident-severity--moderate';
  if (s === 'MINOR') return 'incident-severity incident-severity--minor';
  return 'incident-severity';
}

export function investigationStatusClass(value) {
  const s = String(value || '').toUpperCase();
  if (s === 'CLOSED') return 'incident-status incident-status--closed';
  if (s === 'IN_PROGRESS') return 'incident-status incident-status--progress';
  if (s === 'OPEN') return 'incident-status incident-status--open';
  return 'incident-status';
}

/** Full Rwanda admin path for display (district → village). */
export function formatMiningIncidentLocation(row) {
  return formatLocationPath([row?.district, row?.sector, row?.cell, row?.village]) || '—';
}

/** Normalize newline- or comma-separated person names for tables and exports. */
export function formatPersonNamesList(text) {
  if (!text || !String(text).trim()) return '—';
  return String(text)
    .split(/\n|,/)
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
}

export function countPersonNames(text) {
  if (!text || !String(text).trim()) return 0;
  return String(text)
    .split(/\n|,/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}
