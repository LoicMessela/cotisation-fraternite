import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Card,
  EmptyState,
  InputField,
  PrimaryButton,
  ReadOnlyBanner,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import { calculateLoanSummary } from '../../domain/loanMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '../../domain/money';
import {
  buildLoanReminderMessage,
  sendWhatsAppMessage,
  shareMeetingTextSummary,
} from '../../services/exportImport';
import { isBureauRole } from '../../services/notifications';
import { colors, radius, spacing } from '../../theme/tokens';

export default function LoanDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);
  const loan = loans.find((l) => l.id === id);

  const [repayModalVisible, setRepayModalVisible] = useState(false);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayDate, setRepayDate] = useState(todayIsoDate());
  const [repayNote, setRepayNote] = useState('');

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

  if (!loan || !summary) {
    return (
      <View style={styles.emptyCenter}>
        <Text style={styles.mutedText}>Loan not found.</Text>
      </View>
    );
  }

  const member = members.find((m) => m.id === loan.memberId);
  const staffMembers = members.filter((m) => m.isActive && isBureauRole(m.role));

  const buildReminderText = () =>
    buildLoanReminderMessage({
      loan,
      repayments,
      borrower: member,
      staffMembers,
      settings,
    });

  const handleSendToBorrower = async () => {
    await sendWhatsAppMessage(buildReminderText(), member?.phone);
  };

  const handleShareToBureau = async () => {
    await shareMeetingTextSummary(buildReminderText());
  };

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
    setRepayModalVisible(true);
  };

  const handleSaveRepayment = async () => {
    const cents = parseEurToCents(repayAmount);
    if (cents === null || cents <= 0) {
      Alert.alert(t.loans.recordRepayment, t.common.invalidAmount);
      return;
    }
    try {
      await addLoanRepayment({
        loanId: loan.id,
        amountCents: cents,
        paidAt: repayDate.trim() || todayIsoDate(),
        note: repayNote.trim(),
      });
      setRepayModalVisible(false);
    } catch {
      Alert.alert(t.loans.recordRepayment,
        lang === 'fr' ? 'Vérifiez la date, le montant et votre accès.' : 'Check the date, amount and your access.');
    }
  };

  const handleDeleteLoan = () => {
    Alert.alert(t.common.delete, t.loans.deleteLoanConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await removeLoan(loan);
          router.back();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + Math.max(insets.bottom, 12) },
        ]}
      >
        {!permissions.isAnyAdmin ? (
          <ReadOnlyBanner text={t.common.readOnlyBanner} />
        ) : null}

        {/* Breakdown Card */}
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{member?.fullName ?? 'Member'}</Text>
              <Text style={styles.mutedText}>
                {formatDisplayDate(loan.startDate, lang)} →{' '}
                {formatDisplayDate(loan.dueDate, lang)}
              </Text>
            </View>
            <StatusPill label={badgeLabel} tone={badgeTone} />
          </View>

          <View style={styles.remainingBox}>
            <Text style={styles.remainingLabel}>
              {t.loans.remainingBalance}
            </Text>
            <Text style={styles.remainingValue}>
              {formatEur(summary.remainingBalanceCents, lang)}
            </Text>
          </View>

          <View style={styles.detailGrid}>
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
              bold
            />
            <DetailRow
              label={t.loans.totalRepaid}
              value={`-${formatEur(summary.totalRepaidCents, lang)}`}
            />
          </View>

          {loan.notes ? (
            <View style={styles.notesRow}>
              <Ionicons
                name="document-text-outline"
                size={16}
                color={colors.textSecondary}
              />
              <Text style={styles.notesText}>{loan.notes}</Text>
            </View>
          ) : null}

          <View style={styles.alertRow}>
            <Ionicons
              name={
                loan.notificationIds.length > 0
                  ? 'notifications-outline'
                  : 'notifications-off-outline'
              }
              size={16}
              color={
                loan.notificationIds.length > 0
                  ? colors.primary
                  : colors.textMuted
              }
            />
            <Text style={styles.alertText}>
              {loan.notificationIds.length > 0
                ? t.loans.alertsActive
                : t.loans.alertsOff}
            </Text>
          </View>
        </Card>

        {permissions.canManageLoans && !summary.isFullyRepaid ? (
          <PrimaryButton
            label={t.loans.recordRepayment}
            icon="checkmark-circle-outline"
            onPress={openRepayModal}
            style={{ marginTop: spacing.md }}
          />
        ) : null}

        {permissions.isAnyAdmin && !summary.isFullyRepaid ? (
          <View style={{ marginTop: spacing.md }}>
            <SectionHeader title={t.loans.sendAlertTitle} />
            <View style={{ gap: spacing.sm }}>
              <SecondaryButton
                label={t.loans.sendToBorrower}
                icon="logo-whatsapp"
                onPress={handleSendToBorrower}
              />
              <SecondaryButton
                label={t.loans.sendToBureau}
                icon="notifications-outline"
                onPress={handleShareToBureau}
              />
            </View>
          </View>
        ) : null}

        {/* Repayment History */}
        <SectionHeader title={t.loans.repaymentHistory} />
        {repayments.length === 0 ? (
          <EmptyState icon="receipt-outline" message={t.loans.noRepayments} />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {repayments.map((r) => (
              <Card key={r.id} style={{ padding: spacing.md }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.repayVal}>
                      {formatEur(r.amountCents, lang)}
                    </Text>
                    <Text style={styles.mutedText}>
                      {formatDisplayDate(r.paidAt, lang)}
                      {r.note ? ` • ${r.note}` : ''}
                    </Text>
                  </View>
                  {permissions.canHardDelete ? (
                    <Pressable
                      onPress={() => removeLoanRepayment(r.id, loan.id)}
                      hitSlop={10}
                      style={styles.iconBtn}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={colors.danger}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </Card>
            ))}
          </View>
        )}

        {permissions.canHardDelete ? (
          <View style={{ marginTop: spacing.xl }}>
            <SecondaryButton
              label={t.common.delete}
              icon="trash-outline"
              danger
              onPress={handleDeleteLoan}
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Record Repayment Modal */}
      <Modal
        visible={repayModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setRepayModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.loans.recordRepayment}</Text>
              <Pressable
                onPress={() => setRepayModalVisible(false)}
                hitSlop={10}
                style={styles.iconBtn}
              >
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
            <ScrollView
              style={{ maxHeight: modalMaxHeight, marginTop: spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              <InputField
                label={t.common.amount}
                value={repayAmount}
                onChangeText={setRepayAmount}
                keyboardType="decimal-pad"
              />
              <SecondaryButton
                label={`${t.loans.payFullRemaining} (${formatEur(
                  summary.remainingBalanceCents,
                  lang
                )})`}
                onPress={() =>
                  setRepayAmount(String(summary.remainingBalanceCents / 100))
                }
                style={{ marginBottom: spacing.md }}
              />
              <InputField
                label={t.common.date}
                value={repayDate}
                onChangeText={setRepayDate}
                placeholder="YYYY-MM-DD"
              />
              <InputField
                label={t.common.notes}
                value={repayNote}
                onChangeText={setRepayNote}
              />
            </ScrollView>
            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setRepayModalVisible(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.save}
                onPress={handleSaveRepayment}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

function DetailRow({
  label,
  value,
  bold,
}: {
  label: string;
  value: string;
  bold?: boolean;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailVal, bold && { fontWeight: '600', color: colors.text }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  emptyCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    lineHeight: 24,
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
  remainingBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryLight,
    padding: spacing.md,
    marginTop: spacing.md,
    alignItems: 'center',
  },
  remainingLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.primaryDark,
  },
  remainingValue: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  detailGrid: { marginTop: spacing.md, gap: 6 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  detailLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  detailVal: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  notesRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: spacing.md,
  },
  notesText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  alertText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textMuted,
  },
  repayVal: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.success,
    fontVariant: ['tabular-nums'],
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 25, 22, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
  },
  modalTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
