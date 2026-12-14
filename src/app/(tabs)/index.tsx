import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Card,
  EmptyState,
  LedgerRow,
  PrimaryButton,
  ProgressBar,
  ReadOnlyBanner,
  SecondaryButton,
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import { formatDisplayDate, formatEur, todayIsoDate } from '../../domain/money';
import { buildSessionRecap } from '../../domain/sessionRecap';
import {
  buildMeetingWhatsAppText,
  shareMeetingTextSummary,
} from '../../services/exportImport';
import { colors, radius, spacing } from '../../theme/tokens';

export default function HomeScreen() {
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
  } = useBook();

  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    null
  );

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
    if (!selectedMeeting) return;
    const text = buildMeetingWhatsAppText({
      meeting: selectedMeeting,
      members,
      contributions: meetingContributions,
      solidarityContributions,
      solidarityPayouts,
      loans,
      loanRepayments,
      settings,
    });
    await shareMeetingTextSummary(text);
  };

  const syncIndicator = useMemo(() => {
    switch (syncStatus) {
      case 'syncing':
        return { dot: colors.info, label: t.sync.syncing };
      case 'offline':
      case 'error':
        return { dot: colors.warning, label: t.sync.offlineSaved };
      case 'synced':
      case 'idle':
      default:
        return { dot: colors.success, label: t.sync.synced };
    }
  }, [syncStatus, t.sync.syncing, t.sync.offlineSaved, t.sync.synced]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {!permissions.isAnyAdmin ? (
        <ReadOnlyBanner text={t.common.readOnlyBanner} />
      ) : null}

      {settings.cloudGroupId ? (
        <Pressable
          onPress={() => router.push('/sync')}
          style={({ pressed }) => [
            styles.syncBar,
            pressed && { opacity: 0.78 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t.sync.title}
        >
          <View style={styles.syncBarLeft}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: syncIndicator.dot },
              ]}
            />
            <Text style={styles.syncBarLabel} numberOfLines={1}>
              {syncIndicator.label}
            </Text>
            {settings.cloudInviteCode ? (
              <Text style={styles.syncBarCode} numberOfLines={1}>
                · {settings.cloudInviteCode}
              </Text>
            ) : null}
          </View>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={colors.textMuted}
          />
        </Pressable>
      ) : null}

      {!selectedMeeting || !recap ? (
        <View style={styles.emptySection}>
          <Card>
            <EmptyState
              icon="book-outline"
              message={t.recap.noMeetingsHint}
            />
            {members.length === 0 ? (
              <Text style={styles.demoHint}>{t.home.loadDemoHint}</Text>
            ) : null}
          </Card>

          <View style={styles.actionBar}>
            <PrimaryButton
              label={t.home.newMeeting}
              icon="add-outline"
              onPress={() => router.push('/(tabs)/meetings')}
              style={styles.actionButton}
            />
            {members.length === 0 ? (
              <SecondaryButton
                label={t.sync.joinGroup}
                icon="cloud-download-outline"
                onPress={() => router.push('/sync')}
                style={styles.actionButton}
              />
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.stack}>
          {/* Session Switcher */}
          <View style={styles.switcherRow}>
            <Pressable
              onPress={handleGoOlder}
              disabled={!canGoOlder}
              style={({ pressed }) => [
                styles.switcherBtn,
                !canGoOlder && styles.switcherBtnDisabled,
                pressed && canGoOlder && { opacity: 0.72 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Previous session"
            >
              <Ionicons
                name="chevron-back"
                size={20}
                color={canGoOlder ? colors.text : colors.textMuted}
              />
            </Pressable>

            <View style={styles.switcherCenter}>
              <Text style={styles.switcherTitle} numberOfLines={1}>
                {selectedMeeting.title}
              </Text>
              <Text style={styles.switcherDate} numberOfLines={1}>
                {formatDisplayDate(selectedMeeting.meetingDate, lang)}
              </Text>
            </View>

            <Pressable
              onPress={handleGoNewer}
              disabled={!canGoNewer}
              style={({ pressed }) => [
                styles.switcherBtn,
                !canGoNewer && styles.switcherBtnDisabled,
                pressed && canGoNewer && { opacity: 0.72 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Next session"
            >
              <Ionicons
                name="chevron-forward"
                size={20}
                color={canGoNewer ? colors.text : colors.textMuted}
              />
            </Pressable>
          </View>

          {/* Hero Beneficiary Handoff Card */}
          <Pressable
            onPress={() => router.push(`/meeting/${selectedMeeting.id}`)}
            style={({ pressed }) => [pressed && { opacity: 0.9 }]}
          >
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardEyebrow}>
                  {t.recap.beneficiaryHandoff}
                </Text>
                <StatusPill
                  label={
                    recap.potPaidOut ? t.recap.paidOut : t.recap.pendingPayout
                  }
                  tone={recap.potPaidOut ? 'success' : 'warning'}
                />
              </View>

              <View style={styles.heroAmountRow}>
                <Text style={styles.heroAmount}>
                  {formatEur(recap.collectedPotCents, lang)}
                </Text>
                <Text style={styles.heroExpected}>
                  {' '}
                  / {formatEur(recap.expectedPotCents, lang)}
                </Text>
              </View>

              <View style={styles.recipientRow}>
                <Ionicons
                  name="person-outline"
                  size={16}
                  color={colors.textSecondary}
                />
                <Text style={styles.recipientName} numberOfLines={1}>
                  {recap.recipientName ?? t.recap.noRecipient}
                </Text>
              </View>

              <View style={styles.progressWrap}>
                <ProgressBar ratio={recap.completionRatio} height={6} />
              </View>

              <View style={styles.heroFooter}>
                <Text style={styles.heroFooterText}>
                  {recap.contributedCount} {t.recap.contributedOf}{' '}
                  {recap.expectedCount} · {recap.fullCount} {t.recap.fullLabel}{' '}
                  · {recap.splitCount} {t.recap.splitLabel}
                </Text>
              </View>
            </Card>
          </Pressable>

          {/* Two-Column Compact Strip: Food Fund + Solidarity Pocket */}
          <View style={styles.twoColRow}>
            <Pressable
              style={({ pressed }) => [
                styles.colFlex,
                pressed && { opacity: 0.88 },
              ]}
              onPress={() => router.push(`/meeting/${selectedMeeting.id}`)}
            >
              <Card style={styles.compactCard}>
                <View style={styles.compactHeader}>
                  <Ionicons
                    name="restaurant-outline"
                    size={16}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.compactLabel} numberOfLines={1}>
                    {t.recap.foodFund}
                  </Text>
                </View>
                <Text style={styles.compactAmount}>
                  {formatEur(recap.collectedFoodCents, lang)}
                </Text>
                <Text style={styles.compactSub}>
                  {recap.foodPaidCount} {t.recap.contributedOf}{' '}
                  {recap.foodExpectedCount} {t.recap.forHost}
                </Text>
              </Card>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.colFlex,
                pressed && { opacity: 0.88 },
              ]}
              onPress={() => router.push('/(tabs)/solidarity')}
            >
              <Card style={styles.compactCard}>
                <View style={styles.compactHeader}>
                  <Ionicons
                    name="heart-outline"
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={styles.compactLabel} numberOfLines={1}>
                    {t.recap.solidarityPocket}
                  </Text>
                </View>
                <Text style={[styles.compactAmount, { color: colors.primary }]}>
                  {formatEur(recap.pocketBalanceCents, lang)}
                </Text>
                {recap.hasSessionPocketContributors ? (
                  <View style={styles.pocketList}>
                    {recap.sessionPocketContributors.map((c) => (
                      <Text
                        key={c.id}
                        style={styles.pocketContributor}
                        numberOfLines={1}
                      >
                        {c.memberName} +{formatEur(c.amountCents, lang)}
                      </Text>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.compactSub}>
                    {t.recap.noPocketContributions}
                  </Text>
                )}
              </Card>
            </Pressable>
          </View>

          {/* Pending Contributions Card */}
          <Card>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>
                {t.recap.pendingContributions}
              </Text>
              {recap.pendingMembers.length > 0 ? (
                <Text style={styles.countBadge}>
                  {recap.pendingMembers.length}
                </Text>
              ) : null}
            </View>

            {recap.pendingMembers.length === 0 ? (
              <View style={styles.allPaidRow}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color={colors.success}
                />
                <Text style={styles.allPaidText}>{t.recap.allPaidQuiet}</Text>
              </View>
            ) : (
              <View style={styles.ledgerList}>
                {recap.pendingMembers.map((pm, idx) => (
                  <LedgerRow
                    key={pm.memberId}
                    label={
                      pm.status === 'partial'
                        ? `${pm.memberName} (${t.common.partial})`
                        : pm.memberName
                    }
                    value={`${formatEur(pm.missingCents, lang)} ${t.recap.remaining}`}
                    valueColor={
                      pm.status === 'partial' ? colors.warning : colors.text
                    }
                    onPress={() =>
                      router.push(`/meeting/${selectedMeeting.id}`)
                    }
                    showDivider={idx < recap.pendingMembers.length - 1}
                  />
                ))}
              </View>
            )}
          </Card>

          {/* Active Loans Card */}
          <Card>
            <Pressable
              onPress={() => router.push('/(tabs)/loans')}
              style={({ pressed }) => [
                styles.loansHeaderPress,
                pressed && { opacity: 0.72 },
              ]}
            >
              <View style={styles.loansHeaderLeft}>
                <Text style={styles.cardTitle}>{t.recap.activeLoans}</Text>
                <Text style={styles.loansSummary}>
                  {recap.activeLoansCount} {t.home.borrowersCount} ·{' '}
                  {formatEur(recap.activeLoansRemainingCents, lang)}{' '}
                  {t.recap.remaining}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            {recap.urgentLoans.length > 0 ? (
              <View style={styles.urgentList}>
                {recap.urgentLoans.map((ul) => {
                  const isOverdue = ul.badge === 'overdue';
                  const dueText =
                    ul.daysUntilDue === 0
                      ? t.home.dueToday
                      : isOverdue
                      ? `${t.home.overdueBy} ${Math.abs(ul.daysUntilDue)} ${t.home.days}`
                      : `${t.home.dueIn} ${ul.daysUntilDue} ${t.home.days}`;
                  return (
                    <Pressable
                      key={ul.loanId}
                      onPress={() => router.push(`/loan/${ul.loanId}`)}
                      style={({ pressed }) => [
                        styles.urgentRow,
                        pressed && { opacity: 0.72 },
                      ]}
                    >
                      <View
                        style={[
                          styles.statusDot,
                          {
                            backgroundColor: isOverdue
                              ? colors.danger
                              : colors.warning,
                          },
                        ]}
                      />
                      <View style={styles.urgentTextWrap}>
                        <Text style={styles.urgentName} numberOfLines={1}>
                          {ul.memberName}
                        </Text>
                        <Text style={styles.urgentSub} numberOfLines={1}>
                          {dueText} · {formatDisplayDate(ul.dueDate, lang)}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.urgentAmount,
                          {
                            color: isOverdue ? colors.danger : colors.warning,
                          },
                        ]}
                      >
                        {formatEur(ul.remainingBalanceCents, lang)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {sessionLoanSummaryText ? (
              <View style={styles.loanSessionFooter}>
                <Text style={styles.loanSessionText}>
                  {sessionLoanSummaryText}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* Bottom Action Bar: 1 Primary + 1 Secondary */}
          <View style={styles.actionBar}>
            <PrimaryButton
              label={t.recap.openChecklist}
              icon="checkbox-outline"
              onPress={() => router.push(`/meeting/${selectedMeeting.id}`)}
              style={styles.actionButton}
            />
            <SecondaryButton
              label={t.recap.shareRecap}
              icon="share-social-outline"
              onPress={() => void handleShareSelected()}
              style={styles.actionButton}
            />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 32,
  },
  stack: {
    gap: spacing.md,
  },
  syncBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  syncBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  syncBarLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.text,
  },
  syncBarCode: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  emptySection: {
    gap: spacing.lg,
  },
  demoHint: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  switcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  switcherBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switcherBtnDisabled: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
    opacity: 0.55,
  },
  switcherCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
  },
  switcherTitle: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  switcherDate: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardEyebrow: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.sm,
    flexWrap: 'wrap',
  },
  heroAmount: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.4,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  heroExpected: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  recipientName: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '500',
    color: colors.textSecondary,
    flex: 1,
  },
  progressWrap: {
    marginTop: spacing.md,
  },
  heroFooter: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  heroFooterText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  twoColRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'stretch',
  },
  colFlex: {
    flex: 1,
    minWidth: 0,
  },
  compactCard: {
    flex: 1,
    minWidth: 0,
    padding: spacing.md,
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  compactLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    flex: 1,
    flexShrink: 1,
  },
  compactAmount: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    marginTop: spacing.sm,
  },
  compactSub: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    marginTop: 4,
  },
  pocketList: {
    marginTop: 4,
    gap: 2,
    minWidth: 0,
  },
  pocketContributor: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  cardTitle: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.text,
  },
  countBadge: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  allPaidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  allPaidText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.success,
  },
  ledgerList: {
    marginTop: spacing.xs,
  },
  loansHeaderPress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    gap: spacing.sm,
  },
  loansHeaderLeft: {
    flex: 1,
  },
  loansSummary: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  urgentList: {
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  urgentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  urgentTextWrap: {
    flex: 1,
  },
  urgentName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  urgentSub: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  urgentAmount: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  loanSessionFooter: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  loanSessionText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  actionBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  actionButton: {
    flex: 1,
  },
});
