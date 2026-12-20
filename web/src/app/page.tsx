'use client';

import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Download,
  Heart,
  ListChecks,
  LockOpen,
  Plus,
  Share2,
  Sparkles,
  User,
  Utensils,
} from 'lucide-react';
import {
  Card,
  EmptyState,
  LedgerRow,
  PrimaryButton,
  ProgressBar,
  ReadOnlyBanner,
  SecondaryButton,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { calculateMeetingSummary } from '@/domain/meetingMath';
import { formatDisplayDate, formatEur, todayIsoDate } from '@/domain/money';
import { buildSessionRecap } from '@/domain/sessionRecap';
import {
  buildMeetingWhatsAppText,
  shareTextOrWhatsApp,
} from '@/services/webExport';

export default function HomePage() {
  const {
    settings,
    permissions,
    syncStatus,
    t,
    members,
    meetings,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
    loadSampleData,
  } = useBook();

  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    null
  );
  const [loadingSample, setLoadingSample] = useState(false);

  const lang = settings.language;

  const selectedIndex = useMemo(() => {
    if (meetings.length === 0) return -1;
    if (selectedMeetingId) {
      const idx = meetings.findIndex((m) => m.id === selectedMeetingId);
      if (idx !== -1) return idx;
    }
    return 0;
  }, [meetings, selectedMeetingId]);

  const selectedMeeting =
    selectedIndex >= 0 ? meetings[selectedIndex] : null;

  const recap = useMemo(() => {
    if (!selectedMeeting) return null;
    return buildSessionRecap({
      meeting: selectedMeeting,
      members,
      meetingContributions,
      solidarityContributions,
      solidarityPayouts,
      loans,
      loanRepayments,
      asOfDate: todayIsoDate(),
      alertDaysBefore: settings.alertDaysBefore,
    });
  }, [
    selectedMeeting,
    members,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
    settings.alertDaysBefore,
  ]);

  const sessionLoanSummaryText = useMemo(() => {
    if (!recap) return null;
    const parts: string[] = [];
    if (recap.sessionLoansIssued.length > 0) {
      const totalIssued = recap.sessionLoansIssued.reduce(
        (sum, l) => sum + l.principalCents,
        0
      );
      parts.push(
        `${t.recap.issuedThisSession}: ${formatEur(totalIssued, lang)}`
      );
    }
    if (recap.sessionRepayments.length > 0) {
      const totalRepaid = recap.sessionRepayments.reduce(
        (sum, r) => sum + r.amountCents,
        0
      );
      parts.push(
        `${t.recap.repaidThisSession}: ${formatEur(totalRepaid, lang)}`
      );
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }, [recap, lang, t.recap.issuedThisSession, t.recap.repaidThisSession]);

  const syncIndicator = useMemo(() => {
    switch (syncStatus) {
      case 'syncing':
        return { dot: '#1E40AF', label: t.sync.syncing };
      case 'offline':
      case 'error':
        return { dot: '#9A5B13', label: t.sync.offlineSaved };
      case 'synced':
      case 'idle':
      default:
        return { dot: '#166534', label: t.sync.synced };
    }
  }, [syncStatus, t.sync.syncing, t.sync.offlineSaved, t.sync.synced]);

  const canGoOlder = selectedIndex >= 0 && selectedIndex < meetings.length - 1;
  const canGoNewer = selectedIndex > 0;

  const handleGoOlder = () => {
    if (!canGoOlder) return;
    setSelectedMeetingId(meetings[selectedIndex + 1].id);
  };

  const handleGoNewer = () => {
    if (!canGoNewer) return;
    setSelectedMeetingId(meetings[selectedIndex - 1].id);
  };

  const handleShareSelected = async () => {
    if (!selectedMeeting || !recap) return;
    const summary = calculateMeetingSummary(
      selectedMeeting,
      members,
      meetingContributions
    );
    const text = buildMeetingWhatsAppText(
      settings.groupName,
      selectedMeeting,
      summary,
      recap.recipientName ?? '',
      lang,
      recap.pocketBalanceCents
    );
    await shareTextOrWhatsApp(text);
  };

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await loadSampleData();
    } finally {
      setLoadingSample(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} className="mb-0" />
      ) : null}

      {settings.cloudGroupId ? (
        <Link
          href="/sync"
          className="flex items-center justify-between gap-2 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#FFFFFF] border border-[rgba(26,25,22,0.09)] hover:opacity-85 transition-opacity"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: syncIndicator.dot }}
            />
            <span className="text-[13px] leading-[18px] font-medium text-[#1A1916] truncate">
              {syncIndicator.label}
            </span>
            {settings.cloudInviteCode ? (
              <span className="text-[13px] leading-[18px] font-normal text-[#57534E] tabular-nums truncate">
                · {settings.cloudInviteCode}
              </span>
            ) : null}
          </div>
          <ChevronRight className="w-4 h-4 text-[#857F76] shrink-0" />
        </Link>
      ) : null}

      {!selectedMeeting || !recap ? (
        <div className="flex flex-col gap-4">
          <Card>
            <EmptyState
              icon={<BookOpen className="w-8 h-8" strokeWidth={1.7} />}
              message={
                members.length === 0
                  ? t.web.emptyHint
                  : t.recap.noMeetingsHint
              }
            />
            {members.length === 0 ? (
              <div className="mt-2 pt-3 border-t border-[rgba(26,25,22,0.09)] flex flex-col gap-2.5">
                <p className="text-[13px] leading-[18px] font-medium text-[#1A1916] text-center m-0">
                  {t.web.emptyWelcome}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <PrimaryButton
                    label={t.sync.joinGroup}
                    icon={<CloudDownload className="w-[18px] h-[18px]" />}
                    href="/sync"
                    className="w-full"
                  />
                  <SecondaryButton
                    label={t.web.importBackupFile}
                    icon={<Download className="w-[17px] h-[17px]" />}
                    href="/settings"
                    className="w-full"
                  />
                  <SecondaryButton
                    label={t.settings.loadSample}
                    icon={<Sparkles className="w-[17px] h-[17px]" />}
                    onClick={() => void handleLoadSample()}
                    disabled={loadingSample}
                    className="w-full"
                  />
                </div>
              </div>
            ) : (
              <div className="mt-2 flex justify-center">
                {permissions.canManageMeetings ? (
                  <PrimaryButton
                    label={t.home.newMeeting}
                    icon={<Plus className="w-[18px] h-[18px]" />}
                    href="/meetings"
                  />
                ) : (
                  <SecondaryButton
                    label={t.meetings.adminSignInToCreate}
                    icon={<LockOpen className="w-[18px] h-[18px]" />}
                    href="/settings"
                  />
                )}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Session Switcher */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleGoOlder}
              disabled={!canGoOlder}
              aria-label="Previous session"
              className={`w-11 h-11 rounded-[10px] border flex items-center justify-center shrink-0 transition-opacity ${
                canGoOlder
                  ? 'bg-[#FFFFFF] border-[rgba(26,25,22,0.14)] text-[#1A1916] cursor-pointer hover:opacity-80'
                  : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#857F76] opacity-55 cursor-not-allowed'
              }`}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1 text-center px-1">
              <h1 className="text-[17px] leading-[22px] font-semibold text-[#1A1916] truncate m-0">
                {selectedMeeting.title}
              </h1>
              <p className="text-[13px] leading-[18px] font-normal text-[#57534E] tabular-nums mt-0.5 m-0">
                {formatDisplayDate(selectedMeeting.meetingDate, lang)}
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoNewer}
              disabled={!canGoNewer}
              aria-label="Next session"
              className={`w-11 h-11 rounded-[10px] border flex items-center justify-center shrink-0 transition-opacity ${
                canGoNewer
                  ? 'bg-[#FFFFFF] border-[rgba(26,25,22,0.14)] text-[#1A1916] cursor-pointer hover:opacity-80'
                  : 'bg-[#EFECE5] border-[rgba(26,25,22,0.09)] text-[#857F76] opacity-55 cursor-not-allowed'
              }`}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Hero Beneficiary Handoff Card */}
          <Link
            href={`/meetings/${selectedMeeting.id}`}
            className="block hover:opacity-95 transition-opacity"
          >
            <Card>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] leading-[18px] font-medium text-[#57534E]">
                  {t.recap.beneficiaryHandoff}
                </span>
                <StatusPill
                  label={
                    recap.potPaidOut ? t.recap.paidOut : t.recap.pendingPayout
                  }
                  tone={recap.potPaidOut ? 'success' : 'warning'}
                />
              </div>

              <div className="flex items-baseline flex-wrap gap-x-1.5 mt-2">
                <span className="text-[30px] leading-[36px] font-semibold tracking-[-0.4px] text-[#1A1916] tabular-nums">
                  {formatEur(recap.collectedPotCents, lang)}
                </span>
                <span className="text-[16px] leading-[22px] font-normal text-[#857F76] tabular-nums">
                  / {formatEur(recap.expectedPotCents, lang)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 mt-2">
                <User className="w-4 h-4 text-[#57534E] shrink-0" />
                <span className="text-[15px] leading-[21px] font-medium text-[#57534E] truncate">
                  {recap.recipientName ?? t.recap.noRecipient}
                </span>
              </div>

              <div className="mt-3">
                <ProgressBar ratio={recap.completionRatio} height={6} />
              </div>

              <div className="mt-3 pt-3 border-t border-[rgba(26,25,22,0.09)]">
                <p className="text-[13px] leading-[18px] font-normal text-[#57534E] tabular-nums m-0">
                  {recap.contributedCount} {t.recap.contributedOf}{' '}
                  {recap.expectedCount} · {recap.fullCount} {t.recap.fullLabel}{' '}
                  · {recap.splitCount} {t.recap.splitLabel}
                </p>
              </div>
            </Card>
          </Link>

          {/* Two-Column Compact Strip: Food Fund + Solidarity Pocket */}
          <div className="grid grid-cols-2 gap-2.5 items-stretch">
            <Link
              href={`/meetings/${selectedMeeting.id}`}
              className="flex min-w-0 hover:opacity-92 transition-opacity"
            >
              <Card className="flex-1 min-w-0 p-3.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Utensils className="w-4 h-4 text-[#57534E] shrink-0" />
                  <span className="text-[13px] leading-[18px] font-medium text-[#57534E] truncate">
                    {t.recap.foodFund}
                  </span>
                </div>
                <p className="text-[20px] leading-[26px] font-semibold text-[#1A1916] tabular-nums mt-2 m-0">
                  {formatEur(recap.collectedFoodCents, lang)}
                </p>
                <p className="text-[12px] leading-[17px] font-normal text-[#857F76] tabular-nums mt-1 m-0">
                  {recap.foodPaidCount} {t.recap.contributedOf}{' '}
                  {recap.foodExpectedCount} {t.recap.forHost}
                </p>
              </Card>
            </Link>

            <Link
              href="/solidarity"
              className="flex min-w-0 hover:opacity-92 transition-opacity"
            >
              <Card className="flex-1 min-w-0 p-3.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Heart className="w-4 h-4 text-[#14532D] shrink-0" />
                  <span className="text-[13px] leading-[18px] font-medium text-[#57534E] truncate">
                    {t.recap.solidarityPocket}
                  </span>
                </div>
                <p className="text-[20px] leading-[26px] font-semibold text-[#14532D] tabular-nums mt-2 m-0">
                  {formatEur(recap.pocketBalanceCents, lang)}
                </p>
                {recap.hasSessionPocketContributors ? (
                  <div className="mt-1 flex flex-col gap-0.5 min-w-0">
                    {recap.sessionPocketContributors.map((c) => (
                      <p
                        key={c.id}
                        className="text-[12px] leading-[17px] font-medium text-[#14532D] tabular-nums truncate m-0"
                      >
                        {c.memberName} +{formatEur(c.amountCents, lang)}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] leading-[17px] font-normal text-[#857F76] mt-1 m-0">
                    {t.recap.noPocketContributions}
                  </p>
                )}
              </Card>
            </Link>
          </div>

          {/* Pending Contributions Card */}
          <Card>
            <div className="flex items-center justify-between gap-2 mb-1">
              <h2 className="text-[15px] leading-[21px] font-semibold text-[#1A1916] m-0">
                {t.recap.pendingContributions}
              </h2>
              {recap.pendingMembers.length > 0 ? (
                <span className="text-[13px] leading-[18px] font-medium text-[#857F76] tabular-nums">
                  {recap.pendingMembers.length}
                </span>
              ) : null}
            </div>

            {recap.pendingMembers.length === 0 ? (
              <div className="flex items-center gap-2 pt-1">
                <CheckCircle2 className="w-[18px] h-[18px] text-[#166534] shrink-0" />
                <span className="text-[14px] leading-[20px] font-medium text-[#166534]">
                  {t.recap.allPaidQuiet}
                </span>
              </div>
            ) : (
              <div className="mt-1">
                {recap.pendingMembers.map((pm, idx) => (
                  <LedgerRow
                    key={pm.memberId}
                    label={
                      pm.status === 'partial'
                        ? `${pm.memberName} (${t.common.partial})`
                        : pm.memberName
                    }
                    value={`${formatEur(pm.missingCents, lang)} ${t.recap.remaining}`}
                    valueColor={pm.status === 'partial' ? '#9A5B13' : '#1A1916'}
                    href={`/meetings/${selectedMeeting.id}`}
                    showDivider={idx < recap.pendingMembers.length - 1}
                  />
                ))}
              </div>
            )}
          </Card>

          {/* Active Loans Card */}
          <Card>
            <Link
              href="/loans"
              className="flex items-center justify-between gap-2 min-h-[44px] hover:opacity-80 transition-opacity"
            >
              <div className="min-w-0 flex-1">
                <h2 className="text-[15px] leading-[21px] font-semibold text-[#1A1916] m-0">
                  {t.recap.activeLoans}
                </h2>
                <p className="text-[13px] leading-[19px] font-normal text-[#57534E] tabular-nums mt-0.5 m-0">
                  {recap.activeLoansCount} {t.home.borrowersCount} ·{' '}
                  {formatEur(recap.activeLoansRemainingCents, lang)}{' '}
                  {t.recap.remaining}
                </p>
              </div>
              <ChevronRight className="w-[18px] h-[18px] text-[#857F76] shrink-0" />
            </Link>

            {recap.urgentLoans.length > 0 ? (
              <div className="mt-2 pt-1 border-t border-[rgba(26,25,22,0.09)] flex flex-col">
                {recap.urgentLoans.map((ul) => {
                  const isOverdue = ul.badge === 'overdue';
                  const dueText =
                    ul.daysUntilDue === 0
                      ? t.home.dueToday
                      : isOverdue
                        ? `${t.home.overdueBy} ${Math.abs(ul.daysUntilDue)} ${t.home.days}`
                        : `${t.home.dueIn} ${ul.daysUntilDue} ${t.home.days}`;
                  return (
                    <Link
                      key={ul.loanId}
                      href={`/loans/${ul.loanId}`}
                      className="flex items-center gap-2.5 min-h-[44px] py-1.5 hover:opacity-80 transition-opacity"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: isOverdue ? '#991B1B' : '#9A5B13',
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] leading-[20px] font-medium text-[#1A1916] truncate m-0">
                          {ul.memberName}
                        </p>
                        <p className="text-[12px] leading-[17px] font-normal text-[#857F76] tabular-nums truncate m-0">
                          {dueText} · {formatDisplayDate(ul.dueDate, lang)}
                        </p>
                      </div>
                      <span
                        className="text-[14px] leading-[20px] font-semibold tabular-nums shrink-0"
                        style={{
                          color: isOverdue ? '#991B1B' : '#9A5B13',
                        }}
                      >
                        {formatEur(ul.remainingBalanceCents, lang)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : null}

            {sessionLoanSummaryText ? (
              <div className="mt-2.5 pt-2.5 border-t border-[rgba(26,25,22,0.09)]">
                <p className="text-[12px] leading-[17px] font-normal text-[#57534E] tabular-nums m-0">
                  {sessionLoanSummaryText}
                </p>
              </div>
            ) : null}
          </Card>

          {/* Bottom Action Bar: 1 Primary + 1 Secondary */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <PrimaryButton
              label={t.recap.openChecklist}
              icon={<ListChecks className="w-[18px] h-[18px]" />}
              href={`/meetings/${selectedMeeting.id}`}
              className="w-full"
            />
            <SecondaryButton
              label={t.recap.shareRecap}
              icon={<Share2 className="w-[17px] h-[17px]" />}
              onClick={() => void handleShareSelected()}
              className="w-full"
            />
          </div>
        </div>
      )}
    </div>
  );
}
