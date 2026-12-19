'use client';

import React, { useMemo, useState } from 'react';
import { ChevronRight, PlusCircle } from 'lucide-react';
import {
  Card,
  ModalSheet,
  ReadOnlyBanner,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import {
  ALL_BUREAU_ROLES,
  getEligibleBureauMembers,
} from '@/domain/permissions';
import type { MemberRole } from '@/domain/types';

export default function BureauPage() {
  const {
    settings,
    t,
    members,
    permissions,
    toggleEligibleAdminRole,
    assignRoleToMember,
  } = useBook();

  const [assigningRole, setAssigningRole] = useState<MemberRole | null>(null);

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [members]
  );

  const enabledRoles = useMemo(
    () =>
      ALL_BUREAU_ROLES.filter((role) =>
        settings.eligibleAdminRoles.includes(role)
      ),
    [settings.eligibleAdminRoles]
  );

  const eligibleMembers = useMemo(
    () => getEligibleBureauMembers(members, settings.eligibleAdminRoles),
    [members, settings.eligibleAdminRoles]
  );

  const handleAssignMember = async (memberId: string, role: MemberRole) => {
    await assignRoleToMember(memberId, role);
    setAssigningRole(null);
  };

  return (
    <div className="space-y-4 pb-8">
      {!permissions.canManageBureau ? (
        <ReadOnlyBanner text={t.bureau.superAdminOnlyHint} />
      ) : null}

      <p className="text-[14px] leading-[20px] text-[#57534E]">
        {t.bureau.subtitle}
      </p>

      {/* Card 1: Eligible Admin Roles for This Season */}
      <div>
        <SectionHeader title={t.bureau.eligibleRolesTitle} />
        <Card>
          <p className="mb-2 text-[13px] leading-[18px] text-[#857F76]">
            {t.bureau.eligibleRolesHint}
          </p>
          <div className="divide-y divide-[rgba(26,25,22,0.09)]">
            {ALL_BUREAU_ROLES.map((role) => {
              const isEnabled = settings.eligibleAdminRoles.includes(role);
              return (
                <label
                  key={role}
                  className={`flex min-h-[48px] items-center justify-between gap-3 py-2 ${
                    permissions.canManageBureau
                      ? 'cursor-pointer'
                      : 'cursor-default'
                  }`}
                >
                  <span className="text-[15px] leading-[20px] font-medium text-[#1A1916]">
                    {t.roles[role]}
                  </span>
                  <input
                    type="checkbox"
                    checked={isEnabled}
                    disabled={!permissions.canManageBureau}
                    onChange={() => toggleEligibleAdminRole(role)}
                    className="h-5 w-5 accent-[#14532D] disabled:opacity-50"
                  />
                </label>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Card 2: Appointed Bureau Officers */}
      <div>
        <SectionHeader title={t.bureau.officersTitle} />
        <Card>
          <p className="mb-2 text-[13px] leading-[18px] text-[#857F76]">
            {t.bureau.officersHint}
          </p>
          {enabledRoles.length === 0 ? (
            <p className="py-1 text-[13px] leading-[18px] text-[#857F76]">
              {t.bureau.noEligibleMembers}
            </p>
          ) : (
            <div className="divide-y divide-[rgba(26,25,22,0.09)]">
              {enabledRoles.map((role) => {
                const assigned = activeMembers.filter((m) => m.role === role);
                const content = (
                  <div className="flex min-h-[52px] w-full items-center justify-between gap-2 py-2.5 text-left">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-[20px] font-medium text-[#1A1916]">
                        {t.roles[role]}
                      </p>
                      {assigned.length > 0 ? (
                        <p className="mt-0.5 text-[13px] leading-[18px] font-medium text-[#14532D]">
                          {assigned.map((m) => m.fullName).join(', ')}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76]">
                          {t.bureau.unassigned}
                        </p>
                      )}
                    </div>
                    {permissions.canManageBureau ? (
                      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#857F76]" />
                    ) : null}
                  </div>
                );

                return permissions.canManageBureau ? (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setAssigningRole(role)}
                    className="block w-full transition hover:opacity-80"
                  >
                    {content}
                  </button>
                ) : (
                  <div key={role}>{content}</div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Card 3: Eligible Bureau Admins Summary */}
      <div>
        <SectionHeader title={t.bureau.eligibleSummaryTitle} />
        <Card>
          {eligibleMembers.length === 0 ? (
            <p className="py-1 text-[13px] leading-[18px] text-[#857F76]">
              {t.bureau.noEligibleMembers}
            </p>
          ) : (
            <div className="divide-y divide-[rgba(26,25,22,0.09)]">
              {eligibleMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex min-h-[48px] items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                      {m.fullName}
                    </p>
                    {m.phone ? (
                      <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                        {m.phone}
                      </p>
                    ) : null}
                  </div>
                  <StatusPill label={t.roles[m.role]} tone="success" />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Assign Member Modal (Super Admin Only) */}
      <ModalSheet
        open={assigningRole !== null}
        onClose={() => setAssigningRole(null)}
        title={
          assigningRole
            ? `${t.bureau.assignMember}: ${t.roles[assigningRole]}`
            : t.bureau.assignMember
        }
        footer={
          <SecondaryButton
            label={t.common.cancel}
            onClick={() => setAssigningRole(null)}
            className="w-full"
          />
        }
      >
        {assigningRole ? (
          <div className="divide-y divide-[rgba(26,25,22,0.09)]">
            {activeMembers.map((m) => {
              const isHolder = m.role === assigningRole;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    handleAssignMember(
                      m.id,
                      isHolder ? 'member' : assigningRole
                    )
                  }
                  className="flex min-h-[52px] w-full items-center justify-between gap-2 py-2.5 text-left transition hover:opacity-80"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                      {m.fullName}
                    </p>
                    <p className="text-[13px] leading-[18px] text-[#857F76]">
                      {t.roles[m.role]}
                    </p>
                  </div>
                  {isHolder ? (
                    <StatusPill label={t.bureau.removeOfficer} tone="danger" />
                  ) : (
                    <PlusCircle className="h-[18px] w-[18px] shrink-0 text-[#14532D]" />
                  )}
                </button>
              );
            })}
          </div>
        ) : null}
      </ModalSheet>
    </div>
  );
}
