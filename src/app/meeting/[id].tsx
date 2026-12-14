import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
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
  InputField,
  PrimaryButton,
  ReadOnlyBanner,
  SecondaryButton,
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import {
  calculateMeetingSummary,
  type MemberMeetingStatus,
} from '../../domain/meetingMath';
import {
  formatDisplayDate,
  formatEur,
  parseEurToCents,
  todayIsoDate,
} from '../../domain/money';
import type { SplitContributor } from '../../domain/types';
import {
  buildMeetingWhatsAppText,
  exportMeetingPdf,
  shareMeetingTextSummary,
} from '../../services/exportImport';
import { colors, radius, spacing } from '../../theme/tokens';

export default function MeetingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    settings,
    permissions,
    t,
    members,
    meetings,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
    updateMeeting,
    removeMeeting,
    saveMeetingContribution,
  } = useBook();

  const lang = settings.language;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const meeting = meetings.find((m) => m.id === id);

  const [editingStatus, setEditingStatus] =
    useState<MemberMeetingStatus | null>(null);
  const [savingsInput, setSavingsInput] = useState('');
  const [foodInput, setFoodInput] = useState('');
  const [paidAtInput, setPaidAtInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [editMode, setEditMode] = useState<'full' | 'split'>('full');
  const [splitRows, setSplitRows] = useState<Array<{ name: string; amount: string }>>([]);

  const summary = useMemo(() => {
    if (!meeting) return null;
    return calculateMeetingSummary(meeting, members, meetingContributions);
  }, [meeting, members, meetingContributions]);

  const solidarityBalanceCents = useMemo(() => {
    const collected = solidarityContributions.reduce((s, c) => s + c.amountCents, 0);
    const payouts = solidarityPayouts.reduce((s, p) => s + p.amountCents, 0);
    return collected - payouts;
  }, [solidarityContributions, solidarityPayouts]);

  if (!meeting || !summary) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.mutedText}>Meeting not found.</Text>
      </View>
    );
  }

  const recipient = members.find((m) => m.id === meeting.recipientMemberId);

  const toggleSavings = async (row: MemberMeetingStatus) => {
    if (!permissions.canManageMeetings || row.savingsStatus === 'exempt') return;
    void Haptics.selectionAsync();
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
    void Haptics.selectionAsync();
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
    if (!editingStatus) return;
    const fCents = parseEurToCents(foodInput);
    if (fCents === null) {
      Alert.alert(t.meetings.editContribution, t.common.invalidAmount);
      return;
    }

    let sCents: number | null = null;
    let splitDetails: SplitContributor[] = [];

    if (editMode === 'split') {
      const parsed: SplitContributor[] = [];
      for (const r of splitRows) {
        const amt = parseEurToCents(r.amount);
        if (amt === null || amt <= 0) {
          Alert.alert(t.meetings.editContribution, t.common.invalidAmount);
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
        Alert.alert(t.meetings.editContribution, t.common.invalidAmount);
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
    const text = buildMeetingWhatsAppText({
      meeting,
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

  const handleExportPdf = async () => {
    try {
      await exportMeetingPdf({
        meeting,
        members,
        contributions: meetingContributions,
        solidarityBalanceCents,
        settings,
      });
    } catch (err) {
      Alert.alert(
        t.meetings.exportPdf,
        err instanceof Error ? err.message : 'Unable to export PDF.'
      );
    }
  };

  const handleDelete = () => {
    if (!permissions.canHardDelete) return;
    Alert.alert(t.common.delete, t.meetings.deleteMeetingConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await removeMeeting(meeting.id);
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

        {/* Header Summary Card */}
        <Card style={{ marginBottom: spacing.md }}>
          <Text style={styles.meetingTitle}>{meeting.title}</Text>
          <View style={styles.metaRow}>
            <Text style={styles.mutedText}>
              {formatDisplayDate(meeting.meetingDate, lang)}
            </Text>
            {recipient ? (
              <>
                <Text style={styles.mutedText}>•</Text>
                <View style={styles.recipientInline}>
                  <Ionicons
                    name="trophy-outline"
                    size={16}
                    color={colors.textMuted}
                  />
                  <Text style={styles.mutedText}>{recipient.fullName}</Text>
                </View>
              </>
            ) : null}
          </View>

          <View style={styles.totalsRow}>
            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>{t.meetings.savingsPot}</Text>
              <Text style={styles.totalVal}>
                {formatEur(summary.collectedPotCents, lang)}
              </Text>
              <Text style={styles.totalSub}>
                / {formatEur(summary.expectedPotCents, lang)} (
                {summary.savingsPaidCount}/{summary.savingsExpectedCount})
              </Text>
            </View>
            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>{t.meetings.foodFund}</Text>
              <Text style={styles.totalVal}>
                {formatEur(summary.collectedFoodCents, lang)}
              </Text>
              <Text style={styles.totalSub}>
                / {formatEur(summary.expectedFoodCents, lang)} (
                {summary.foodPaidCount}/{summary.foodExpectedCount})
              </Text>
            </View>
          </View>

          {/* Pot Payout Toggle */}
          <Pressable
            onPress={togglePotPaidOut}
            disabled={!permissions.canManageMeetings}
            style={({ pressed }) => [
              styles.payoutBanner,
              meeting.potPaidOut
                ? {
                    backgroundColor: colors.successBg,
                    borderColor: colors.success,
                  }
                : {
                    backgroundColor: colors.warningBg,
                    borderColor: colors.warning,
                  },
              pressed && permissions.canManageMeetings && { opacity: 0.85 },
            ]}
          >
            <Ionicons
              name={
                meeting.potPaidOut
                  ? 'checkmark-circle-outline'
                  : 'time-outline'
              }
              size={18}
              color={meeting.potPaidOut ? colors.success : colors.warning}
            />
            <Text
              style={[
                styles.payoutText,
                { color: meeting.potPaidOut ? colors.success : colors.warning },
              ]}
            >
              {meeting.potPaidOut
                ? t.meetings.potPaidOut
                : permissions.canManageMeetings
                ? t.meetings.markPotPaid
                : t.meetings.potPending}
            </Text>
          </Pressable>

          {/* Share & PDF Buttons */}
          <View style={styles.shareRow}>
            <SecondaryButton
              label={t.meetings.shareWhatsApp}
              icon="share-social-outline"
              onPress={handleShareText}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              label={t.meetings.exportPdf}
              icon="document-text-outline"
              onPress={handleExportPdf}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        {permissions.canManageMeetings ? (
          <Text style={styles.tapHint}>{t.meetings.tapHint}</Text>
        ) : null}

        {/* Member Checklist */}
        <View style={{ gap: spacing.sm }}>
          {summary.memberStatuses.map((row) => {
            const savingsTone =
              row.savingsStatus === 'paid'
                ? 'success'
                : row.savingsStatus === 'partial'
                ? 'warning'
                : 'neutral';
            const foodTone =
              row.foodStatus === 'paid'
                ? 'success'
                : row.foodStatus === 'partial'
                ? 'warning'
                : 'neutral';

            return (
              <Card key={row.member.id} style={styles.memberCard}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.memberName}>
                        #{row.member.rotationOrder} {row.member.fullName}
                      </Text>
                      {row.isRecipient ? (
                        <StatusPill label={t.common.exempt} tone="info" />
                      ) : null}
                      {row.savingsStatus !== 'exempt' ? (
                        <StatusPill
                          label={
                            row.isSplitContribution
                              ? `${t.common.splitContribution}${
                                  (row.contribution?.splitDetails?.length ?? 0) > 1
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
                        <Text style={styles.paidDateBadge}>
                          {t.common.paidOn}{' '}
                          {formatDisplayDate(row.contribution.paidAt, lang)}
                        </Text>
                      ) : null}
                    </View>
                    {row.contribution?.splitDetails &&
                    row.contribution.splitDetails.length > 1 ? (
                      <View style={styles.metaDetailRow}>
                        <Ionicons
                          name="people-outline"
                          size={16}
                          color={colors.textMuted}
                        />
                        <Text style={styles.splitBreakdownText}>
                          {row.contribution.splitDetails
                            .map(
                              (d) =>
                                `${d.name} (${formatEur(d.amountCents, lang)})`
                            )
                            .join(' + ')}
                        </Text>
                      </View>
                    ) : null}
                    {row.contribution?.note ? (
                      <View style={styles.metaDetailRow}>
                        <Ionicons
                          name="document-text-outline"
                          size={16}
                          color={colors.textMuted}
                        />
                        <Text style={styles.noteText}>
                          {row.contribution.note}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {permissions.canManageMeetings ? (
                    <Pressable
                      onPress={() => openEditModal(row)}
                      style={({ pressed }) => [
                        styles.editIconBtn,
                        pressed && { opacity: 0.7 },
                      ]}
                      hitSlop={6}
                    >
                      <Ionicons
                        name="create-outline"
                        size={18}
                        color={colors.textSecondary}
                      />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.chipsRow}>
                  {/* Savings Chip */}
                  <Pressable
                    onPress={() => toggleSavings(row)}
                    disabled={
                      !permissions.canManageMeetings ||
                      row.savingsStatus === 'exempt'
                    }
                    style={({ pressed }) => [
                      styles.toggleChip,
                      savingsTone === 'success' && styles.chipPaid,
                      savingsTone === 'warning' && styles.chipPartial,
                      row.savingsStatus === 'exempt' && styles.chipExempt,
                      pressed &&
                        permissions.canManageMeetings &&
                        row.savingsStatus !== 'exempt' && { opacity: 0.85 },
                    ]}
                  >
                    <Ionicons
                      name={
                        row.savingsStatus === 'paid'
                          ? 'checkmark-circle-outline'
                          : row.savingsStatus === 'partial'
                          ? 'pie-chart-outline'
                          : 'ellipse-outline'
                      }
                      size={16}
                      color={
                        savingsTone === 'success'
                          ? colors.success
                          : savingsTone === 'warning'
                          ? colors.warning
                          : colors.textMuted
                      }
                    />
                    <Text
                      style={[
                        styles.chipText,
                        savingsTone === 'success' && { color: colors.success },
                        savingsTone === 'warning' && { color: colors.warning },
                      ]}
                    >
                      {row.savingsStatus === 'exempt'
                        ? t.common.exempt
                        : row.savingsStatus === 'partial'
                        ? `${formatEur(row.paidSavingsCents, lang)} / ${formatEur(
                            row.expectedSavingsCents,
                            lang
                          )}`
                        : formatEur(row.expectedSavingsCents, lang)}
                    </Text>
                  </Pressable>

                  {/* Food Chip */}
                  <Pressable
                    onPress={() => toggleFood(row)}
                    disabled={
                      !permissions.canManageMeetings ||
                      row.foodStatus === 'exempt'
                    }
                    style={({ pressed }) => [
                      styles.toggleChip,
                      foodTone === 'success' && styles.chipPaid,
                      foodTone === 'warning' && styles.chipPartial,
                      row.foodStatus === 'exempt' && styles.chipExempt,
                      pressed &&
                        permissions.canManageMeetings &&
                        row.foodStatus !== 'exempt' && { opacity: 0.85 },
                    ]}
                  >
                    <Ionicons
                      name="restaurant-outline"
                      size={16}
                      color={
                        foodTone === 'success'
                          ? colors.success
                          : foodTone === 'warning'
                          ? colors.warning
                          : colors.textMuted
                      }
                    />
                    <Text
                      style={[
                        styles.chipText,
                        foodTone === 'success' && { color: colors.success },
                        foodTone === 'warning' && { color: colors.warning },
                      ]}
                    >
                      {row.foodStatus === 'exempt'
                        ? t.common.exempt
                        : formatEur(row.expectedFoodCents, lang)}
                    </Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}
        </View>

        {permissions.canHardDelete ? (
          <View style={{ marginTop: spacing.xl }}>
            <SecondaryButton
              label={t.common.delete}
              icon="trash-outline"
              danger
              onPress={handleDelete}
            />
          </View>
        ) : null}
      </ScrollView>

      {/* Edit Contribution Modal */}
      <Modal
        visible={!!editingStatus}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingStatus(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: spacing.lg + Math.max(insets.bottom, 8) },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {editingStatus?.member.fullName}
              </Text>
              <Pressable
                onPress={() => setEditingStatus(null)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <Ionicons
                  name="close-outline"
                  size={22}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>
            <ScrollView
              style={{
                maxHeight: Math.round(windowHeight * 0.6),
                marginTop: spacing.md,
              }}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.modeLabel}>{t.meetings.contributionModeLabel}</Text>
              <View style={styles.modeRow}>
                <Pressable
                  onPress={() => setEditMode('full')}
                  style={[
                    styles.modeChip,
                    editMode === 'full' && styles.modeChipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeChipText,
                      editMode === 'full' && { color: colors.white },
                    ]}
                  >
                    {t.common.fullContribution}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setEditMode('split')}
                  style={[
                    styles.modeChip,
                    editMode === 'split' && styles.modeChipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.modeChipText,
                      editMode === 'split' && { color: colors.white },
                    ]}
                  >
                    {t.common.splitContribution}
                  </Text>
                </Pressable>
              </View>

              {editMode === 'full' ? (
                <InputField
                  label={t.meetings.savingsPaidLabel}
                  value={savingsInput}
                  onChangeText={setSavingsInput}
                  keyboardType="decimal-pad"
                />
              ) : (
                <View style={{ marginBottom: spacing.md }}>
                  <Text style={styles.modeLabel}>
                    {t.meetings.splitContributorsLabel}
                  </Text>
                  {splitRows.map((sr, idx) => (
                    <View key={idx} style={styles.splitInputRow}>
                      <View style={{ flex: 2 }}>
                        <InputField
                          label={`#${idx + 1}`}
                          value={sr.name}
                          onChangeText={(txt) =>
                            setSplitRows((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, name: txt } : p
                              )
                            )
                          }
                          placeholder={t.meetings.contributorNamePlaceholder}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <InputField
                          label="€"
                          value={sr.amount}
                          onChangeText={(txt) =>
                            setSplitRows((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, amount: txt } : p
                              )
                            )
                          }
                          keyboardType="decimal-pad"
                        />
                      </View>
                      {splitRows.length > 2 ? (
                        <Pressable
                          onPress={() =>
                            setSplitRows((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          style={styles.removeSplitBtn}
                          hitSlop={6}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={18}
                            color={colors.danger}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                  <SecondaryButton
                    label={t.meetings.addContributor}
                    onPress={() =>
                      setSplitRows((prev) => [...prev, { name: '', amount: '' }])
                    }
                  />
                </View>
              )}

              <InputField
                label={t.meetings.foodPaidLabel}
                value={foodInput}
                onChangeText={setFoodInput}
                keyboardType="decimal-pad"
              />
              <InputField
                label={t.meetings.paymentDateLabel}
                value={paidAtInput}
                onChangeText={setPaidAtInput}
                placeholder="YYYY-MM-DD"
              />
              <InputField
                label={t.common.notes}
                value={noteInput}
                onChangeText={setNoteInput}
              />
            </ScrollView>
            <View style={styles.shareRow}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setEditingStatus(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.save}
                onPress={handleSaveEdit}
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
  content: { padding: spacing.lg, paddingBottom: 40 },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  meetingTitle: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  recipientInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mutedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  totalsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  totalBox: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
  },
  totalLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.textMuted,
  },
  totalVal: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    color: colors.text,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  totalSub: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  payoutBanner: {
    marginTop: spacing.md,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  payoutText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  shareRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  tapHint: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  memberCard: { padding: spacing.md },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  memberName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  paidDateBadge: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  metaDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 6,
  },
  splitBreakdownText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.warning,
    fontVariant: ['tabular-nums'],
  },
  modeLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  modeRow: { flexDirection: 'row', gap: 8, marginBottom: spacing.md },
  modeChip: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.text,
  },
  splitInputRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  removeSplitBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  editIconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -8,
  },
  chipsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  toggleChip: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  chipPaid: {
    backgroundColor: colors.successBg,
    borderColor: colors.success,
  },
  chipPartial: {
    backgroundColor: colors.warningBg,
    borderColor: colors.warning,
  },
  chipExempt: {
    opacity: 0.6,
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(28, 25, 23, 0.45)',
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
  },
  modalCloseBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: -10,
  },
});
