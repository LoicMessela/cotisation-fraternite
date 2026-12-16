import { describe, expect, it } from 'vitest';
import {
  ALL_BUREAU_ROLES,
  DEFAULT_ELIGIBLE_ADMIN_ROLES,
  getEligibleBureauMembers,
  getPermissions,
  isBureauRole,
} from '../src/domain/permissions';
import type { Member, MemberRole } from '../src/domain/types';

function makeMember(
  id: string,
  fullName: string,
  role: MemberRole,
  isActive = true
): Member {
  return {
    id,
    fullName,
    phone: '',
    role,
    rotationOrder: 1,
    isActive,
    contributionType: 'full',
    shareAmountCents: null,
    shareGroup: '',
    createdAt: '2026-01-01T00:00:00Z',
  };
}

describe('permissions', () => {
  it('denies all operational and governance permissions for member access level', () => {
    const p = getPermissions('member');
    expect(p.isAnyAdmin).toBe(false);
    expect(p.canManageMeetings).toBe(false);
    expect(p.canManageSolidarity).toBe(false);
    expect(p.canManageLoans).toBe(false);
    expect(p.canExportBackup).toBe(false);

    expect(p.isSuperAdmin).toBe(false);
    expect(p.canManageBureau).toBe(false);
    expect(p.canManageSeasonRules).toBe(false);
    expect(p.canManageMemberLimit).toBe(false);
    expect(p.canAddEditMembers).toBe(false);
    expect(p.canHardDelete).toBe(false);
    expect(p.canManagePins).toBe(false);
    expect(p.canResetData).toBe(false);
  });

  it('grants operational permissions only for bureau_admin access level', () => {
    const p = getPermissions('bureau_admin');
    expect(p.isAnyAdmin).toBe(true);
    expect(p.canManageMeetings).toBe(true);
    expect(p.canManageSolidarity).toBe(true);
    expect(p.canManageLoans).toBe(true);
    expect(p.canExportBackup).toBe(false);

    expect(p.isSuperAdmin).toBe(false);
    expect(p.canManageBureau).toBe(false);
    expect(p.canManageSeasonRules).toBe(false);
    expect(p.canManageMemberLimit).toBe(false);
    expect(p.canAddEditMembers).toBe(false);
    expect(p.canHardDelete).toBe(false);
    expect(p.canManagePins).toBe(false);
    expect(p.canResetData).toBe(false);
  });

  it('grants all operational and governance permissions for super_admin access level', () => {
    const p = getPermissions('super_admin');
    expect(p.isAnyAdmin).toBe(true);
    expect(p.canManageMeetings).toBe(true);
    expect(p.canManageSolidarity).toBe(true);
    expect(p.canManageLoans).toBe(true);
    expect(p.canExportBackup).toBe(true);

    expect(p.isSuperAdmin).toBe(true);
    expect(p.canManageBureau).toBe(true);
    expect(p.canManageSeasonRules).toBe(true);
    expect(p.canManageMemberLimit).toBe(true);
    expect(p.canAddEditMembers).toBe(true);
    expect(p.canHardDelete).toBe(true);
    expect(p.canManagePins).toBe(true);
    expect(p.canResetData).toBe(true);
  });

  it('recognizes all 7 bureau roles via isBureauRole and excludes regular members', () => {
    expect(ALL_BUREAU_ROLES).toHaveLength(7);
    for (const role of ALL_BUREAU_ROLES) {
      expect(isBureauRole(role)).toBe(true);
    }
    expect(isBureauRole('member')).toBe(false);
    expect(isBureauRole(null)).toBe(false);
    expect(isBureauRole(undefined)).toBe(false);
  });

  it('filters and sorts eligible bureau members according to seasonal role toggles', () => {
    const members: Member[] = [
      makeMember('m_1', 'Zoe Member', 'member'),
      makeMember('m_2', 'Cedric Sec', 'secretary'),
      makeMember('m_3', 'Beatrice Treas', 'treasurer'),
      makeMember('m_4', 'Alain Pres', 'president'),
      makeMember('m_5', 'Diane DeputyTreas', 'deputy_treasurer'),
      makeMember('m_6', 'Eric Auditor', 'auditor'),
      makeMember('m_7', 'Inactive Pres', 'president', false),
    ];

    // Default eligible roles: president, treasurer, secretary
    const defaultEligible = getEligibleBureauMembers(
      members,
      DEFAULT_ELIGIBLE_ADMIN_ROLES
    );
    expect(defaultEligible.map((m) => m.id)).toEqual(['m_4', 'm_3', 'm_2']);

    // Enable deputy_treasurer and auditor for the season
    const expandedEligible = getEligibleBureauMembers(members, [
      ...DEFAULT_ELIGIBLE_ADMIN_ROLES,
      'deputy_treasurer',
      'auditor',
    ]);
    expect(expandedEligible.map((m) => m.id)).toEqual([
      'm_4',
      'm_3',
      'm_5',
      'm_2',
      'm_6',
    ]);

    // Disable treasurer for the season
    const reducedEligible = getEligibleBureauMembers(members, [
      'president',
      'secretary',
    ]);
    expect(reducedEligible.map((m) => m.id)).toEqual(['m_4', 'm_2']);
  });
});
