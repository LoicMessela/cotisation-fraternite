'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronRight,
  Minus,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Card,
  EmptyState,
  InputField,
  ModalSheet,
  PrimaryButton,
  ReadOnlyBanner,
  SecondaryButton,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { formatEur, parseEurToCents } from '@/domain/money';
import { ALL_BUREAU_ROLES } from '@/domain/permissions';
import type { ContributionType, Member, MemberRole } from '@/domain/types';

const ROLES: MemberRole[] = ['member', ...ALL_BUREAU_ROLES];

export default function MembersPage() {
  const router = useRouter();
  const {
    settings,
    t,
    members,
    permissions,
    saveMember,
    removeMember,
    updateSettings,
  } = useBook();
  const lang = settings.language;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<MemberRole>('member');
  const [rotationOrder, setRotationOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [contributionType, setContributionType] =
    useState<ContributionType>('full');
  const [shareAmount, setShareAmount] = useState('250');
  const [shareGroup, setShareGroup] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeMembers = members.filter((m) => m.isActive);
  const activeFullCount = activeMembers.filter(
    (m) => m.contributionType === 'full'
  ).length;

  const adjustTargetCount = async (delta: number) => {
    if (!permissions.canManageMemberLimit) return;
    const next = Math.max(2, Math.min(50, settings.targetMemberCount + delta));
    await updateSettings({ targetMemberCount: next });
  };

  const openAddModal = () => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setRole('member');
    setRotationOrder(String(members.length + 1));
    setIsActive(true);
    const seatsFull = activeFullCount >= settings.targetMemberCount;
    setContributionType(seatsFull ? 'split' : 'full');
    setShareAmount(String(settings.monthlySavingsCents / 200));
    setShareGroup('');
    setFormError(
      seatsFull
        ? `${t.members.seatsFullBody} ${settings.targetMemberCount}. ${t.members.seatsFullHint}`
        : null
    );
    setModalOpen(true);
  };

  const openEditModal = (m: Member) => {
    setEditing(m);
    setFullName(m.fullName);
    setPhone(m.phone);
    setRole(m.role);
    setRotationOrder(String(m.rotationOrder));
    setIsActive(m.isActive);
    setContributionType(m.contributionType ?? 'full');
    setShareAmount(
      m.shareAmountCents
        ? String(m.shareAmountCents / 100)
        : String(settings.monthlySavingsCents / 200)
    );
    setShareGroup(m.shareGroup ?? '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!fullName.trim()) {
      setFormError(t.members.fullName);
      return;
    }
    if (
      !editing &&
      contributionType === 'full' &&
      activeFullCount >= settings.targetMemberCount
    ) {
      setFormError(
        `${t.members.seatsFullBody} ${settings.targetMemberCount}. ${t.members.seatsFullHint}`
      );
      return;
    }

    let parsedShare: number | null = null;
    if (contributionType === 'split') {
      const c = parseEurToCents(shareAmount);
      if (c === null || c <= 0) {
        setFormError(t.common.invalidAmount);
        return;
      }
      parsedShare = c;
    }

    setFormError(null);
    const order = Math.max(1, parseInt(rotationOrder, 10) || members.length + 1);
    await saveMember({
      id: editing?.id,
      createdAt: editing?.createdAt,
      fullName: fullName.trim(),
      phone: phone.trim(),
      role,
      rotationOrder: order,
      isActive,
      contributionType,
      shareAmountCents: parsedShare,
      shareGroup: contributionType === 'split' ? shareGroup.trim() : '',
    });
    setModalOpen(false);
  };

  const handleDelete = async (m: Member) => {
    if (!window.confirm(t.members.deleteMemberConfirm)) return;
    await removeMember(m.id);
    setModalOpen(false);
  };

  return (
    <div className="space-y-4 pb-6">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {/* Member Seat Limit Card */}
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] leading-[18px] font-medium text-[#857F76]">
              {t.members.seatLimitLabel}
            </p>
            <p className="mt-0.5 text-[20px] leading-[26px] font-semibold text-[#1A1916] tabular-nums">
              {activeMembers.length} / {settings.targetMemberCount}
            </p>
            {!permissions.canManageMemberLimit ? (
              <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76]">
                {t.members.adminOnlyAdjust}
              </p>
            ) : null}
          </div>
          {permissions.canManageMemberLimit ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease seats"
                onClick={() => adjustTargetCount(-1)}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-[8px] border border-[#D5E8DC] bg-[#EDF5F0] text-[#14532D] transition hover:bg-[#D5E8DC]"
              >
                <Minus className="h-[18px] w-[18px]" />
              </button>
              <button
                type="button"
                aria-label="Increase seats"
                onClick={() => adjustTargetCount(1)}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-[8px] border border-[#D5E8DC] bg-[#EDF5F0] text-[#14532D] transition hover:bg-[#D5E8DC]"
              >
                <Plus className="h-[18px] w-[18px]" />
              </button>
            </div>
          ) : null}
        </div>
      </Card>

      {/* Top Actions */}
      <div className="flex flex-wrap gap-2">
        {permissions.canAddEditMembers ? (
          <PrimaryButton
            label={t.members.addMember}
            icon={<UserPlus className="h-[18px] w-[18px]" />}
            onClick={openAddModal}
            className="flex-1"
          />
        ) : null}
        <SecondaryButton
          label={t.bureau.title}
          icon={<ShieldCheck className="h-[18px] w-[18px]" />}
          href="/bureau"
          className={!permissions.canAddEditMembers ? 'flex-1' : undefined}
        />
      </div>

      {members.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          message={t.common.noMembersYet}
        />
      ) : (
        <div className="space-y-2.5">
          {members.map((m) => (
            <Card
              key={m.id}
              onClick={() => router.push(`/members/${m.id}`)}
              className="cursor-pointer transition hover:border-[rgba(26,25,22,0.18)]"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full border border-[#D5E8DC] bg-[#EDF5F0] text-[12px] leading-[16px] font-semibold text-[#14532D] tabular-nums">
                  #{m.rotationOrder}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                      {m.fullName}
                    </span>
                    <StatusPill
                      label={
                        m.contributionType === 'split'
                          ? `${t.common.splitContribution}${
                              m.shareAmountCents
                                ? ` (${formatEur(m.shareAmountCents, lang)})`
                                : ''
                            }`
                          : t.common.fullContribution
                      }
                      tone={m.contributionType === 'split' ? 'warning' : 'neutral'}
                    />
                    {!m.isActive ? (
                      <StatusPill label={t.common.inactive} tone="neutral" />
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                    {t.roles[m.role]}
                    {m.shareGroup ? ` · ${m.shareGroup}` : ''}
                    {m.phone ? ` · ${m.phone}` : ''}
                  </p>
                </div>
                {permissions.canAddEditMembers ? (
                  <button
                    type="button"
                    aria-label={t.members.editMember}
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal(m);
                    }}
                    className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[10px] text-[#57534E] transition hover:bg-[#EFECE5]"
                  >
                    <Pencil className="h-[18px] w-[18px]" />
                  </button>
                ) : (
                  <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[#857F76]" />
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? t.members.editMember : t.members.addMember}
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setModalOpen(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleSave}
              className="flex-1"
            />
          </div>
        }
      >
        <div className="space-y-3">
          <InputField
            label={t.members.fullName}
            value={fullName}
            onValueChange={setFullName}
            placeholder="e.g. Alain Kamga"
          />
          <InputField
            label={t.members.phone}
            value={phone}
            onValueChange={setPhone}
            type="tel"
            placeholder="+33 6 ..."
          />
          <InputField
            label={t.members.rotationOrder}
            value={rotationOrder}
            onValueChange={setRotationOrder}
            inputMode="numeric"
          />

          <div>
            <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
              {t.members.role}
            </p>
            <div className="flex flex-wrap gap-2">
              {ROLES.map((r) => {
                const selected = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRole(r)}
                    className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium transition ${
                      selected
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                    }`}
                  >
                    {t.roles[r]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
              {t.members.contributionTypeLabel}
            </p>
            <div className="flex flex-wrap gap-2">
              {(['full', 'split'] as ContributionType[]).map((ct) => {
                const selected = contributionType === ct;
                return (
                  <button
                    key={ct}
                    type="button"
                    onClick={() => setContributionType(ct)}
                    className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium tabular-nums transition ${
                      selected
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                    }`}
                  >
                    {ct === 'full'
                      ? `${t.common.fullContribution} (${formatEur(
                          settings.monthlySavingsCents,
                          lang
                        )})`
                      : t.common.splitContribution}
                  </button>
                );
              })}
            </div>
          </div>

          {contributionType === 'split' ? (
            <>
              <InputField
                label={t.members.shareAmountLabel}
                value={shareAmount}
                onValueChange={setShareAmount}
                inputMode="decimal"
              />
              <InputField
                label={t.members.shareGroupLabel}
                value={shareGroup}
                onValueChange={setShareGroup}
                placeholder="e.g. Seat #4"
              />
            </>
          ) : null}

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between py-1">
            <span className="text-[14px] leading-[20px] font-medium text-[#1A1916]">
              {t.members.activeMember}
            </span>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-5 w-5 accent-[#14532D]"
            />
          </label>

          {formError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {formError}
            </p>
          ) : null}

          {editing && permissions.canHardDelete ? (
            <SecondaryButton
              label={t.common.delete}
              icon={<Trash2 className="h-[18px] w-[18px]" />}
              danger
              onClick={() => handleDelete(editing)}
              className="w-full"
            />
          ) : null}
        </div>
      </ModalSheet>
    </div>
  );
}
