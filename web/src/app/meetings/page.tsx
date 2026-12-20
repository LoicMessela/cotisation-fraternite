'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  LockOpen,
  PlusCircle,
  RefreshCw,
  Rocket,
  SlidersHorizontal,
  Users,
  Utensils,
  Wallet,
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
import {
  calculateMeetingSummary,
  suggestNextRecipient,
} from '@/domain/meetingMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '@/domain/money';

export default function MeetingsPage() {
  const router = useRouter();
  const {
    settings,
    permissions,
    t,
    members,
    meetings,
    meetingContributions,
    createMeeting,
    updateSettings,
  } = useBook();
  const lang = settings.language;

  // Pre-launch Season Setup state (Super Admin only)
  const [seasonModalVisible, setSeasonModalVisible] = useState(false);
  const [seasonNameInput, setSeasonNameInput] = useState(settings.seasonName);
  const [savingsInput, setSavingsInput] = useState(
    String(settings.monthlySavingsCents / 100)
  );
  const [foodInput, setFoodInput] = useState(String(settings.foodFeeCents / 100));
  const [solidarityInput, setSolidarityInput] = useState(
    String(settings.annualSolidarityCents / 100)
  );
  const [memberCountInput, setMemberCountInput] = useState(
    String(settings.targetMemberCount)
  );
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Create Meeting modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(todayIsoDate());
  const [recipientId, setRecipientId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort(
          (a, b) =>
            a.rotationOrder - b.rotationOrder ||
            a.fullName.localeCompare(b.fullName)
        ),
    [members]
  );

  const receivedCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of meetings) {
      if (m.recipientMemberId) {
        map.set(m.recipientMemberId, (map.get(m.recipientMemberId) ?? 0) + 1);
      }
    }
    return map;
  }, [meetings]);

  const openSeasonSetup = () => {
    if (!permissions.canManageSeasonRules) return;
    setSeasonNameInput(settings.seasonName);
    setSavingsInput(String(settings.monthlySavingsCents / 100));
    setFoodInput(String(settings.foodFeeCents / 100));
    setSolidarityInput(String(settings.annualSolidarityCents / 100));
    setMemberCountInput(String(settings.targetMemberCount));
    setSeasonError(null);
    setSeasonModalVisible(true);
  };

  const handleSaveAndLaunchSeason = async (launch: boolean) => {
    if (!permissions.canManageSeasonRules) return;
    const sCents = parseEurToCents(savingsInput);
    const fCents = parseEurToCents(foodInput);
    const solCents = parseEurToCents(solidarityInput);
    const countNum = parseInt(memberCountInput, 10);
    if (
      sCents === null ||
      fCents === null ||
      solCents === null ||
      !Number.isFinite(countNum) ||
      countNum < 2
    ) {
      setSeasonError(t.common.invalidAmount);
      return;
    }
    await updateSettings({
      seasonName: seasonNameInput.trim() || settings.seasonName,
      monthlySavingsCents: sCents,
      foodFeeCents: fCents,
      annualSolidarityCents: solCents,
      targetMemberCount: countNum,
      seasonLaunched: launch,
    });
    setSeasonModalVisible(false);
    setSeasonError(null);
    if (launch) {
      setFeedbackMessage(t.meetings.seasonLaunchedToast);
    }
  };

  const handlePrepareNewSeason = async () => {
    if (!permissions.canManageSeasonRules) return;
    const confirmed = window.confirm(t.meetings.prepareNewSeasonConfirm);
    if (!confirmed) return;
    await updateSettings({ seasonLaunched: false });
    openSeasonSetup();
  };

  const openCreateModal = () => {
    if (!permissions.canManageMeetings) return;
    const suggested = suggestNextRecipient(members, meetings);
    const today = todayIsoDate();
    const monthLabel = new Intl.DateTimeFormat(
      lang === 'fr' ? 'fr-FR' : 'en-GB',
      {
        month: 'long',
        year: 'numeric',
      }
    ).format(new Date());
    setTitle(
      lang === 'fr' ? `Réunion ${monthLabel}` : `${monthLabel} Meeting`
    );
    setMeetingDate(today);
    setRecipientId(suggested?.id ?? null);
    setNotes('');
    setCreateError(null);
    setModalVisible(true);
  };

  const handleCreate = async () => {
    if (!permissions.canManageMeetings) return;
    if (!title.trim()) {
      setCreateError(t.meetings.meetingTitlePlaceholder);
      return;
    }
    const created = await createMeeting({
      title: title.trim(),
      meetingDate: meetingDate.trim() || todayIsoDate(),
      recipientMemberId: recipientId,
      notes: notes.trim(),
    });
    setModalVisible(false);
    setCreateError(null);
    router.push(`/meetings/${created.id}`);
  };

  return (
    <div className="space-y-4 pb-6">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {feedbackMessage ? (
        <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#EDF5F0] border border-[rgba(20,83,45,0.18)] px-3.5 py-2.5">
          <p className="text-[13px] leading-[18px] font-medium text-[#166534] m-0">
            {feedbackMessage}
          </p>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="min-h-[36px] px-2 text-[12px] font-medium text-[#166534] hover:opacity-75 cursor-pointer bg-transparent border-0"
          >
            {t.common.close}
          </button>
        </div>
      ) : null}

      {/* Season Status & Pre-Launch Setup Card */}
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-[16px] leading-[22px] font-semibold text-[#1A1916] m-0">
              {settings.seasonName}
            </h1>
            <p className="text-[13px] leading-[18px] font-normal text-[#857F76] tabular-nums mt-0.5 mb-0">
              {formatEur(settings.monthlySavingsCents, lang)} ·{' '}
              {formatEur(settings.foodFeeCents, lang)} ·{' '}
              {formatEur(settings.annualSolidarityCents, lang)}/yr
            </p>
          </div>
          <StatusPill
            label={
              settings.seasonLaunched ? t.common.active : t.meetings.waiting
            }
            tone={settings.seasonLaunched ? 'success' : 'warning'}
          />
        </div>

        {permissions.canManageSeasonRules ? (
          <div className="mt-3">
            {!settings.seasonLaunched ? (
              <SecondaryButton
                label={t.meetings.seasonSetupTitle}
                icon={<SlidersHorizontal className="w-[17px] h-[17px]" />}
                onClick={openSeasonSetup}
                className="w-full"
              />
            ) : (
              <SecondaryButton
                label={t.meetings.prepareNewSeason}
                icon={<RefreshCw className="w-[17px] h-[17px]" />}
                onClick={handlePrepareNewSeason}
                className="w-full"
              />
            )}
          </div>
        ) : null}
      </Card>

      {permissions.canManageMeetings ? (
        <PrimaryButton
          label={t.meetings.newMeeting}
          icon={<PlusCircle className="w-[18px] h-[18px]" />}
          onClick={openCreateModal}
          disabled={activeMembers.length === 0}
          className="w-full"
        />
      ) : (
        <SecondaryButton
          label={t.meetings.adminSignInToCreate}
          icon={<LockOpen className="w-[18px] h-[18px]" />}
          href="/settings"
          className="w-full"
        />
      )}

      {activeMembers.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="w-8 h-8" />}
            message={t.common.noMembersYet}
          />
        </Card>
      ) : (
        <>
          {/* Rotation Cycle */}
          <SectionHeader title={t.meetings.rotationTitle} />
          <Card>
            <div className="flex flex-wrap gap-2">
              {activeMembers.map((m) => {
                const count = receivedCounts.get(m.id) ?? 0;
                const done = count > 0;
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[12px] leading-[16px] font-medium tabular-nums border ${
                      done
                        ? 'bg-[#EDF5F0] border-[#166534]/25 text-[#166534]'
                        : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#57534E]'
                    }`}
                  >
                    <span>
                      #{m.rotationOrder} {m.fullName.split(' ')[0]}
                    </span>
                    {done ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Check className="w-4 h-4 text-[#166534]" />
                        {count > 1 ? <span>{count}</span> : null}
                      </span>
                    ) : null}
                  </span>
                );
              })}
            </div>
          </Card>

          {/* Meetings History */}
          <SectionHeader title={t.meetings.title} />
          {meetings.length === 0 ? (
            <Card>
              <EmptyState
                icon={<BookOpen className="w-8 h-8" />}
                message={t.home.noMeetingsYet}
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {meetings.map((mtg) => {
                const summary = calculateMeetingSummary(
                  mtg,
                  members,
                  meetingContributions
                );
                const recipient = members.find(
                  (m) => m.id === mtg.recipientMemberId
                );
                return (
                  <Link
                    key={mtg.id}
                    href={`/meetings/${mtg.id}`}
                    className="block no-underline transition-opacity hover:opacity-90 active:opacity-80"
                  >
                    <Card>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[15px] leading-[20px] font-semibold text-[#1A1916] m-0">
                            {mtg.title}
                          </h3>
                          <p className="text-[13px] leading-[18px] font-normal text-[#857F76] tabular-nums mt-0.5 mb-0">
                            {formatDisplayDate(mtg.meetingDate, lang)}
                            {recipient ? ` · ${recipient.fullName}` : ''}
                          </p>
                        </div>
                        <StatusPill
                          label={
                            mtg.potPaidOut ? t.common.paid : t.meetings.waiting
                          }
                          tone={mtg.potPaidOut ? 'success' : 'warning'}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-[rgba(26,25,22,0.09)]">
                        <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-[#57534E] tabular-nums">
                          <Wallet className="w-4 h-4 text-[#857F76] shrink-0" />
                          <span>
                            {formatEur(summary.collectedPotCents, lang)} /{' '}
                            {formatEur(summary.expectedPotCents, lang)} (
                            {summary.savingsPaidCount}/
                            {summary.savingsExpectedCount})
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-[#57534E] tabular-nums">
                          <Utensils className="w-4 h-4 text-[#857F76] shrink-0" />
                          <span>
                            {formatEur(summary.collectedFoodCents, lang)}
                          </span>
                        </span>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create Meeting Modal */}
      <ModalSheet
        open={modalVisible}
        onClose={() => setModalVisible(false)}
        title={t.meetings.newMeeting}
        footer={
          <div className="flex gap-2.5">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setModalVisible(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.save}
              onClick={handleCreate}
              className="flex-1"
            />
          </div>
        }
      >
        {createError ? (
          <p className="text-[13px] leading-[18px] font-medium text-[#991B1B] bg-[#FDF2F2] rounded-[10px] px-3 py-2 mb-3">
            {createError}
          </p>
        ) : null}

        <InputField
          label={t.meetings.meetingTitleLabel}
          value={title}
          onValueChange={setTitle}
          placeholder={t.meetings.meetingTitlePlaceholder}
        />
        <InputField
          label={t.meetings.meetingDateLabel}
          type="date"
          value={meetingDate}
          onValueChange={setMeetingDate}
        />

        <div className="mb-3">
          <p className="text-[13px] leading-[18px] font-medium text-[#57534E] mb-2 mt-0">
            {t.meetings.recipientLabel}
          </p>
          <div className="flex flex-wrap gap-2">
            {activeMembers.map((m) => {
              const selected = recipientId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRecipientId(m.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-[10px] text-[13px] leading-[18px] font-medium tabular-nums border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#14532D] border-[#14532D] text-white'
                      : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#1A1916] hover:bg-[#E7E2D8]'
                  }`}
                >
                  #{m.rotationOrder} {m.fullName}
                </button>
              );
            })}
          </div>
        </div>

        <InputField
          label={t.common.notes}
          value={notes}
          onValueChange={setNotes}
          multiline
          rows={3}
        />
      </ModalSheet>

      {/* Pre-Launch Season Setup Modal (Super Admin Only) */}
      <ModalSheet
        open={seasonModalVisible}
        onClose={() => setSeasonModalVisible(false)}
        title={t.meetings.seasonSetupTitle}
        footer={
          <div className="flex gap-2.5">
            <SecondaryButton
              label={t.common.save}
              onClick={() => handleSaveAndLaunchSeason(false)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.meetings.launchSeason}
              icon={<Rocket className="w-[17px] h-[17px]" />}
              onClick={() => handleSaveAndLaunchSeason(true)}
              className="flex-1"
            />
          </div>
        }
      >
        <p className="text-[13px] leading-[18px] font-normal text-[#857F76] mt-0 mb-4">
          {t.meetings.seasonSetupHint}
        </p>

        {seasonError ? (
          <p className="text-[13px] leading-[18px] font-medium text-[#991B1B] bg-[#FDF2F2] rounded-[10px] px-3 py-2 mb-3">
            {seasonError}
          </p>
        ) : null}

        <InputField
          label={t.meetings.seasonNameLabel}
          value={seasonNameInput}
          onValueChange={setSeasonNameInput}
          placeholder="Season 2026–2027"
        />
        <InputField
          label={t.settings.monthlySavings}
          value={savingsInput}
          onValueChange={setSavingsInput}
          inputMode="decimal"
        />
        <InputField
          label={t.settings.foodFee}
          value={foodInput}
          onValueChange={setFoodInput}
          inputMode="decimal"
        />
        <InputField
          label={t.settings.annualSolidarity}
          value={solidarityInput}
          onValueChange={setSolidarityInput}
          inputMode="decimal"
        />
        <InputField
          label={t.settings.targetMemberCount}
          value={memberCountInput}
          onValueChange={setMemberCountInput}
          inputMode="numeric"
        />
      </ModalSheet>
    </div>
  );
}
