'use client';

import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  FileText,
  MessageCircle,
  Receipt,
  Trash2,
} from 'lucide-react';
import {
  Card,
  EmptyState,
  InputField,
  ModalSheet,
  PrimaryButton,
  ReadOnlyBanner,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { calculateLoanSummary } from '@/domain/loanMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '@/domain/money';
import {
  buildLoanReminderMessage,
  downloadLoanCalendarIcs,
  shareTextOrWhatsApp,
} from '@/services/webExport';

export default function LoanDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Array.isArray(params?.id) ? params.id[0] : params?.id ?? '';
  const router = useRouter();

  const {
    settings,
    t,
    members,
    permissions,
    loans,
    loanRepayments,
    addLoanRepayment,
    removeLoanRepayment,
    removeLoan,
  } = useBook();

  const lang = settings.language;
  const loan = useMemo(() => loans.find((l) => l.id === id), [loans, id]);

  const [repayModalOpen, setRepayModalOpen] = useState(false);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayDate, setRepayDate] = useState(todayIsoDate());
  const [repayNote, setRepayNote] = useState('');
  const [repayError, setRepayError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const repayments = useMemo(
    () => loanRepayments.filter((r) => r.loanId === id),
    [loanRepayments, id]
  );

  const summary = useMemo(() => {
    if (!loan) return null;
    return calculateLoanSummary(
      loan,
      repayments,
      todayIsoDate(),
      settings.alertDaysBefore
    );
  }, [loan, repayments, settings.alertDaysBefore]);

  const member = useMemo(
    () => (loan ? members.find((m) => m.id === loan.memberId) : undefined),
    [loan, members]
  );

  if (!loan || !summary) {
    return (
      <div className="py-12 text-center text-[14px] leading-[20px] text-[#857F76]">
        {t.loans.noLoans}
      </div>
    );
  }

  const memberName = member?.fullName ?? 'Member';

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

  const openRepayModal = () => {
    setRepayAmount(String(summary.remainingBalanceCents / 100));
    setRepayDate(todayIsoDate());
    setRepayNote('');
    setRepayError(null);
    setRepayModalOpen(true);
  };

  const handleSaveRepayment = async () => {
    const cents = parseEurToCents(repayAmount);
    if (cents === null || cents <= 0) {
      setRepayError(t.common.invalidAmount);
      return;
    }
    setRepayError(null);
    await addLoanRepayment({
      loanId: loan.id,
      amountCents: cents,
      paidAt: repayDate.trim() || todayIsoDate(),
      note: repayNote.trim(),
    });
    setRepayModalOpen(false);
  };

  const handleSendToBorrower = async () => {
    const msg = buildLoanReminderMessage(
      settings.groupName,
      memberName,
      loan,
      summary,
      lang,
      'borrower'
    );
    await shareTextOrWhatsApp(msg, member?.phone);
  };

  const handleShareToBureau = async () => {
    const msg = buildLoanReminderMessage(
      settings.groupName,
      memberName,
      loan,
      summary,
      lang,
      'bureau'
    );
    await shareTextOrWhatsApp(msg);
  };

  const handleDownloadCalendar = () => {
    downloadLoanCalendarIcs(loan, summary, memberName, settings.groupName, lang);
    setFeedback(t.web.calendarDownloaded);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const handleDeleteLoan = async () => {
    if (!window.confirm(t.loans.deleteLoanConfirm)) return;
    await removeLoan(loan);
    router.push('/loans');
  };

  return (
    <div className="space-y-4 pb-8">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {/* Breakdown Card */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-[19px] leading-[24px] font-semibold text-[#1A1916]">
              {memberName}
            </h1>
            <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
              {formatDisplayDate(loan.startDate, lang)} →{' '}
              {formatDisplayDate(loan.dueDate, lang)}
            </p>
          </div>
          <StatusPill label={badgeLabel} tone={badgeTone} />
        </div>

        {/* Remaining Balance Hero */}
        <div className="mt-4 rounded-[12px] border border-[#D5E8DC] bg-[#EDF5F0] p-4 text-center">
          <p className="text-[13px] leading-[18px] font-medium text-[#0F3F22]">
            {t.loans.remainingBalance}
          </p>
          <p className="mt-1 text-[28px] leading-[34px] font-semibold text-[#14532D] tabular-nums">
            {formatEur(summary.remainingBalanceCents, lang)}
          </p>
        </div>

        {/* Detail Rows */}
        <div className="mt-4 divide-y divide-[rgba(26,25,22,0.09)]">
          <DetailRow
            label={t.loans.principal}
            value={formatEur(summary.principalCents, lang)}
          />
          <DetailRow
            label={t.loans.interestRate}
            value={`${Math.round(loan.ratePerPeriod * 100)}% / ${
              loan.periodMonths
            } ${t.loans.months} (${summary.billedPeriods} ${
              summary.billedPeriods > 1 ? t.loans.periods : t.loans.period
            })`}
          />
          <DetailRow
            label={t.loans.accruedInterest}
            value={`+${formatEur(summary.totalInterestCents, lang)}`}
          />
          <DetailRow
            label={t.loans.totalOwed}
            value={formatEur(summary.totalOwedCents, lang)}
            strong
          />
          <DetailRow
            label={t.loans.totalRepaid}
            value={`-${formatEur(summary.totalRepaidCents, lang)}`}
          />
        </div>

        {loan.notes ? (
          <div className="mt-4 flex items-start gap-2 border-t border-[rgba(26,25,22,0.09)] pt-3 text-[13px] leading-[18px] text-[#57534E]">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#57534E]" />
            <span>{loan.notes}</span>
          </div>
        ) : null}
      </Card>

      {permissions.canManageLoans && !summary.isFullyRepaid ? (
        <PrimaryButton
          label={t.loans.recordRepayment}
          icon={<CheckCircle2 className="h-[18px] w-[18px]" />}
          onClick={openRepayModal}
          className="w-full"
        />
      ) : null}

      {/* Send Alert Section */}
      {!summary.isFullyRepaid ? (
        <div>
          <SectionHeader title={t.loans.sendAlertTitle} />
          <div className="space-y-2">
            <SecondaryButton
              label={t.loans.sendToBorrower}
              icon={<MessageCircle className="h-[18px] w-[18px]" />}
              onClick={handleSendToBorrower}
              className="w-full"
            />
            <SecondaryButton
              label={t.loans.sendToBureau}
              icon={<Bell className="h-[18px] w-[18px]" />}
              onClick={handleShareToBureau}
              className="w-full"
            />
            <SecondaryButton
              label={t.web.addToCalendar}
              icon={<CalendarPlus className="h-[18px] w-[18px]" />}
              onClick={handleDownloadCalendar}
              className="w-full"
            />
            {feedback ? (
              <p className="text-[13px] leading-[18px] font-medium text-[#166534]">
                {feedback}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Repayment History */}
      <div>
        <SectionHeader title={t.loans.repaymentHistory} />
        {repayments.length === 0 ? (
          <EmptyState
            icon={<Receipt className="h-6 w-6" />}
            message={t.loans.noRepayments}
          />
        ) : (
          <div className="space-y-2">
            {repayments.map((r) => (
              <Card key={r.id}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[16px] leading-[22px] font-semibold text-[#166534] tabular-nums">
                      {formatEur(r.amountCents, lang)}
                    </p>
                    <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76] tabular-nums">
                      {formatDisplayDate(r.paidAt, lang)}
                      {r.note ? ` · ${r.note}` : ''}
                    </p>
                  </div>
                  {permissions.canHardDelete ? (
                    <button
                      type="button"
                      aria-label={t.common.delete}
                      onClick={() => removeLoanRepayment(r.id, loan.id)}
                      className="flex h-[44px] w-[44px] items-center justify-center rounded-[10px] text-[#991B1B] transition hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="h-[18px] w-[18px]" />
                    </button>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {permissions.canHardDelete ? (
        <div className="pt-2">
          <SecondaryButton
            label={t.common.delete}
            icon={<Trash2 className="h-[18px] w-[18px]" />}
            danger
            onClick={handleDeleteLoan}
            className="w-full"
          />
        </div>
      ) : null}

      {/* Record Repayment Modal */}
      <ModalSheet
        open={repayModalOpen}
        onClose={() => setRepayModalOpen(false)}
        title={t.loans.recordRepayment}
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setRepayModalOpen(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleSaveRepayment}
              className="flex-1"
            />
          </div>
        }
      >
        <div className="space-y-3">
          <InputField
            label={`${t.common.amount} (€)`}
            value={repayAmount}
            onValueChange={setRepayAmount}
            inputMode="decimal"
          />
          <SecondaryButton
            label={`${t.loans.payFullRemaining} (${formatEur(
              summary.remainingBalanceCents,
              lang
            )})`}
            onClick={() =>
              setRepayAmount(String(summary.remainingBalanceCents / 100))
            }
            className="w-full"
          />
          <InputField
            label={t.common.date}
            type="date"
            value={repayDate}
            onValueChange={setRepayDate}
          />
          <InputField
            label={t.common.notes}
            value={repayNote}
            onValueChange={setRepayNote}
          />
          {repayError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {repayError}
            </p>
          ) : null}
        </div>
      </ModalSheet>
    </div>
  );
}

function DetailRow({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-2.5 text-[13px] leading-[18px]">
      <span className="text-[#57534E]">{label}</span>
      <span
        className={`tabular-nums ${
          strong ? 'font-semibold text-[#1A1916]' : 'font-medium text-[#57534E]'
        }`}
      >
        {value}
      </span>
    </div>
  );
}
