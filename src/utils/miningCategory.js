/** Mining company categories (backend enum {@code MiningCategory}). */
export const MINING_CATEGORIES = [
  { value: 'COOPERATIVE', label: 'Cooperative', plural: 'Cooperatives', description: 'Mining cooperative' },
  { value: 'EXPLORATION', label: 'Exploration', plural: 'Exploration', description: 'Exploration licence holder' },
];

/** Filter value for mining companies with no category on file. */
export const MINING_CATEGORY_NOT_SET = 'NOT_SET';

export function miningCategoryLabel(value) {
  const hit = MINING_CATEGORIES.find((c) => c.value === String(value || '').toUpperCase());
  return hit ? hit.label : 'Not specified';
}

/** Category of a mining company member, NOT_SET when missing, or null when not a mining company. */
export function memberMiningCategory(member) {
  const roles = Array.isArray(member?.roles) ? member.roles : [];
  if (!roles.includes('MINING_COMPANY')) return null;
  const value = String(member?.miningCategory || '').toUpperCase();
  return MINING_CATEGORIES.some((c) => c.value === value) ? value : MINING_CATEGORY_NOT_SET;
}

export function miningCategoryBadgeClass(value) {
  switch (value) {
    case 'COOPERATIVE':
      return 'mining-category-badge mining-category-badge--cooperative';
    case 'EXPLORATION':
      return 'mining-category-badge mining-category-badge--exploration';
    default:
      return 'mining-category-badge mining-category-badge--missing';
  }
}

/** Counts of mining companies per category (including NOT_SET). */
export function countMiningCategories(members) {
  const counts = { [MINING_CATEGORY_NOT_SET]: 0 };
  MINING_CATEGORIES.forEach((c) => { counts[c.value] = 0; });
  (Array.isArray(members) ? members : []).forEach((m) => {
    const cat = memberMiningCategory(m);
    if (cat) counts[cat] += 1;
  });
  return counts;
}
