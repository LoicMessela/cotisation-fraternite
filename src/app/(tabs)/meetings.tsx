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
  SectionHeader,
  StatusPill,
} from '../../components/UI';
import { useBook } from '../../context/BookContext';
import {
  calculateMeetingSummary,
  suggestNextRecipient,
} from '../../domain/meetingMath';
import { formatDisplayDate, formatEur, parseEurToCents, todayIsoDate } from '../../domain/money';
import { colors, radius, spacing } from '../../theme/tokens';

export default function MeetingsScreen() {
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
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalScrollMaxHeight = Math.round(windowHeight * 0.6);
  const modalSheetPaddingBottom = spacing.lg + Math.max(insets.bottom, 8);

  // Pre-launch Season Setup state (Bureau Admin only)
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

  const openSeasonSetup = () => {
    if (!permissions.canManageSeasonRules) return;
    setSeasonNameInput(settings.seasonName);
    setSavingsInput(String(settings.monthlySavingsCents / 100));
    setFoodInput(String(settings.foodFeeCents / 100));
    setSolidarityInput(String(settings.annualSolidarityCents / 100));
    setMemberCountInput(String(settings.targetMemberCount));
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
      Alert.alert(t.meetings.seasonSetupTitle, t.common.invalidAmount);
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
    if (launch) {
      Alert.alert(t.meetings.title, t.meetings.seasonLaunchedToast);
    }
  };

  const handlePrepareNewSeason = () => {
    if (!permissions.canManageSeasonRules) return;
    Alert.alert(
      t.meetings.prepareNewSeason,
      t.meetings.prepareNewSeasonConfirm,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.confirm,
          onPress: async () => {
            await updateSettings({ seasonLaunched: false });
            openSeasonSetup();
          },
        },
      ]
    );
  };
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

  const [modalVisible, setModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(todayIsoDate());
  const [recipientId, setRecipientId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const openCreateModal = () => {
    if (!permissions.canManageMeetings) return;
    const suggested = suggestNextRecipient(members, meetings);
    const today = todayIsoDate();
    const monthLabel = new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', {
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    setTitle(
      lang === 'fr' ? `Réunion ${monthLabel}` : `${monthLabel} Meeting`
    );
    setMeetingDate(today);
    setRecipientId(suggested?.id ?? null);
    setNotes('');
    setModalVisible(true);
  };

  const handleCreate = async () => {
    if (!permissions.canManageMeetings) return;
    if (!title.trim()) {
      Alert.alert(t.meetings.newMeeting, t.meetings.meetingTitlePlaceholder);
      return;
    }
    const created = await createMeeting({
      title: title.trim(),
      meetingDate: meetingDate.trim() || todayIsoDate(),
      recipientMemberId: recipientId,
      notes: notes.trim(),
    });
    setModalVisible(false);
    router.push(`/meeting/${created.id}`);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {!permissions.isAnyAdmin ? (
          <ReadOnlyBanner text={t.common.readOnlyBanner} />
        ) : null}

        {/* Season Status & Pre-Launch Amount Adjustment Card */}
        <Card style={{ marginBottom: spacing.md, padding: spacing.md }}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{settings.seasonName}</Text>
              <Text style={styles.mutedText}>
                {formatEur(settings.monthlySavingsCents, lang)} •{' '}
                {formatEur(settings.foodFeeCents, lang)} •{' '}
                {formatEur(settings.annualSolidarityCents, lang)}/yr
              </Text>
            </View>
            <StatusPill
              label={
                settings.seasonLaunched
                  ? t.common.active
                  : t.meetings.waiting
              }
              tone={settings.seasonLaunched ? 'success' : 'warning'}
            />
          </View>

          {permissions.canManageSeasonRules ? (
            <View style={{ marginTop: spacing.sm }}>
              {!settings.seasonLaunched ? (
                <SecondaryButton
                  label={t.meetings.seasonSetupTitle}
                  icon="options-outline"
                  onPress={openSeasonSetup}
                />
              ) : (
                <SecondaryButton
                  label={t.meetings.prepareNewSeason}
                  icon="refresh-outline"
                  onPress={handlePrepareNewSeason}
                />
              )}
            </View>
          ) : null}
        </Card>

        {permissions.canManageMeetings ? (
          <PrimaryButton
            label={t.meetings.newMeeting}
            icon="add-circle-outline"
            onPress={openCreateModal}
            disabled={activeMembers.length === 0}
          />
        ) : null}

        {activeMembers.length === 0 ? (
          <EmptyState icon="people-outline" message={t.common.noMembersYet} />
        ) : (
          <>
            {/* Rotation Cycle */}
            <SectionHeader title={t.meetings.rotationTitle} />
            <Card>
              <View style={styles.rotationWrap}>
                {activeMembers.map((m) => {
                  const count = receivedCounts.get(m.id) ?? 0;
                  return (
                    <View
                      key={m.id}
                      style={[
                        styles.rotationChip,
                        count > 0
                          ? {
                              backgroundColor: colors.successBg,
                              borderColor: colors.success,
                            }
                          : {
                              backgroundColor: colors.surfaceMuted,
                              borderColor: colors.border,
                            },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rotationText,
                          count > 0 && { color: colors.success },
                        ]}
                      >
                        #{m.rotationOrder} {m.fullName.split(' ')[0]}
                      </Text>
                      {count > 0 ? (
                        <View style={styles.rotationDoneBadge}>
                          <Ionicons
                            name="checkmark-outline"
                            size={16}
                            color={colors.success}
                          />
                          {count > 1 ? (
                            <Text
                              style={[
                                styles.rotationText,
                                { color: colors.success },
                              ]}
                            >
                              {count}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Card>

            {/* Meetings History */}
            <SectionHeader title={t.meetings.title} />
            {meetings.length === 0 ? (
              <EmptyState icon="book-outline" message={t.home.noMeetingsYet} />
            ) : (
              <View style={{ gap: spacing.md }}>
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
                    <Pressable
                      key={mtg.id}
                      onPress={() => router.push(`/meeting/${mtg.id}`)}
                      style={({ pressed }) => pressed && { opacity: 0.85 }}
                    >
                      <Card>
                        <View style={styles.rowBetween}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.cardTitle}>{mtg.title}</Text>
                            <Text style={styles.mutedText}>
                              {formatDisplayDate(mtg.meetingDate, lang)}
                              {recipient ? ` • ${recipient.fullName}` : ''}
                            </Text>
                          </View>
                          <StatusPill
                            label={
                              mtg.potPaidOut
                                ? t.common.paid
                                : t.meetings.waiting
                            }
                            tone={mtg.potPaidOut ? 'success' : 'warning'}
                          />
                        </View>
                        <View style={styles.metricsRow}>
                          <View style={styles.metricItem}>
                            <Ionicons
                              name="wallet-outline"
                              size={16}
                              color={colors.textMuted}
                            />
                            <Text style={styles.metricText}>
                              {formatEur(summary.collectedPotCents, lang)} /{' '}
                              {formatEur(summary.expectedPotCents, lang)} (
                              {summary.savingsPaidCount}/
                              {summary.savingsExpectedCount})
                            </Text>
                          </View>
                          <View style={styles.metricItem}>
                            <Ionicons
                              name="restaurant-outline"
                              size={16}
                              color={colors.textMuted}
                            />
                            <Text style={styles.metricText}>
                              {formatEur(summary.collectedFoodCents, lang)}
                            </Text>
                          </View>
                        </View>
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Create Meeting Modal */}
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
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: modalSheetPaddingBottom },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.meetings.newMeeting}</Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <Ionicons name="close-outline" size={22} color={colors.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              style={{ maxHeight: modalScrollMaxHeight, marginTop: spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              <InputField
                label={t.meetings.meetingTitleLabel}
                value={title}
                onChangeText={setTitle}
                placeholder={t.meetings.meetingTitlePlaceholder}
              />
              <InputField
                label={t.meetings.meetingDateLabel}
                value={meetingDate}
                onChangeText={setMeetingDate}
                placeholder="YYYY-MM-DD"
              />

              <Text style={styles.pickerLabel}>{t.meetings.recipientLabel}</Text>
              <View style={styles.pickerWrap}>
                {activeMembers.map((m) => {
                  const selected = recipientId === m.id;
                  return (
                    <Pressable
                      key={m.id}
                      onPress={() => setRecipientId(m.id)}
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
                        #{m.rotationOrder} {m.fullName}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <InputField
                label={t.common.notes}
                value={notes}
                onChangeText={setNotes}
                multiline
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
                onPress={handleCreate}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Pre-Launch Season Setup Modal (Bureau Admin Only) */}
      <Modal
        visible={seasonModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setSeasonModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View
            style={[
              styles.modalSheet,
              { paddingBottom: modalSheetPaddingBottom },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {t.meetings.seasonSetupTitle}
              </Text>
              <Pressable
                onPress={() => setSeasonModalVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <Ionicons name="close-outline" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
            <Text style={[styles.mutedText, { marginTop: 6 }]}>
              {t.meetings.seasonSetupHint}
            </Text>

            <ScrollView
              style={{ maxHeight: modalScrollMaxHeight, marginTop: spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              <InputField
                label={t.meetings.seasonNameLabel}
                value={seasonNameInput}
                onChangeText={setSeasonNameInput}
                placeholder="Season 2026–2027"
              />
              <InputField
                label={t.settings.monthlySavings}
                value={savingsInput}
                onChangeText={setSavingsInput}
                keyboardType="decimal-pad"
              />
              <InputField
                label={t.settings.foodFee}
                value={foodInput}
                onChangeText={setFoodInput}
                keyboardType="decimal-pad"
              />
              <InputField
                label={t.settings.annualSolidarity}
                value={solidarityInput}
                onChangeText={setSolidarityInput}
                keyboardType="decimal-pad"
              />
              <InputField
                label={t.settings.targetMemberCount}
                value={memberCountInput}
                onChangeText={setMemberCountInput}
                keyboardType="number-pad"
              />
            </ScrollView>

            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.save}
                onPress={() => handleSaveAndLaunchSeason(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.meetings.launchSeason}
                icon="rocket-outline"
                onPress={() => handleSaveAndLaunchSeason(true)}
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rotationWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rotationChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rotationDoneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  rotationText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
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
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metricText: {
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
    paddingVertical: 10,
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
  modalActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
