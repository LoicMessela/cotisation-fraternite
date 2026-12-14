import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Card,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import { calculateLoanSummary } from '../../domain/loanMath';
import { formatDisplayDate, formatEur } from '../../domain/money';
import { colors, radius, spacing } from '../../theme/tokens';

export default function MemberProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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
  const insets = useSafeAreaInsets();
  const member = members.find((m) => m.id === id);

  if (!member) {
    return (
      <View style={styles.emptyCenter}>
        <Text style={styles.mutedText}>Member not found.</Text>
      </View>
    );
  }

  const isMe = settings.currentMemberId === member.id;
  const canSelfDelete = isMe && member.isActive;
  const canSuperAdminDelete = permissions.canHardDelete;

  const potsReceived = meetings.filter((m) => m.recipientMemberId === member.id);
  const myMeetingContribs = meetingContributions.filter(
    (c) => c.memberId === member.id
  );
  const totalSavingsPaid = myMeetingContribs.reduce(
    (s, c) => s + c.savingsPaidCents,
    0
  );
  const totalFoodPaid = myMeetingContribs.reduce(
    (s, c) => s + c.foodPaidCents,
    0
  );

  const mySolidarity = solidarityContributions.filter(
    (c) => c.memberId === member.id
  );
  const totalSolidarityPaid = mySolidarity.reduce(
    (s, c) => s + c.amountCents,
    0
  );

  const myLoans = loans.filter((l) => l.memberId === member.id);

  const handleAnonymize = () => {
    Alert.alert(
      canSelfDelete && !canSuperAdminDelete
        ? t.members.deleteMyProfile
        : t.members.anonymizeMember,
      t.members.anonymizeConfirm,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.confirm,
          style: 'destructive',
          onPress: async () => {
            await anonymizeMember(member.id);
            router.back();
          },
        },
      ]
    );
  };

  const handlePermanentDelete = () => {
    Alert.alert(t.common.delete, t.members.deleteMemberConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await removeMember(member.id);
          router.back();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: 32 + Math.max(insets.bottom, 12) },
      ]}
    >
      <Card>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={styles.name}>{member.fullName}</Text>
              {isMe ? <StatusPill label={t.members.thisIsMe} tone="info" /> : null}
            </View>
            <Text style={styles.mutedText}>
              #{member.rotationOrder} • {t.roles[member.role]}
              {member.phone ? ` • ${member.phone}` : ''}
            </Text>
          </View>
          <StatusPill
            label={member.isActive ? t.common.active : t.common.inactive}
            tone={member.isActive ? 'success' : 'neutral'}
          />
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{t.members.potsReceived}</Text>
            <Text style={styles.statVal}>{potsReceived.length}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{t.meetings.savingsPot}</Text>
            <Text style={styles.statVal}>
              {formatEur(totalSavingsPaid, lang)}
            </Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{t.tabs.solidarity}</Text>
            <Text style={styles.statVal}>
              {formatEur(totalSolidarityPaid, lang)}
            </Text>
          </View>
        </View>
      </Card>

      {/* Loans */}
      <SectionHeader title={t.members.loansHistory} />
      {myLoans.length === 0 ? (
        <Card>
          <Text style={styles.mutedText}>{t.loans.noLoans}</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {myLoans.map((loan) => {
            const reps = loanRepayments.filter((r) => r.loanId === loan.id);
            const sum = calculateLoanSummary(loan, reps);
            return (
              <Pressable
                key={loan.id}
                onPress={() => router.push(`/loan/${loan.id}`)}
              >
                <Card style={{ padding: spacing.md }}>
                  <View style={styles.rowBetween}>
                    <View>
                      <Text style={styles.itemTitle}>
                        {formatEur(loan.principalCents, lang)} (
                        {formatDisplayDate(loan.startDate, lang)})
                      </Text>
                      <Text style={styles.mutedText}>
                        {t.loans.remainingBalance}:{' '}
                        {formatEur(sum.remainingBalanceCents, lang)}
                      </Text>
                    </View>
                    <StatusPill
                      label={
                        sum.isFullyRepaid ? t.common.repaid : t.common.active
                      }
                      tone={sum.isFullyRepaid ? 'success' : 'warning'}
                    />
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Solidarity History */}
      <SectionHeader title={t.members.solidarityHistory} />
      {mySolidarity.length === 0 ? (
        <Card>
          <Text style={styles.mutedText}>—</Text>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {mySolidarity.map((s) => (
            <Card key={s.id} style={{ padding: spacing.md }}>
              <View style={styles.rowBetween}>
                <Text style={styles.itemTitle}>
                  {s.year} • {formatDisplayDate(s.paidAt, lang)}
                </Text>
                <Text style={styles.amountGreen}>
                  {formatEur(s.amountCents, lang)}
                </Text>
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Meetings Savings History */}
      <SectionHeader title={t.members.savingsHistory} />
      <Card>
        <Text style={styles.mutedText}>
          {t.meetings.savingsPot}: {formatEur(totalSavingsPaid, lang)} •{' '}
          {t.meetings.foodFund}: {formatEur(totalFoodPaid, lang)}
        </Text>
        {myMeetingContribs.map((c) => {
          const mtg = meetings.find((m) => m.id === c.meetingId);
          return (
            <Pressable
              key={c.id}
              onPress={() => mtg && router.push(`/meeting/${mtg.id}`)}
              style={styles.contribRow}
            >
              <View>
                <Text style={styles.itemTitle}>
                  {mtg?.title ?? c.meetingId}
                </Text>
                {c.paidAt ? (
                  <Text style={styles.mutedText}>
                    {t.common.paidOn} {formatDisplayDate(c.paidAt, lang)}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.mutedText}>
                {formatEur(c.savingsPaidCents, lang)} +{' '}
                {formatEur(c.foodPaidCents, lang)}
              </Text>
            </Pressable>
          );
        })}
      </Card>

      {/* Member Self-Delete (Anonymize) or Super Admin Deletion */}
      {canSelfDelete || canSuperAdminDelete ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
          {member.isActive ? (
            <SecondaryButton
              label={
                canSelfDelete && !canSuperAdminDelete
                  ? t.members.deleteMyProfile
                  : t.members.anonymizeMember
              }
              icon="person-remove-outline"
              danger
              onPress={handleAnonymize}
            />
          ) : null}

          {canSuperAdminDelete ? (
            <SecondaryButton
              label={t.common.delete}
              icon="trash-outline"
              danger
              onPress={handlePermanentDelete}
            />
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  emptyCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  name: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    color: colors.text,
  },
  mutedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  statsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  statBox: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.sm,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textMuted,
    textAlign: 'center',
  },
  statVal: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  itemTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  amountGreen: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.success,
    fontVariant: ['tabular-nums'],
  },
  contribRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 8,
  },
});
