import { Ionicons } from '@expo/vector-icons';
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
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '../../domain/money';
import {
  calculateSolidaritySummary,
  type MemberSolidarityStatus,
} from '../../domain/solidarityMath';
import { colors, radius, spacing } from '../../theme/tokens';

export default function SolidarityScreen() {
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
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);
  const [year, setYear] = useState(() => Number(todayIsoDate().slice(0, 4)));
  const [tab, setTab] = useState<'fees' | 'payouts'>('fees');

  // Fee payment modal
  const [selectedMemberStatus, setSelectedMemberStatus] =
    useState<MemberSolidarityStatus | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payNote, setPayNote] = useState('');

  // Payout modal
  const [payoutModalVisible, setPayoutModalVisible] = useState(false);
  const [payoutMemberId, setPayoutMemberId] = useState<string | null>(null);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutDate, setPayoutDate] = useState(todayIsoDate());
  const [payoutReason, setPayoutReason] = useState('');

  const summary = useMemo(
    () =>
      calculateSolidaritySummary(
        year,
        settings.annualSolidarityCents,
        members,
        solidarityContributions,
        solidarityPayouts
      ),
    [year, settings.annualSolidarityCents, members, solidarityContributions, solidarityPayouts]
  );

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const openPaymentModal = (status: MemberSolidarityStatus) => {
    setSelectedMemberStatus(status);
    setPayAmount(
      status.remainingCents > 0
        ? String(status.remainingCents / 100)
        : String(settings.annualSolidarityCents / 100)
    );
    setPayDate(todayIsoDate());
    setPayNote('');
  };

  const handleSavePayment = async () => {
    if (!selectedMemberStatus) return;
    const cents = parseEurToCents(payAmount);
    if (cents === null || cents <= 0) {
      Alert.alert(t.solidarity.addPayment, t.common.invalidAmount);
      return;
    }
    await addSolidarityPayment({
      year,
      memberId: selectedMemberStatus.member.id,
      amountCents: cents,
      paidAt: payDate.trim() || todayIsoDate(),
      note: payNote.trim(),
    });
    setSelectedMemberStatus(null);
  };

  const openPayoutModal = () => {
    const first = members.find((m) => m.isActive) ?? members[0];
    setPayoutMemberId(first?.id ?? null);
    setPayoutAmount('');
    setPayoutDate(todayIsoDate());
    setPayoutReason('');
    setPayoutModalVisible(true);
  };

  const handleSavePayout = async () => {
    if (!payoutMemberId) {
      Alert.alert(t.solidarity.recordPayout, t.common.selectMember);
      return;
    }
    const cents = parseEurToCents(payoutAmount);
    if (cents === null || cents <= 0) {
      Alert.alert(t.solidarity.recordPayout, t.common.invalidAmount);
      return;
    }
    await addSolidarityPayout({
      memberId: payoutMemberId,
      amountCents: cents,
      payoutDate: payoutDate.trim() || todayIsoDate(),
      reason: payoutReason.trim(),
    });
    setPayoutModalVisible(false);
  };

  const confirmDeletePayout = (id: string) => {
    Alert.alert(t.common.delete, t.solidarity.deletePayoutConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => removeSolidarityPayout(id),
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {!permissions.isAnyAdmin ? (
          <ReadOnlyBanner text={t.common.readOnlyBanner} />
        ) : null}

        {/* Pocket Balance Hero */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>{t.solidarity.pocketBalance}</Text>
          <Text style={styles.balanceValue}>
            {formatEur(summary.pocketBalanceCents, lang)}
          </Text>
          <View style={styles.balanceSubRow}>
            <View style={styles.balanceSubItem}>
              <Text style={styles.balanceSubLabel}>
                {t.solidarity.collectedAllTime}
              </Text>
              <Text style={styles.balanceSubValue}>
                {formatEur(summary.allTimeCollectedCents, lang)}
              </Text>
            </View>
            <View style={[styles.balanceSubItem, { alignItems: 'flex-end' }]}>
              <Text style={styles.balanceSubLabel}>
                {t.solidarity.payoutsAllTime}
              </Text>
              <Text style={styles.balanceSubValue}>
                {formatEur(summary.allTimePayoutsCents, lang)}
              </Text>
            </View>
          </View>
        </View>

        {/* Segmented Control */}
        <View style={styles.segment}>
          <Pressable
            onPress={() => setTab('fees')}
            style={[styles.segmentBtn, tab === 'fees' && styles.segmentActive]}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'fees' && styles.segmentTextActive,
              ]}
            >
              {t.solidarity.annualFeesTab} ({formatEur(settings.annualSolidarityCents, lang)})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab('payouts')}
            style={[
              styles.segmentBtn,
              tab === 'payouts' && styles.segmentActive,
            ]}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'payouts' && styles.segmentTextActive,
              ]}
            >
              {t.solidarity.payoutsTab} ({solidarityPayouts.length})
            </Text>
          </Pressable>
        </View>

        {tab === 'fees' ? (
          <>
            {/* Year Selector */}
            <Card style={{ marginBottom: spacing.md }}>
              <View style={styles.rowBetween}>
                <Pressable
                  onPress={() => setYear((y) => y - 1)}
                  style={styles.yearArrow}
                >
                  <Ionicons name="chevron-back" size={20} color={colors.text} />
                </Pressable>
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.yearTitle}>{year}</Text>
                  <Text style={styles.mutedText}>
                    {formatEur(summary.yearCollectedCents, lang)} /{' '}
                    {formatEur(summary.yearExpectedCents, lang)} (
                    {summary.paidMembersCount}/{summary.totalMembersCount})
                  </Text>
                </View>
                <Pressable
                  onPress={() => setYear((y) => y + 1)}
                  style={styles.yearArrow}
                >
                  <Ionicons
                    name="chevron-forward"
                    size={20}
                    color={colors.text}
                  />
                </Pressable>
              </View>
            </Card>

            {summary.memberStatuses.length === 0 ? (
              <EmptyState icon="people-outline" message={t.common.noMembersYet} />
            ) : (
              <View style={{ gap: spacing.sm }}>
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
                    <Pressable
                      key={row.member.id}
                      onPress={() => openPaymentModal(row)}
                    >
                      <Card style={{ padding: spacing.md }}>
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.nameDateRow}>
                              <Text style={styles.memberName}>
                                {row.member.fullName}
                              </Text>
                              {row.payments.length > 0 ? (
                                <Text style={styles.paidDateBadge}>
                                  {t.common.paidOn}{' '}
                                  {formatDisplayDate(row.payments[0].paidAt, lang)}
                                </Text>
                              ) : null}
                            </View>
                            <Text style={styles.mutedText}>
                              {formatEur(row.paidCents, lang)} /{' '}
                              {formatEur(row.expectedCents, lang)}
                              {row.remainingCents > 0
                                ? ` • ${t.solidarity.remaining}: ${formatEur(
                                    row.remainingCents,
                                    lang
                                  )}`
                                : ''}
                            </Text>
                          </View>
                          <StatusPill label={statusLabel} tone={tone} />
                        </View>
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          <>
            {permissions.canManageSolidarity ? (
              <PrimaryButton
                label={t.solidarity.recordPayout}
                icon="heart-outline"
                onPress={openPayoutModal}
                disabled={members.length === 0}
                style={{ marginBottom: spacing.md }}
              />
            ) : null}

            {solidarityPayouts.length === 0 ? (
              <EmptyState
                icon="heart-outline"
                message={t.solidarity.noPayouts}
              />
            ) : (
              <View style={{ gap: spacing.sm }}>
                {solidarityPayouts.map((p) => {
                  const m = memberMap.get(p.memberId);
                  return (
                    <Card key={p.id} style={{ padding: spacing.md }}>
                      <View style={styles.rowBetween}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName}>
                            {m?.fullName ?? 'Member'}
                          </Text>
                          <Text style={styles.mutedText}>
                            {formatDisplayDate(p.payoutDate, lang)}
                            {p.reason ? ` • ${p.reason}` : ''}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 6 }}>
                          <Text
                            style={[styles.amountBold, { color: colors.danger }]}
                          >
                            -{formatEur(p.amountCents, lang)}
                          </Text>
                          {permissions.canHardDelete ? (
                            <Pressable
                              onPress={() => confirmDeletePayout(p.id)}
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
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Member Annual Payment Modal */}
      <Modal
        visible={!!selectedMemberStatus}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedMemberStatus(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {selectedMemberStatus?.member.fullName} ({year})
              </Text>
              <Pressable
                onPress={() => setSelectedMemberStatus(null)}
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
              {permissions.canManageSolidarity ? (
                <>
                  <InputField
                    label={t.common.amount}
                    value={payAmount}
                    onChangeText={setPayAmount}
                    keyboardType="decimal-pad"
                  />
                  <InputField
                    label={t.common.date}
                    value={payDate}
                    onChangeText={setPayDate}
                    placeholder="YYYY-MM-DD"
                  />
                  <InputField
                    label={t.common.notes}
                    value={payNote}
                    onChangeText={setPayNote}
                  />
                  <PrimaryButton
                    label={t.solidarity.addPayment}
                    icon="add-circle-outline"
                    onPress={handleSavePayment}
                    style={{ marginBottom: spacing.lg }}
                  />
                </>
              ) : null}

              {selectedMemberStatus && selectedMemberStatus.payments.length > 0 ? (
                <>
                  <Text style={styles.historyTitle}>
                    {t.solidarity.paymentHistory}
                  </Text>
                  {selectedMemberStatus.payments.map((pmt) => (
                    <View key={pmt.id} style={styles.paymentRow}>
                      <View>
                        <Text style={styles.memberName}>
                          {formatEur(pmt.amountCents, lang)}
                        </Text>
                        <Text style={styles.mutedText}>
                          {formatDisplayDate(pmt.paidAt, lang)}
                          {pmt.note ? ` • ${pmt.note}` : ''}
                        </Text>
                      </View>
                      {permissions.canHardDelete ? (
                        <Pressable
                          onPress={async () => {
                            await removeSolidarityPayment(pmt.id);
                            setSelectedMemberStatus(null);
                          }}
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
                  ))}
                </>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Log Support Payout Modal */}
      <Modal
        visible={payoutModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setPayoutModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.solidarity.recordPayout}</Text>
              <Pressable
                onPress={() => setPayoutModalVisible(false)}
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
                {members.map((m) => {
                  const selected = payoutMemberId === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => setPayoutMemberId(m.id)}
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
                label={t.common.amount}
                value={payoutAmount}
                onChangeText={setPayoutAmount}
                keyboardType="decimal-pad"
                placeholder="500"
              />
              <InputField
                label={t.common.date}
                value={payoutDate}
                onChangeText={setPayoutDate}
                placeholder="YYYY-MM-DD"
              />
              <InputField
                label={t.solidarity.reasonLabel}
                value={payoutReason}
                onChangeText={setPayoutReason}
                placeholder={t.solidarity.reasonPlaceholder}
              />
            </ScrollView>

            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setPayoutModalVisible(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.save}
                onPress={handleSavePayout}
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
  balanceCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    shadowColor: '#1A1916',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  balanceLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  balanceValue: {
    color: colors.primary,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },
  balanceSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  balanceSubItem: { flex: 1 },
  balanceSubLabel: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
  },
  balanceSubValue: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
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
    textAlign: 'center',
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
  yearArrow: {
    width: 44,
    height: 44,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  yearTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  nameDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  paidDateBadge: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.sm,
    fontVariant: ['tabular-nums'],
    overflow: 'hidden',
  },
  memberName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  mutedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  amountBold: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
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
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  historyTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  paymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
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
  },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
