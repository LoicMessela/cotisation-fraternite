import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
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
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import {
  buildLoanSchedulePreview,
  calculateLoanSummary,
} from '../../domain/loanMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '../../domain/money';
import { colors, radius, spacing } from '../../theme/tokens';

export default function LoansScreen() {
  const { settings, t, members, permissions, loans, loanRepayments, createLoan } =
    useBook();
  const lang = settings.language;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);
  const [filter, setFilter] = useState<'active' | 'repaid'>('active');

  const [modalVisible, setModalVisible] = useState(false);
  const [borrowerId, setBorrowerId] = useState<string | null>(null);
  const [principalInput, setPrincipalInput] = useState('1000');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [plannedPeriods, setPlannedPeriods] = useState(1);
  const [notes, setNotes] = useState('');

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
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
    setModalVisible(true);
  };

  const handleCreateLoan = async () => {
    if (!borrowerId) {
      Alert.alert(t.loans.newLoan, t.common.selectMember);
      return;
    }
    const cents = parseEurToCents(principalInput);
    if (cents === null || cents <= 0) {
      Alert.alert(t.loans.newLoan, t.common.invalidAmount);
      return;
    }
    const created = await createLoan({
      memberId: borrowerId,
      principalCents: cents,
      startDate: startDate.trim() || todayIsoDate(),
      plannedPeriods,
      notes: notes.trim(),
    });
    setModalVisible(false);
    router.push(`/loan/${created.id}`);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {!permissions.isAnyAdmin ? (
          <ReadOnlyBanner text={t.common.readOnlyBanner} />
        ) : null}

        {permissions.canManageLoans ? (
          <PrimaryButton
            label={t.loans.newLoan}
            icon="add-circle-outline"
            onPress={openCreateModal}
            disabled={members.length === 0}
            style={{ marginBottom: spacing.md }}
          />
        ) : null}

        {/* Active / Repaid Filter */}
        <View style={styles.segment}>
          <Pressable
            onPress={() => setFilter('active')}
            style={[
              styles.segmentBtn,
              filter === 'active' && styles.segmentActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                filter === 'active' && styles.segmentTextActive,
              ]}
            >
              {t.loans.activeTab} (
              {loans.filter((l) => l.status === 'active').length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setFilter('repaid')}
            style={[
              styles.segmentBtn,
              filter === 'repaid' && styles.segmentActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                filter === 'repaid' && styles.segmentTextActive,
              ]}
            >
              {t.loans.repaidTab} (
              {loans.filter((l) => l.status === 'repaid').length})
            </Text>
          </Pressable>
        </View>

        {filteredLoans.length === 0 ? (
          <EmptyState icon="cash-outline" message={t.loans.noLoans} />
        ) : (
          <View style={{ gap: spacing.md }}>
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
                <Pressable
                  key={loan.id}
                  onPress={() => router.push(`/loan/${loan.id}`)}
                >
                  <Card>
                    <View style={styles.rowBetween}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{memberName}</Text>
                        <Text style={styles.mutedText}>
                          {t.loans.dueDate}:{' '}
                          {formatDisplayDate(loan.dueDate, lang)}
                        </Text>
                      </View>
                      <StatusPill label={badgeLabel} tone={badgeTone} />
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.rowBetween}>
                      <View>
                        <Text style={styles.smallLabel}>
                          {t.loans.principal}
                        </Text>
                        <Text style={styles.subAmount}>
                          {formatEur(summary.principalCents, lang)}
                        </Text>
                      </View>
                      <View>
                        <Text style={styles.smallLabel}>
                          {t.loans.accruedInterest}
                        </Text>
                        <Text style={styles.subAmount}>
                          +{formatEur(summary.totalInterestCents, lang)} (
                          {summary.billedPeriods}×
                          {Math.round(loan.ratePerPeriod * 100)}%)
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.smallLabel}>
                          {t.loans.remainingBalance}
                        </Text>
                        <Text
                          style={[
                            styles.mainAmount,
                            summary.badge === 'overdue' && {
                              color: colors.danger,
                            },
                          ]}
                        >
                          {formatEur(summary.remainingBalanceCents, lang)}
                        </Text>
                      </View>
                    </View>
                  </Card>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* New Loan Modal with Live Simple-Interest Simulator */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.loans.newLoan}</Text>
              <Pressable
                onPress={() => setModalVisible(false)}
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
              <Text style={styles.pickerLabel}>{t.common.member}</Text>
              <View style={styles.pickerWrap}>
                {members
                  .filter((m) => m.isActive)
                  .map((m) => {
                    const selected = borrowerId === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() => setBorrowerId(m.id)}
                        style={[
                          styles.pickerChip,
                          selected && styles.pickerChipSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.pickerChipText,
                            selected && { color: colors.white },
                          ]}
                        >
                          {m.fullName}
                        </Text>
                      </Pressable>
                    );
                  })}
              </View>

              <InputField
                label={`${t.loans.principal} (€)`}
                value={principalInput}
                onChangeText={setPrincipalInput}
                keyboardType="decimal-pad"
                placeholder="1000"
              />
              <InputField
                label={t.loans.startDate}
                value={startDate}
                onChangeText={setStartDate}
                placeholder="YYYY-MM-DD"
              />

              <Text style={styles.pickerLabel}>
                {t.loans.plannedDuration} ({t.loans.rateSummary})
              </Text>
              <View style={styles.pickerWrap}>
                {[1, 2, 3, 4].map((p) => {
                  const selected = plannedPeriods === p;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => setPlannedPeriods(p)}
                      style={[
                        styles.pickerChip,
                        selected && styles.pickerChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.pickerChipText,
                          selected && { color: colors.white },
                        ]}
                      >
                        {p * settings.loanPeriodMonths} {t.loans.months} (
                        {Math.round(p * settings.loanRatePerPeriod * 100)}%)
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {schedulePreview.length > 0 ? (
                <View style={styles.simBox}>
                  <Text style={styles.simTitle}>{t.loans.simulatorTitle}</Text>
                  {schedulePreview.map((row) => {
                    const isSelected = row.periodNumber === plannedPeriods;
                    return (
                      <View
                        key={row.periodNumber}
                        style={[
                          styles.simRow,
                          isSelected && styles.simRowSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.simText,
                            isSelected && styles.simTextBold,
                          ]}
                        >
                          {row.periodNumber * settings.loanPeriodMonths}{' '}
                          {t.loans.months} (
                          {formatDisplayDate(row.dueDate, lang)})
                        </Text>
                        <Text
                          style={[
                            styles.simText,
                            isSelected && styles.simTextBold,
                          ]}
                        >
                          +{formatEur(row.cumulativeInterestCents, lang)} →{' '}
                          {formatEur(row.totalDueCents, lang)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <InputField
                label={t.common.notes}
                value={notes}
                onChangeText={setNotes}
              />
            </ScrollView>

            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setModalVisible(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.save}
                onPress={handleCreateLoan}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 32 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 4,
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  segmentText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  segmentTextActive: { color: colors.primary, fontWeight: '600' },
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
  cardTitle: {
    fontSize: 15,
    lineHeight: 20,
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
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  smallLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textMuted,
  },
  subAmount: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  mainAmount: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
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
  pickerLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  pickerWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  pickerChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  pickerChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pickerChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  simBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryLight,
  },
  simTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.primaryDark,
    marginBottom: 6,
  },
  simRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  simRowSelected: { backgroundColor: colors.primaryLight },
  simText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  simTextBold: { fontWeight: '600', color: colors.primaryDark },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
