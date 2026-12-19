'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  PlusCircle,
  Trash2,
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
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '@/domain/money';
import {
  calculateSolidaritySummary,
  type MemberSolidarityStatus,
} from '@/domain/solidarityMath';

export default function SolidarityPage() {
  const {
    settings,
    t,
    members,
    permissions,
    solidarityContributions,
    solidarityPayouts,
    addSolidarityPayment,
    removeSolidarityPayment,
    addSolidarityPayout,
    removeSolidarityPayout,
  } = useBook();

  const lang = settings.language;
  const [year, setYear] = useState(() => Number(todayIsoDate().slice(0, 4)));
  const [tab, setTab] = useState<'fees' | 'payouts'>('fees');

  // Fee payment modal
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  // Payout modal
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutMemberId, setPayoutMemberId] = useState<string | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDate, setPayoutDate] = useState(todayIsoDate());
  const [payoutReason, setPayoutReason] = useState('');
  const [payoutError, setPayoutError] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      calculateSolidaritySummary(
        year,
        settings.annualSolidarityCents,
        members,
        solidarityContributions,
        solidarityPayouts
      ),
    [
      year,
      settings.annualSolidarityCents,
      members,
      solidarityContributions,
      solidarityPayouts,
    ]
  );

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const selectedMemberStatus: MemberSolidarityStatus | null = useMemo(() => {
    if (!selectedMemberId) return null;
    return (
      summary.memberStatuses.find((s) => s.member.id === selectedMemberId) ??
      null
    );
  }, [selectedMemberId, summary.memberStatuses]);

  const openPaymentModal = (status: MemberSolidarityStatus) => {
    setSelectedMemberId(status.member.id);
    setPayAmount(
      status.remainingCents > 0
        ? String(status.remainingCents / 100)
        : String(settings.annualSolidarityCents / 100)
    );
    setPayDate(todayIsoDate());
    setPayNote('');
    setPayError(null);
  };

  const handleSavePayment = async () => {
    if (!selectedMemberStatus) return;
    const cents = parseEurToCents(payAmount);
    if (cents === null || cents <= 0) {
      setPayError(t.common.invalidAmount);
      return;
    }
    setPayError(null);
    await addSolidarityPayment({
      year,
      memberId: selectedMemberStatus.member.id,
      amountCents: cents,
      paidAt: payDate.trim() || todayIsoDate(),
      note: payNote.trim(),
    });
    setSelectedMemberId(null);
  };

  const openPayoutModal = () => {
    const first = members.find((m) => m.isActive) ?? members[0];
    setPayoutMemberId(first?.id ?? null);
    setPayoutAmount('');
    setPayoutDate(todayIsoDate());
    setPayoutReason('');
    setPayoutError(null);
    setPayoutModalOpen(true);
  };

  const handleSavePayout = async () => {
    if (!payoutMemberId) {
      setPayoutError(t.common.selectMember);
      return;
    }
    const cents = parseEurToCents(payoutAmount);
    if (cents === null || cents <= 0) {
      setPayoutError(t.common.invalidAmount);
      return;
    }
    setPayoutError(null);
    await addSolidarityPayout({
      memberId: payoutMemberId,
      amountCents: cents,
      payoutDate: payoutDate.trim() || todayIsoDate(),
      reason: payoutReason.trim(),
    });
    setPayoutModalOpen(false);
  };

  const handleDeletePayout = async (id: string) => {
    if (!window.confirm(t.solidarity.deletePayoutConfirm)) return;
    await removeSolidarityPayout(id);
  };

  return (
    <div className="space-y-4 pb-6">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {/* Pocket Balance Hero Card */}
      <Card>
        <p className="text-[13px] leading-[18px] font-medium text-[#57534E]">
          {t.solidarity.pocketBalance}
        </p>
        <p className="mt-1 text-[30px] leading-[36px] font-semibold tracking-tight text-[#14532D] tabular-nums">
          {formatEur(summary.pocketBalanceCents, lang)}
        </p>
        <div className="mt-4 flex items-center justify-between gap-4 border-t border-[rgba(26,25,22,0.09)] pt-3">
          <div>
            <p className="text-[12px] leading-[16px] text-[#857F76]">
              {t.solidarity.collectedAllTime}
            </p>
            <p className="mt-0.5 text-[14px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
              {formatEur(summary.allTimeCollectedCents, lang)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[12px] leading-[16px] text-[#857F76]">
              {t.solidarity.payoutsAllTime}
            </p>
            <p className="mt-0.5 text-[14px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
              {formatEur(summary.allTimePayoutsCents, lang)}
            </p>
          </div>
        </div>
      </Card>

      {/* Segmented Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] p-1">
        <button
          type="button"
          onClick={() => setTab('fees')}
          className={`min-h-[44px] rounded-[8px] px-3 text-[13px] leading-[18px] tabular-nums transition ${
            tab === 'fees'
              ? 'border border-[rgba(26,25,22,0.09)] bg-[#FFFFFF] font-semibold text-[#14532D] shadow-xs'
              : 'font-medium text-[#57534E]'
          }`}
        >
          {t.solidarity.annualFeesTab} (
          {formatEur(settings.annualSolidarityCents, lang)})
        </button>
        <button
          type="button"
          onClick={() => setTab('payouts')}
          className={`min-h-[44px] rounded-[8px] px-3 text-[13px] leading-[18px] tabular-nums transition ${
            tab === 'payouts'
              ? 'border border-[rgba(26,25,22,0.09)] bg-[#FFFFFF] font-semibold text-[#14532D] shadow-xs'
              : 'font-medium text-[#57534E]'
          }`}
        >
          {t.solidarity.payoutsTab} ({solidarityPayouts.length})
        </button>
      </div>

      {tab === 'fees' ? (
        <>
          {/* Year Selector */}
          <Card>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Previous year"
                onClick={() => setYear((y) => y - 1)}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-[10px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916] transition hover:bg-[#E7E3DA]"
              >
                <ChevronLeft className="h-[18px] w-[18px]" />
              </button>
              <div className="text-center">
                <p className="text-[18px] leading-[24px] font-semibold text-[#1A1916] tabular-nums">
                  {year}
                </p>
                <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                  {formatEur(summary.yearCollectedCents, lang)} /{' '}
                  {formatEur(summary.yearExpectedCents, lang)} (
                  {summary.paidMembersCount}/{summary.totalMembersCount})
                </p>
              </div>
              <button
                type="button"
                aria-label="Next year"
                onClick={() => setYear((y) => y + 1)}
                className="flex h-[44px] w-[44px] items-center justify-center rounded-[10px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916] transition hover:bg-[#E7E3DA]"
              >
                <ChevronRight className="h-[18px] w-[18px]" />
              </button>
            </div>
          </Card>

          {summary.memberStatuses.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              message={t.common.noMembersYet}
            />
          ) : (
            <div className="space-y-2.5">
              {summary.memberStatuses.map((row) => {
                const tone =
                  row.status === 'paid'
                    ? 'success'
                    : row.status === 'partial'
                    ? 'warning'
                    : 'danger';
                const statusLabel =
                  row.status === 'paid'
                    ? t.common.paid
                    : row.status === 'partial'
                    ? t.common.partial
                    : t.common.unpaid;

                return (
                  <Card
                    key={row.member.id}
                    onClick={() => openPaymentModal(row)}
                    className="cursor-pointer transition hover:border-[rgba(26,25,22,0.18)]"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                            {row.member.fullName}
                          </span>
                          {row.payments.length > 0 ? (
                            <span className="rounded-[8px] bg-[#EDF5F0] px-2 py-0.5 text-[11px] leading-[16px] font-medium text-[#14532D] tabular-nums">
                              {t.common.paidOn}{' '}
                              {formatDisplayDate(row.payments[0].paidAt, lang)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                          {formatEur(row.paidCents, lang)} /{' '}
                          {formatEur(row.expectedCents, lang)}
                          {row.remainingCents > 0
                            ? ` · ${t.solidarity.remaining}: ${formatEur(
                                row.remainingCents,
                                lang
                              )}`
                            : ''}
                        </p>
                      </div>
                      <StatusPill label={statusLabel} tone={tone} />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <>
          {permissions.canManageSolidarity ? (
            <PrimaryButton
              label={t.solidarity.recordPayout}
              icon={<Heart className="h-[18px] w-[18px]" />}
              onClick={openPayoutModal}
              disabled={members.length === 0}
              className="w-full"
            />
          ) : null}

          {solidarityPayouts.length === 0 ? (
            <EmptyState
              icon={<Heart className="h-6 w-6" />}
              message={t.solidarity.noPayouts}
            />
          ) : (
            <div className="space-y-2.5">
              {solidarityPayouts.map((p) => {
                const m = memberMap.get(p.memberId);
                return (
                  <Card key={p.id}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                          {m?.fullName ?? 'Member'}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                          {formatDisplayDate(p.payoutDate, lang)}
                          {p.reason ? ` · ${p.reason}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[16px] leading-[22px] font-semibold text-[#991B1B] tabular-nums">
                          -{formatEur(p.amountCents, lang)}
                        </span>
                        {permissions.canHardDelete ? (
                          <button
                            type="button"
                            aria-label={t.common.delete}
                            onClick={() => handleDeletePayout(p.id)}
                            className="flex h-[44px] w-[44px] items-center justify-center rounded-[10px] text-[#991B1B] transition hover:bg-[#FDF2F2]"
                          >
                            <Trash2 className="h-[18px] w-[18px]" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Member Annual Payment Modal */}
      <ModalSheet
        open={Boolean(selectedMemberStatus)}
        onClose={() => setSelectedMemberId(null)}
        title={
          selectedMemberStatus
            ? `${selectedMemberStatus.member.fullName} (${year})`
            : ''
        }
      >
        <div className="space-y-4">
          {permissions.canManageSolidarity ? (
            <div className="space-y-3">
              <InputField
                label={`${t.common.amount} (€)`}
                value={payAmount}
                onValueChange={setPayAmount}
                inputMode="decimal"
              />
              <InputField
                label={t.common.date}
                type="date"
                value={payDate}
                onValueChange={setPayDate}
              />
              <InputField
                label={t.common.notes}
                value={payNote}
                onValueChange={setPayNote}
              />
              {payError ? (
                <p className="text-[13px] leading-[18px] text-[#991B1B]">
                  {payError}
                </p>
              ) : null}
              <PrimaryButton
                label={t.solidarity.addPayment}
                icon={<PlusCircle className="h-[18px] w-[18px]" />}
                onClick={handleSavePayment}
                className="w-full"
              />
            </div>
          ) : null}

          {selectedMemberStatus && selectedMemberStatus.payments.length > 0 ? (
            <div className="border-t border-[rgba(26,25,22,0.09)] pt-3">
              <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
                {t.solidarity.paymentHistory}
              </p>
              <div className="divide-y divide-[rgba(26,25,22,0.09)]">
                {selectedMemberStatus.payments.map((pmt) => (
                  <div
                    key={pmt.id}
                    className="flex min-h-[44px] items-center justify-between gap-2 py-2"
                  >
                    <div>
                      <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
                        {formatEur(pmt.amountCents, lang)}
                      </p>
                      <p className="text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                        {formatDisplayDate(pmt.paidAt, lang)}
                        {pmt.note ? ` · ${pmt.note}` : ''}
                      </p>
                    </div>
                    {permissions.canHardDelete ? (
                      <button
                        type="button"
                        aria-label={t.common.delete}
                        onClick={() => removeSolidarityPayment(pmt.id)}
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-[10px] text-[#991B1B] transition hover:bg-[#FDF2F2]"
                      >
                        <Trash2 className="h-[18px] w-[18px]" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </ModalSheet>

      {/* Support Payout Modal */}
      <ModalSheet
        open={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        title={t.solidarity.recordPayout}
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setPayoutModalOpen(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleSavePayout}
              className="flex-1"
            />
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
              {t.common.member}
            </p>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const selected = payoutMemberId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPayoutMemberId(m.id)}
                    className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium transition ${
                      selected
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                    }`}
                  >
                    {m.fullName}
                  </button>
                );
              })}
            </div>
          </div>
          <InputField
            label={`${t.common.amount} (€)`}
            value={payoutAmount}
            onValueChange={setPayoutAmount}
            inputMode="decimal"
            placeholder="500"
          />
          <InputField
            label={t.common.date}
            type="date"
            value={payoutDate}
            onValueChange={setPayoutDate}
          />
          <InputField
            label={t.solidarity.reasonLabel}
            value={payoutReason}
            onValueChange={setPayoutReason}
            placeholder={t.solidarity.reasonPlaceholder}
          />
          {payoutError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {payoutError}
            </p>
          ) : null}
        </div>
      </ModalSheet>
    </div>
  );
}
