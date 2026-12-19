'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Pencil,
  PieChart,
  Printer,
  Share2,
  Trash2,
  Trophy,
  Users,
  Utensils,
  XCircle,
} from 'lucide-react';
import {
  Card,
  InputField,
  ModalSheet,
  PrimaryButton,
  ReadOnlyBanner,
  SecondaryButton,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import {
  calculateMeetingSummary,
  type MemberMeetingStatus,
} from '@/domain/meetingMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '@/domain/money';
import type { SplitContributor } from '@/domain/types';
import {
  buildMeetingWhatsAppText,
  printMeetingPdf,
  shareTextOrWhatsApp,
} from '@/services/webExport';

export default function MeetingDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();

  const {
    settings,
    permissions,
    t,
    members,
    meetings,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    updateMeeting,
    removeMeeting,
    saveMeetingContribution,
  } = useBook();

  const lang = settings.language;
  const meeting = meetings.find((m) => m.id === id);

  const [editingStatus, setEditingStatus] =
    useState<MemberMeetingStatus | null>(null);
  const [savingsInput, setSavingsInput] = useState('');
  const [foodInput, setFoodInput] = useState('');
  const [paidAtInput, setPaidAtInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [editMode, setEditMode] = useState<'full' | 'split'>('full');
  const [splitRows, setSplitRows] = useState<
    Array<{ name: string; amount: string }>
  >([]);
  const [editError, setEditError] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const summary = useMemo(() => {
    if (!meeting) return null;
    return calculateMeetingSummary(meeting, members, meetingContributions);
  }, [meeting, members, meetingContributions]);

  const solidarityBalanceCents = useMemo(() => {
    const collected = solidarityContributions.reduce(
      (s, c) => s + c.amountCents,
      0
    );
    const payouts = solidarityPayouts.reduce((s, p) => s + p.amountCents, 0);
    return collected - payouts;
  }, [solidarityContributions, solidarityPayouts]);

  if (!meeting || !summary) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-[14px] leading-[20px] font-normal text-[#857F76]">
          {lang === 'fr' ? 'Réunion introuvable.' : 'Meeting not found.'}
        </p>
        <SecondaryButton
          label={t.meetings.title}
          href="/meetings"
          icon={<ArrowLeft className="w-4 h-4" />}
        />
      </div>
    );
  }

  const recipient = members.find((m) => m.id === meeting.recipientMemberId);

  const toggleSavings = async (row: MemberMeetingStatus) => {
    if (!permissions.canManageMeetings || row.savingsStatus === 'exempt') return;
    const nextSavings =
      row.paidSavingsCents >= row.expectedSavingsCents
        ? 0
        : row.expectedSavingsCents;
    await saveMeetingContribution({
      meetingId: meeting.id,
      memberId: row.member.id,
      savingsPaidCents: nextSavings,
      foodPaidCents: row.paidFoodCents,
    });
  };

  const toggleFood = async (row: MemberMeetingStatus) => {
    if (!permissions.canManageMeetings || row.foodStatus === 'exempt') return;
    const nextFood =
      row.paidFoodCents >= row.expectedFoodCents ? 0 : row.expectedFoodCents;
    await saveMeetingContribution({
      meetingId: meeting.id,
      memberId: row.member.id,
      savingsPaidCents: row.paidSavingsCents,
      foodPaidCents: nextFood,
    });
  };

  const openEditModal = (row: MemberMeetingStatus) => {
    if (!permissions.canManageMeetings) return;
    setEditingStatus(row);
    setSavingsInput(String(row.paidSavingsCents / 100));
    setFoodInput(String(row.paidFoodCents / 100));
    setPaidAtInput(row.contribution?.paidAt ?? todayIsoDate());
    setNoteInput(row.contribution?.note ?? '');
    setEditError(null);

    const existingSplits = row.contribution?.splitDetails ?? [];
    if (existingSplits.length > 1) {
      setEditMode('split');
      setSplitRows(
        existingSplits.map((s) => ({
          name: s.name,
          amount: String(s.amountCents / 100),
        }))
      );
    } else {
      setEditMode('full');
      setSplitRows([
        {
          name: row.member.fullName,
          amount: String(row.expectedSavingsCents / 200),
        },
        {
          name: '',
          amount: String(row.expectedSavingsCents / 200),
        },
      ]);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingStatus || !permissions.canManageMeetings) return;
    const fCents = parseEurToCents(foodInput);
    if (fCents === null) {
      setEditError(t.common.invalidAmount);
      return;
    }

    let sCents: number | null = null;
    let splitDetails: SplitContributor[] = [];

    if (editMode === 'split') {
      const parsed: SplitContributor[] = [];
      for (const r of splitRows) {
        const amt = parseEurToCents(r.amount);
        if (amt === null || amt <= 0) {
          setEditError(t.common.invalidAmount);
          return;
        }
        parsed.push({
          name: r.name.trim() || editingStatus.member.fullName,
          amountCents: amt,
        });
      }
      splitDetails = parsed;
      sCents = parsed.reduce((sum, item) => sum + item.amountCents, 0);
    } else {
      sCents = parseEurToCents(savingsInput);
      if (sCents === null) {
        setEditError(t.common.invalidAmount);
        return;
      }
      splitDetails = [];
    }

    await saveMeetingContribution({
      meetingId: meeting.id,
      memberId: editingStatus.member.id,
      savingsPaidCents: sCents,
      foodPaidCents: fCents,
      paidAt: paidAtInput.trim() || todayIsoDate(),
      note: noteInput,
      splitDetails,
    });
    setEditingStatus(null);
    setEditError(null);
  };

  const togglePotPaidOut = async () => {
    if (!permissions.canManageMeetings) return;
    await updateMeeting({
      ...meeting,
      potPaidOut: !meeting.potPaidOut,
      potPaidOutAt: !meeting.potPaidOut ? todayIsoDate() : null,
    });
  };

  const handleShareText = async () => {
    const text = buildMeetingWhatsAppText(
      settings.groupName,
      meeting,
      summary,
      recipient?.fullName ?? '',
      lang,
      solidarityBalanceCents
    );
    const result = await shareTextOrWhatsApp(text);
    if (result === 'clipboard') {
      setShareFeedback(
        lang === 'fr'
          ? 'Résumé copié dans le presse-papiers'
          : 'Summary copied to clipboard'
      );
    }
  };

  const handlePrintPdf = () => {
    printMeetingPdf(
      settings.groupName,
      meeting,
      summary,
      recipient?.fullName ?? '',
      lang,
      solidarityBalanceCents
    );
  };

  const handleDelete = async () => {
    if (!permissions.canHardDelete) return;
    const confirmed = window.confirm(t.meetings.deleteMeetingConfirm);
    if (!confirmed) return;
    await removeMeeting(meeting.id);
    router.push('/meetings');
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/meetings"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-2 -ml-2 rounded-[10px] text-[14px] leading-[20px] font-medium text-[#57534E] hover:bg-[#EFECE5] no-underline transition-colors"
        >
          <ArrowLeft className="w-[18px] h-[18px]" />
          <span>{t.meetings.title}</span>
        </Link>
      </div>

      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {shareFeedback ? (
        <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#EDF5F0] border border-[rgba(20,83,45,0.18)] px-3.5 py-2.5">
          <p className="text-[13px] leading-[18px] font-medium text-[#166534] m-0">
            {shareFeedback}
          </p>
          <button
            type="button"
            onClick={() => setShareFeedback(null)}
            className="min-h-[36px] px-2 text-[12px] font-medium text-[#166534] hover:opacity-75 cursor-pointer bg-transparent border-0"
          >
            {t.common.close}
          </button>
        </div>
      ) : null}

      {/* Summary Card */}
      <Card>
        <h1 className="text-[19px] leading-[25px] font-semibold text-[#1A1916] m-0">
          {meeting.title}
        </h1>
        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[13px] leading-[18px] font-normal text-[#857F76] tabular-nums">
          <span>{formatDisplayDate(meeting.meetingDate, lang)}</span>
          {recipient ? (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-[#57534E]">
                <Trophy className="w-4 h-4 text-[#857F76] shrink-0" />
                <span>{recipient.fullName}</span>
              </span>
            </>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="rounded-[10px] bg-[#EFECE5] border border-[rgba(26,25,22,0.09)] p-3 min-w-0">
            <p className="text-[12px] leading-[16px] font-medium text-[#857F76] m-0">
              {t.meetings.savingsPot}
            </p>
            <p className="text-[18px] leading-[24px] font-semibold text-[#1A1916] tabular-nums mt-1 mb-0">
              {formatEur(summary.collectedPotCents, lang)}
            </p>
            <p className="text-[12px] leading-[16px] font-normal text-[#57534E] tabular-nums mt-0.5 mb-0">
              / {formatEur(summary.expectedPotCents, lang)} (
              {summary.savingsPaidCount}/{summary.savingsExpectedCount})
            </p>
          </div>

          <div className="rounded-[10px] bg-[#EFECE5] border border-[rgba(26,25,22,0.09)] p-3 min-w-0">
            <p className="text-[12px] leading-[16px] font-medium text-[#857F76] m-0">
              {t.meetings.foodFund}
            </p>
            <p className="text-[18px] leading-[24px] font-semibold text-[#1A1916] tabular-nums mt-1 mb-0">
              {formatEur(summary.collectedFoodCents, lang)}
            </p>
            <p className="text-[12px] leading-[16px] font-normal text-[#57534E] tabular-nums mt-0.5 mb-0">
              / {formatEur(summary.expectedFoodCents, lang)} (
              {summary.foodPaidCount}/{summary.foodExpectedCount})
            </p>
          </div>
        </div>

        {/* Pot Payout Toggle */}
        <button
          type="button"
          onClick={togglePotPaidOut}
          disabled={!permissions.canManageMeetings}
          className={`w-full mt-3 min-h-[44px] px-3.5 py-2.5 rounded-[10px] border flex items-center justify-center gap-2 text-[14px] leading-[20px] font-medium transition-opacity ${
            meeting.potPaidOut
              ? 'bg-[#EDF5F0] border-[#166534]/30 text-[#166534]'
              : 'bg-[#FEF6E7] border-[#9A5B13]/30 text-[#9A5B13]'
          } ${
            permissions.canManageMeetings
              ? 'cursor-pointer hover:opacity-90 active:opacity-80'
              : 'cursor-default'
          }`}
        >
          {meeting.potPaidOut ? (
            <CheckCircle2 className="w-[18px] h-[18px] shrink-0" />
          ) : (
            <Clock className="w-[18px] h-[18px] shrink-0" />
          )}
          <span>
            {meeting.potPaidOut
              ? t.meetings.potPaidOut
              : permissions.canManageMeetings
              ? t.meetings.markPotPaid
              : t.meetings.potPending}
          </span>
        </button>

        {/* Share & Print PDF Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-3">
          <SecondaryButton
            label={t.meetings.shareWhatsApp}
            icon={<Share2 className="w-[17px] h-[17px]" />}
            onClick={handleShareText}
            className="w-full"
          />
          <SecondaryButton
            label={t.web.printPdf}
            icon={<Printer className="w-[17px] h-[17px]" />}
            onClick={handlePrintPdf}
            className="w-full"
          />
        </div>
      </Card>

      {permissions.canManageMeetings ? (
        <p className="text-[12px] leading-[17px] font-normal text-[#857F76] m-0 px-0.5">
          {t.meetings.tapHint}
        </p>
      ) : null}

      {/* Member Checklist */}
      <div className="space-y-2.5">
        {summary.memberStatuses.map((row) => {
          const savingsPaid = row.savingsStatus === 'paid';
          const savingsPartial = row.savingsStatus === 'partial';
          const savingsExempt = row.savingsStatus === 'exempt';

          const foodPaid = row.foodStatus === 'paid';
          const foodPartial = row.foodStatus === 'partial';
          const foodExempt = row.foodStatus === 'exempt';

          return (
            <Card key={row.member.id} className="p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
                      #{row.member.rotationOrder} {row.member.fullName}
                    </span>
                    {row.isRecipient ? (
                      <StatusPill label={t.common.exempt} tone="info" />
                    ) : null}
                    {row.savingsStatus !== 'exempt' ? (
                      <StatusPill
                        label={
                          row.isSplitContribution
                            ? `${t.common.splitContribution}${
                                (row.contribution?.splitDetails?.length ?? 0) >
                                1
                                  ? ` (${row.contribution?.splitDetails.length})`
                                  : ''
                              }`
                            : t.common.fullContribution
                        }
                        tone={row.isSplitContribution ? 'warning' : 'neutral'}
                      />
                    ) : null}
                    {row.contribution?.paidAt &&
                    (row.paidSavingsCents > 0 || row.paidFoodCents > 0) ? (
                      <span className="inline-flex items-center rounded-[8px] bg-[#EDF5F0] px-2 py-0.5 text-[12px] leading-[16px] font-medium text-[#14532D] tabular-nums">
                        {t.common.paidOn}{' '}
                        {formatDisplayDate(row.contribution.paidAt, lang)}
                      </span>
                    ) : null}
                  </div>

                  {row.contribution?.splitDetails &&
                  row.contribution.splitDetails.length > 1 ? (
                    <div className="flex items-start gap-1.5 mt-1.5">
                      <Users className="w-4 h-4 text-[#857F76] shrink-0 mt-0.5" />
                      <p className="text-[12px] leading-[17px] font-medium text-[#9A5B13] tabular-nums m-0">
                        {row.contribution.splitDetails
                          .map(
                            (d) =>
                              `${d.name} (${formatEur(d.amountCents, lang)})`
                          )
                          .join(' + ')}
                      </p>
                    </div>
                  ) : null}

                  {row.contribution?.note ? (
                    <div className="flex items-start gap-1.5 mt-1.5">
                      <FileText className="w-4 h-4 text-[#857F76] shrink-0 mt-0.5" />
                      <p className="text-[12px] leading-[17px] font-normal text-[#57534E] m-0">
                        {row.contribution.note}
                      </p>
                    </div>
                  ) : null}
                </div>

                {permissions.canManageMeetings ? (
                  <button
                    type="button"
                    onClick={() => openEditModal(row)}
                    aria-label={t.meetings.editContribution}
                    className="w-11 h-11 -mr-1.5 -mt-1 flex items-center justify-center rounded-[10px] text-[#57534E] hover:bg-[#EFECE5] transition-colors cursor-pointer shrink-0 bg-transparent border-0"
                  >
                    <Pencil className="w-[17px] h-[17px]" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5 mt-3">
                {/* Savings 500 € Chip */}
                <button
                  type="button"
                  onClick={() => toggleSavings(row)}
                  disabled={!permissions.canManageMeetings || savingsExempt}
                  className={`min-h-[44px] px-3 py-2 rounded-[10px] border flex items-center justify-center gap-1.5 text-[13px] leading-[18px] font-medium tabular-nums transition-opacity ${
                    savingsPaid
                      ? 'bg-[#EDF5F0] border-[#14532D]/35 text-[#14532D]'
                      : savingsPartial
                      ? 'bg-[#FEF6E7] border-[#9A5B13]/35 text-[#9A5B13]'
                      : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#57534E]'
                  } ${savingsExempt ? 'opacity-60' : ''} ${
                    permissions.canManageMeetings && !savingsExempt
                      ? 'cursor-pointer hover:opacity-90 active:opacity-80'
                      : 'cursor-default'
                  }`}
                >
                  {savingsPaid ? (
                    <CheckCircle2 className="w-4 h-4 text-[#14532D] shrink-0" />
                  ) : savingsPartial ? (
                    <PieChart className="w-4 h-4 text-[#9A5B13] shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#857F76] shrink-0" />
                  )}
                  <span className="truncate">
                    {savingsExempt
                      ? t.common.exempt
                      : savingsPartial
                      ? `${formatEur(row.paidSavingsCents, lang)} / ${formatEur(
                          row.expectedSavingsCents,
                          lang
                        )}`
                      : formatEur(row.expectedSavingsCents, lang)}
                  </span>
                </button>

                {/* Food 10 € Chip */}
                <button
                  type="button"
                  onClick={() => toggleFood(row)}
                  disabled={!permissions.canManageMeetings || foodExempt}
                  className={`min-h-[44px] px-3 py-2 rounded-[10px] border flex items-center justify-center gap-1.5 text-[13px] leading-[18px] font-medium tabular-nums transition-opacity ${
                    foodPaid
                      ? 'bg-[#EDF5F0] border-[#14532D]/35 text-[#14532D]'
                      : foodPartial
                      ? 'bg-[#FEF6E7] border-[#9A5B13]/35 text-[#9A5B13]'
                      : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#57534E]'
                  } ${foodExempt ? 'opacity-60' : ''} ${
                    permissions.canManageMeetings && !foodExempt
                      ? 'cursor-pointer hover:opacity-90 active:opacity-80'
                      : 'cursor-default'
                  }`}
                >
                  <Utensils
                    className={`w-4 h-4 shrink-0 ${
                      foodPaid
                        ? 'text-[#14532D]'
                        : foodPartial
                        ? 'text-[#9A5B13]'
                        : 'text-[#857F76]'
                    }`}
                  />
                  <span className="truncate">
                    {foodExempt
                      ? t.common.exempt
                      : formatEur(row.expectedFoodCents, lang)}
                  </span>
                </button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Delete Meeting (Super Admin Only) */}
      {permissions.canHardDelete ? (
        <div className="pt-2">
          <SecondaryButton
            label={t.common.delete}
            icon={<Trash2 className="w-[17px] h-[17px]" />}
            danger
            onClick={handleDelete}
            className="w-full"
          />
        </div>
      ) : null}

      {/* Edit Contribution Modal */}
      <ModalSheet
        open={Boolean(editingStatus)}
        onClose={() => setEditingStatus(null)}
        title={editingStatus?.member.fullName ?? t.meetings.editContribution}
        footer={
          <div className="flex gap-2.5">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setEditingStatus(null)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleSaveEdit}
              className="flex-1"
            />
          </div>
        }
      >
        {editError ? (
          <p className="text-[13px] leading-[18px] font-medium text-[#991B1B] bg-[#FDF2F2] rounded-[10px] px-3 py-2 mb-3">
            {editError}
          </p>
        ) : null}

        <div className="mb-3">
          <p className="text-[13px] leading-[18px] font-medium text-[#57534E] mb-1.5 mt-0">
            {t.meetings.contributionModeLabel}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEditMode('full')}
              className={`min-h-[44px] rounded-[10px] border text-[13px] leading-[18px] font-medium transition-colors cursor-pointer ${
                editMode === 'full'
                  ? 'bg-[#14532D] border-[#14532D] text-white'
                  : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#1A1916]'
              }`}
            >
              {t.common.fullContribution}
            </button>
            <button
              type="button"
              onClick={() => setEditMode('split')}
              className={`min-h-[44px] rounded-[10px] border text-[13px] leading-[18px] font-medium transition-colors cursor-pointer ${
                editMode === 'split'
                  ? 'bg-[#14532D] border-[#14532D] text-white'
                  : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#1A1916]'
              }`}
            >
              {t.common.splitContribution}
            </button>
          </div>
        </div>

        {editMode === 'full' ? (
          <InputField
            label={t.meetings.savingsPaidLabel}
            value={savingsInput}
            onValueChange={setSavingsInput}
            inputMode="decimal"
          />
        ) : (
          <div className="mb-3">
            <p className="text-[13px] leading-[18px] font-medium text-[#57534E] mb-2 mt-0">
              {t.meetings.splitContributorsLabel}
            </p>
            <div className="space-y-1">
              {splitRows.map((sr, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <div className="flex-[2] min-w-0">
                    <InputField
                      label={`#${idx + 1}`}
                      value={sr.name}
                      onValueChange={(txt) =>
                        setSplitRows((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, name: txt } : p
                          )
                        )
                      }
                      placeholder={t.meetings.contributorNamePlaceholder}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <InputField
                      label="€"
                      value={sr.amount}
                      onValueChange={(txt) =>
                        setSplitRows((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, amount: txt } : p
                          )
                        )
                      }
                      inputMode="decimal"
                    />
                  </div>
                  {splitRows.length > 2 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSplitRows((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      aria-label={t.common.delete}
                      className="w-11 h-11 mt-6 flex items-center justify-center rounded-[10px] text-[#991B1B] hover:bg-[#FDF2F2] cursor-pointer shrink-0 bg-transparent border-0"
                    >
                      <XCircle className="w-[18px] h-[18px]" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
            <SecondaryButton
              label={t.meetings.addContributor}
              onClick={() =>
                setSplitRows((prev) => [...prev, { name: '', amount: '' }])
              }
              className="w-full mt-1"
            />
          </div>
        )}

        <InputField
          label={t.meetings.foodPaidLabel}
          value={foodInput}
          onValueChange={setFoodInput}
          inputMode="decimal"
        />
        <InputField
          label={t.meetings.paymentDateLabel}
          type="date"
          value={paidAtInput}
          onValueChange={setPaidAtInput}
        />
        <InputField
          label={t.common.notes}
          value={noteInput}
          onValueChange={setNoteInput}
        />
      </ModalSheet>
    </div>
  );
}
