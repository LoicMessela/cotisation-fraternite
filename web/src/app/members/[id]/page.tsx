'use client';

import React, { useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Trash2, UserMinus } from 'lucide-react';
import {
  Card,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { calculateLoanSummary } from '@/domain/loanMath';
import { formatDisplayDate, formatEur } from '@/domain/money';

export default function MemberProfilePage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id ?? '';
  const router = useRouter();

  const {
    settings,
    t,
    members,
    permissions,
    meetings,
    meetingContributions,
    solidarityContributions,
    loans,
    loanRepayments,
    anonymizeMember,
    removeMember,
  } = useBook();

  const lang = settings.language;
  const member = useMemo(() => members.find((m) => m.id === id), [members, id]);

  const potsReceived = useMemo(
    () => (member ? meetings.filter((m) => m.recipientMemberId === member.id) : []),
    [meetings, member]
  );

  const myMeetingContribs = useMemo(
    () =>
      member
        ? meetingContributions.filter((c) => c.memberId === member.id)
        : [],
    [meetingContributions, member]
  );

  const mySolidarity = useMemo(
    () =>
      member
        ? solidarityContributions.filter((c) => c.memberId === member.id)
        : [],
    [solidarityContributions, member]
  );

  const myLoans = useMemo(
    () => (member ? loans.filter((l) => l.memberId === member.id) : []),
    [loans, member]
  );

  if (!member) {
    return (
      <div className="py-12 text-center text-[14px] leading-[20px] text-[#857F76]">
        {t.common.noMembersYet}
      </div>
    );
  }

  const isMe = settings.currentMemberId === member.id;
  const canSelfDelete = isMe && member.isActive;
  const canSuperAdminDelete = permissions.canHardDelete;

  const totalSavingsPaid = myMeetingContribs.reduce(
    (sum, c) => sum + c.savingsPaidCents,
    0
  );
  const totalFoodPaid = myMeetingContribs.reduce(
    (sum, c) => sum + c.foodPaidCents,
    0
  );
  const totalSolidarityPaid = mySolidarity.reduce(
    (sum, c) => sum + c.amountCents,
    0
  );

  const handleAnonymize = async () => {
    if (!window.confirm(t.members.anonymizeConfirm)) return;
    await anonymizeMember(member.id);
    router.push('/members');
  };

  const handlePermanentDelete = async () => {
    if (!window.confirm(t.members.deleteMemberConfirm)) return;
    await removeMember(member.id);
    router.push('/members');
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Header & Summary Stats */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] leading-[26px] font-semibold text-[#1A1916]">
                {member.fullName}
              </h1>
              {isMe ? (
                <StatusPill label={t.members.thisIsMe} tone="info" />
              ) : null}
            </div>
            <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
              #{member.rotationOrder} · {t.roles[member.role]}
              {member.phone ? ` · ${member.phone}` : ''}
            </p>
          </div>
          <StatusPill
            label={member.isActive ? t.common.active : t.common.inactive}
            tone={member.isActive ? 'success' : 'neutral'}
          />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-[12px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] p-2.5 text-center">
            <p className="text-[12px] leading-[16px] text-[#857F76]">
              {t.members.potsReceived}
            </p>
            <p className="mt-1 text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
              {potsReceived.length}
            </p>
          </div>
          <div className="rounded-[12px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] p-2.5 text-center">
            <p className="text-[12px] leading-[16px] text-[#857F76]">
              {t.meetings.savingsPot}
            </p>
            <p className="mt-1 text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
              {formatEur(totalSavingsPaid, lang)}
            </p>
          </div>
          <div className="rounded-[12px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] p-2.5 text-center">
            <p className="text-[12px] leading-[16px] text-[#857F76]">
              {t.tabs.solidarity}
            </p>
            <p className="mt-1 text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
              {formatEur(totalSolidarityPaid, lang)}
            </p>
          </div>
        </div>
      </Card>

      {/* Loans History */}
      <div>
        <SectionHeader title={t.members.loansHistory} />
        {myLoans.length === 0 ? (
          <Card>
            <p className="text-[13px] leading-[18px] text-[#857F76]">
              {t.loans.noLoans}
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
            {myLoans.map((loan) => {
              const reps = loanRepayments.filter((r) => r.loanId === loan.id);
              const sum = calculateLoanSummary(loan, reps);
              return (
                <Card
                  key={loan.id}
                  onClick={() => router.push(`/loans/${loan.id}`)}
                  className="cursor-pointer transition hover:border-[rgba(26,25,22,0.18)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[14px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
                        {formatEur(loan.principalCents, lang)} (
                        {formatDisplayDate(loan.startDate, lang)})
                      </p>
                      <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                        {t.loans.remainingBalance}:{' '}
                        {formatEur(sum.remainingBalanceCents, lang)}
                      </p>
                    </div>
                    <StatusPill
                      label={
                        sum.isFullyRepaid ? t.common.repaid : t.common.active
                      }
                      tone={sum.isFullyRepaid ? 'success' : 'warning'}
                    />
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Solidarity History */}
      <div>
        <SectionHeader title={t.members.solidarityHistory} />
        {mySolidarity.length === 0 ? (
          <Card>
            <p className="text-[13px] leading-[18px] text-[#857F76]">—</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {mySolidarity.map((s) => (
              <Card key={s.id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
                    {s.year} · {formatDisplayDate(s.paidAt, lang)}
                  </p>
                  <span className="text-[14px] leading-[20px] font-semibold text-[#166534] tabular-nums">
                    {formatEur(s.amountCents, lang)}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Meetings Savings History */}
      <div>
        <SectionHeader title={t.members.savingsHistory} />
        <Card>
          <p className="text-[13px] leading-[18px] text-[#857F76] tabular-nums">
            {t.meetings.savingsPot}: {formatEur(totalSavingsPaid, lang)} ·{' '}
            {t.meetings.foodFund}: {formatEur(totalFoodPaid, lang)}
          </p>
          <div className="mt-2 divide-y divide-[rgba(26,25,22,0.09)]">
            {myMeetingContribs.map((c) => {
              const mtg = meetings.find((m) => m.id === c.meetingId);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => mtg && router.push(`/meetings/${mtg.id}`)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 py-2.5 text-left transition hover:opacity-80"
                >
                  <div>
                    <p className="text-[14px] leading-[20px] font-semibold text-[#1A1916]">
                      {mtg?.title ?? c.meetingId}
                    </p>
                    {c.paidAt ? (
                      <p className="text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                        {t.common.paidOn} {formatDisplayDate(c.paidAt, lang)}
                      </p>
                    ) : null}
                  </div>
                  <span className="text-[13px] leading-[18px] font-medium text-[#57534E] tabular-nums">
                    {formatEur(c.savingsPaidCents, lang)} +{' '}
                    {formatEur(c.foodPaidCents, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Member Self-Delete (Anonymize) or Super Admin Deletion */}
      {canSelfDelete || canSuperAdminDelete ? (
        <div className="space-y-2 pt-2">
          {member.isActive ? (
            <SecondaryButton
              label={
                canSelfDelete && !canSuperAdminDelete
                  ? t.members.deleteMyProfile
                  : t.members.anonymizeMember
              }
              icon={<UserMinus className="h-[18px] w-[18px]" />}
              danger
              onClick={handleAnonymize}
              className="w-full"
            />
          ) : null}

          {canSuperAdminDelete ? (
            <SecondaryButton
              label={t.common.delete}
              icon={<Trash2 className="h-[18px] w-[18px]" />}
              danger
              onClick={handlePermanentDelete}
              className="w-full"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
