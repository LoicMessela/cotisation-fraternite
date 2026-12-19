import type { AccessLevel, Member, MemberRole } from './types';

export const ALL_BUREAU_ROLES: MemberRole[] = [
  'president',
  'deputy_president',
  'treasurer',
  'deputy_treasurer',
  'secretary',
  'deputy_secretary',
  'auditor',
];

export const DEFAULT_ELIGIBLE_ADMIN_ROLES: MemberRole[] = [
  'president',
  'treasurer',
  'secretary',
];

export interface Permissions {
  // Operational (Bureau Admin + Super Admin)
  canManageMeetings: boolean;
  canManageSolidarity: boolean;
  canManageLoans: boolean;
  canExportBackup: boolean;
  isAnyAdmin: boolean;

  // Governance (Super Admin ONLY)
  isSuperAdmin: boolean;
  canManageBureau: boolean;
  canManageSeasonRules: boolean;
  canManageMemberLimit: boolean;
  canAddEditMembers: boolean;
  canHardDelete: boolean;
  canManagePins: boolean;
  canResetData: boolean;
}

export function getPermissions(accessLevel: AccessLevel): Permissions {
  const isSuperAdmin = accessLevel === 'super_admin';
  const isAnyAdmin = accessLevel === 'bureau_admin' || isSuperAdmin;

  return {
    canManageMeetings: isAnyAdmin,
    canManageSolidarity: isAnyAdmin,
    canManageLoans: isAnyAdmin,
    canExportBackup: isSuperAdmin,
    isAnyAdmin,

    isSuperAdmin,
    canManageBureau: isSuperAdmin,
    canManageSeasonRules: isSuperAdmin,
    canManageMemberLimit: isSuperAdmin,
    canAddEditMembers: isSuperAdmin,
    canHardDelete: isSuperAdmin,
    canManagePins: isSuperAdmin,
    canResetData: isSuperAdmin,
  };
}

export function isBureauRole(role?: MemberRole | null): boolean {
  if (!role) return false;
  return ALL_BUREAU_ROLES.includes(role);
}

const ROLE_ORDER = new Map<MemberRole, number>(
  ALL_BUREAU_ROLES.map((role, index) => [role, index])
);

export function getEligibleBureauMembers(
  members: Member[],
  eligibleAdminRoles: MemberRole[]
): Member[] {
  const allowed = new Set<MemberRole>(eligibleAdminRoles);
  return members
    .filter((m) => m.isActive && allowed.has(m.role))
    .sort((a, b) => {
      const orderA = ROLE_ORDER.get(a.role) ?? 999;
      const orderB = ROLE_ORDER.get(b.role) ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.fullName.localeCompare(b.fullName);
    });
}
