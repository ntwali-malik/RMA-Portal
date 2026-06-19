/** @param {{ roles?: string[], memberType?: string } | null | undefined} member */
export function memberRoles(member) {
  if (Array.isArray(member?.roles) && member.roles.length > 0) {
    return member.roles;
  }
  if (member?.memberType) {
    return [member.memberType];
  }
  return [];
}

/** @param {{ roles?: string[], memberType?: string } | null | undefined} member @param {string} role */
export function memberHasRole(member, role) {
  return memberRoles(member).includes(role);
}

/** Member types that Operation Manager portal users may edit or delete. */
export const OPMGR_MUTABLE_MEMBER_ROLE = 'MINING_COMPANY';

/** @param {{ roles?: string[], memberType?: string } | null | undefined} member */
export function canOperationManagerMutateMember(member) {
  return memberHasRole(member, OPMGR_MUTABLE_MEMBER_ROLE);
}

/** @param {{ roles?: string[], memberType?: string } | null | undefined} member */
export function formatMemberRoles(member) {
  return memberRoles(member)
    .map((r) =>
      String(r)
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    )
    .join(', ');
}
