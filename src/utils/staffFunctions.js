export const STAFF_FUNCTIONS = [
  { value: 'GEOLOGIST', label: 'Geologist' },
  { value: 'ENVIRONMENTALIST', label: 'Environmentalist' },
  { value: 'MINE_ENGINEER', label: 'Mine Engineer' },
  { value: 'RECOVERY_OFFICER', label: 'Recovery Officer' },
  { value: 'ENVIRONMENTAL_COORDINATOR', label: 'Environmental Coordinator' },
];

function findStaffFunction(value) {
  if (value && typeof value === 'object') {
    return findStaffFunction(value.displayName || value.name || value.value);
  }
  if (!value) return null;
  const normalized = String(value).trim();
  const lower = normalized.toLowerCase();
  return (
    STAFF_FUNCTIONS.find(
      (f) =>
        f.value === normalized
        || f.value.toLowerCase() === lower
        || f.label === normalized
        || f.label.toLowerCase() === lower
    ) || null
  );
}

/** API serializes StaffFunction using display labels, not enum constant names. */
export function staffFunctionToApi(value) {
  const hit = findStaffFunction(value);
  if (hit) return hit.label;
  if (!value) return undefined;
  return String(value).trim().replace(/_/g, ' ');
}

/** Normalize API values (label or enum name) for form state. */
export function staffFunctionFromApi(value) {
  const hit = findStaffFunction(value);
  return hit?.value || '';
}

export function staffFunctionLabel(value) {
  const hit = findStaffFunction(value);
  return hit?.label || (value ? String(value).replace(/_/g, ' ') : '');
}
