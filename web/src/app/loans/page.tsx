'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, PlusCircle } from 'lucide-react';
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
  buildLoanSchedulePreview,
  calculateLoanSummary,
} from '@/domain/loanMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '@/domain/money';

export default function LoansPage() {
  const router = useRouter();
  const { settings, t, members, permissions, loans, loanRepayments, createLoan } =
    useBook();
  const lang = settings.language;

  const [filter, setFilter] = useState<'active' | 'repaid'>('active');
  const [modalOpen, setModalOpen] = useState(false);
  const [borrowerId, setBorrowerId] = useState<string | null>(null);
  const [principalInput, setPrincipalInput] = useState('1000');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [plannedPeriods, setPlannedPeriods] = useState(1);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const activeCount = useMemo(
    () => loans.filter((l) => l.status === 'active').length,
    [loans]
  );
  const repaidCount = useMemo(
    () => loans.filter((l) => l.status === 'repaid').length,
    [loans]
  );

  const filteredLoans = useMemo(() => {
    return loans
      .filter((l) => l.status === filter)
      .map((loan) => {
        const reps = loanRepayments.filter((r) => r.loanId === loan.id);
        return {
          loan,
          memberName: memberMap.get(loan.memberId)?.fullName ?? 'Member',
          summary: calculateLoanSummary(
            loan,
            reps,
            todayIsoDate(),
            settings.alertDaysBefore
          ),
        };
      });
  }, [loans, loanRepayments, filter, memberMap, settings.alertDaysBefore]);

  const previewPrincipal = parseEurToCents(principalInput) ?? 0;
  const schedulePreview = useMemo(() => {
    if (previewPrincipal <= 0) return [];
    return buildLoanSchedulePreview(
      previewPrincipal,
      startDate || todayIsoDate(),
      settings.loanRatePerPeriod,
      settings.loanPeriodMonths,
      4
    );
  }, [
    previewPrincipal,
    startDate,
    settings.loanRatePerPeriod,
    settings.loanPeriodMonths,
  ]);

  const openCreateModal = () => {
    const first = members.find((m) => m.isActive) ?? members[0];
    setBorrowerId(first?.id ?? null);
    setPrincipalInput('1000');
    setStartDate(todayIsoDate());
    setPlannedPeriods(1);
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleCreateLoan = async () => {
    if (!borrowerId) {
      setFormError(t.common.selectMember);
      return;
    }
    const cents = parseEurToCents(principalInput);
    if (cents === null || cents <= 0) {
      setFormError(t.common.invalidAmount);
      return;
    }
    setFormError(null);
    const created = await createLoan({
      memberId: borrowerId,
      principalCents: cents,
      startDate: startDate.trim() || todayIsoDate(),
      plannedPeriods,
      notes: notes.trim(),
    });
    setModalOpen(false);
    router.push(`/loans/${created.id}`);
  };

  return (
    <div className="space-y-4 pb-6">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {permissions.canManageLoans ? (
        <PrimaryButton
          label={t.loans.newLoan}
          icon={<PlusCircle className="h-[18px] w-[18px]" />}
          onClick={openCreateModal}
          disabled={members.length === 0}
          className="w-full"
        />
      ) : null}

      {/* Active / Repaid Filter */}
      <div className="grid grid-cols-2 gap-1 rounded-[12px] border border-[rgba(26,25,22,0.09)] bg-[#EFECE5] p-1">
        <button
          type="button"
          onClick={() => setFilter('active')}
          className={`min-h-[44px] rounded-[8px] px-3 text-[13px] leading-[18px] tabular-nums transition ${
            filter === 'active'
              ? 'border border-[rgba(26,25,22,0.09)] bg-[#FFFFFF] font-semibold text-[#14532D] shadow-xs'
              : 'font-medium text-[#57534E]'
          }`}
        >
          {t.loans.activeTab} ({activeCount})
        </button>
        <button
          type="button"
          onClick={() => setFilter('repaid')}
          className={`min-h-[44px] rounded-[8px] px-3 text-[13px] leading-[18px] tabular-nums transition ${
            filter === 'repaid'
              ? 'border border-[rgba(26,25,22,0.09)] bg-[#FFFFFF] font-semibold text-[#14532D] shadow-xs'
              : 'font-medium text-[#57534E]'
          }`}
        >
          {t.loans.repaidTab} ({repaidCount})
        </button>
      </div>

      {filteredLoans.length === 0 ? (
        <EmptyState
          icon={<Banknote className="h-6 w-6" />}
          message={t.loans.noLoans}
        />
      ) : (
        <div className="space-y-3">
          {filteredLoans.map(({ loan, memberName, summary }) => {
            const badgeTone =
              summary.badge === 'repaid'
                ? 'success'
                : summary.badge === 'overdue'
                ? 'danger'
                : summary.badge === 'due_soon'
                ? 'warning'
                : 'info';
            const badgeLabel =
              summary.badge === 'repaid'
                ? t.common.repaid
                : summary.badge === 'overdue'
                ? t.common.overdue
                : summary.badge === 'due_soon'
                ? t.common.dueSoon
                : t.common.active;

            return (
              <Card
                key={loan.id}
                onClick={() => router.push(`/loans/${loan.id}`)}
                className="cursor-pointer transition hover:border-[rgba(26,25,22,0.18)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                      {memberName}
                    </p>
                    <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                      {t.loans.dueDate}: {formatDisplayDate(loan.dueDate, lang)}
                    </p>
                  </div>
                  <StatusPill label={badgeLabel} tone={badgeTone} />
                </div>

                <div className="my-3 border-t border-[rgba(26,25,22,0.09)]" />

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <p className="text-[12px] leading-[16px] text-[#857F76]">
                      {t.loans.principal}
                    </p>
                    <p className="mt-0.5 text-[14px] leading-[20px] font-medium text-[#57534E] tabular-nums">
                      {formatEur(summary.principalCents, lang)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[12px] leading-[16px] text-[#857F76]">
                      {t.loans.accruedInterest}
                    </p>
                    <p className="mt-0.5 text-[14px] leading-[20px] font-medium text-[#57534E] tabular-nums">
                      +{formatEur(summary.totalInterestCents, lang)} (
                      {summary.billedPeriods}×
                      {Math.round(loan.ratePerPeriod * 100)}%)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[12px] leading-[16px] text-[#857F76]">
                      {t.loans.remainingBalance}
                    </p>
                    <p
                      className={`mt-0.5 text-[16px] leading-[22px] font-semibold tabular-nums ${
                        summary.badge === 'overdue'
                          ? 'text-[#991B1B]'
                          : 'text-[#1A1916]'
                      }`}
                    >
                      {formatEur(summary.remainingBalanceCents, lang)}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* New Loan Modal with Live Simple-Interest Simulator */}
      <ModalSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t.loans.newLoan}
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setModalOpen(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleCreateLoan}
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
              {members
                .filter((m) => m.isActive)
                .map((m) => {
                  const selected = borrowerId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setBorrowerId(m.id)}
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
            label={`${t.loans.principal} (€)`}
            value={principalInput}
            onValueChange={setPrincipalInput}
            inputMode="decimal"
            placeholder="1000"
          />

          <InputField
            label={t.loans.startDate}
            type="date"
            value={startDate}
            onValueChange={setStartDate}
          />

          <div>
            <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
              {t.loans.plannedDuration} ({t.loans.rateSummary})
            </p>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((p) => {
                const selected = plannedPeriods === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlannedPeriods(p)}
                    className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium tabular-nums transition ${
                      selected
                        ? 'border-[#14532D] bg-[#14532D] text-white'
                        : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                    }`}
                  >
                    {p * settings.loanPeriodMonths} {t.loans.months} (
                    {Math.round(p * settings.loanRatePerPeriod * 100)}%)
                  </button>
                );
              })}
            </div>
          </div>

          {schedulePreview.length > 0 ? (
            <div className="rounded-[12px] border border-[#D5E8DC] bg-[#EDF5F0] p-3">
              <p className="mb-2 text-[12px] leading-[16px] font-semibold text-[#0F3F22]">
                {t.loans.simulatorTitle}
              </p>
              <div className="space-y-1">
                {schedulePreview.map((row) => {
                  const isSelected = row.periodNumber === plannedPeriods;
                  return (
                    <div
                      key={row.periodNumber}
                      className={`flex items-center justify-between rounded-[8px] px-2 py-1.5 text-[12px] leading-[16px] tabular-nums ${
                        isSelected
                          ? 'bg-[#D5E8DC] font-semibold text-[#0F3F22]'
                          : 'text-[#57534E]'
                      }`}
                    >
                      <span>
                        {row.periodNumber * settings.loanPeriodMonths}{' '}
                        {t.loans.months} ({formatDisplayDate(row.dueDate, lang)}
                        )
                      </span>
                      <span>
                        +{formatEur(row.cumulativeInterestCents, lang)} →{' '}
                        {formatEur(row.totalDueCents, lang)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <InputField
            label={t.common.notes}
            value={notes}
            onValueChange={setNotes}
          />

          {formError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {formError}
            </p>
          ) : null}
        </div>
      </ModalSheet>
    </div>
  );
}
