import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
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
import { formatEur, parseEurToCents } from '../../domain/money';
import { ALL_BUREAU_ROLES } from '../../domain/permissions';
import type { ContributionType, Member, MemberRole } from '../../domain/types';
import { colors, radius, spacing } from '../../theme/tokens';

const ROLES: MemberRole[] = ['member', ...ALL_BUREAU_ROLES];

export default function MembersScreen() {
  const {
    settings,
    t,
    members,
    permissions,
    saveMember,
    removeMember,
    updateSettings,
  } = useBook();
  const lang = settings.language;
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);

  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<MemberRole>('member');
  const [rotationOrder, setRotationOrder] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [contributionType, setContributionType] =
    useState<ContributionType>('full');
  const [shareAmount, setShareAmount] = useState('250');
  const [shareGroup, setShareGroup] = useState('');

  const activeMembers = members.filter((m) => m.isActive);
  const activeFullCount = activeMembers.filter(
    (m) => m.contributionType === 'full'
  ).length;

  const adjustTargetCount = async (delta: number) => {
    if (!permissions.canManageMemberLimit) return;
    const next = Math.max(2, Math.min(50, settings.targetMemberCount + delta));
    await updateSettings({ targetMemberCount: next });
  };

  const openAddModal = () => {
    if (activeFullCount >= settings.targetMemberCount) {
      Alert.alert(
        t.members.seatsFullTitle,
        `${t.members.seatsFullBody} ${settings.targetMemberCount}. ${t.members.seatsFullHint}`
      );
    }
    setEditing(null);
    setFullName('');
    setPhone('');
    setRole('member');
    setRotationOrder(String(members.length + 1));
    setIsActive(true);
    setContributionType(
      activeFullCount >= settings.targetMemberCount ? 'split' : 'full'
    );
    setShareAmount(String(settings.monthlySavingsCents / 200));
    setShareGroup('');
    setModalVisible(true);
  };

  const openEditModal = (m: Member) => {
    setEditing(m);
    setFullName(m.fullName);
    setPhone(m.phone);
    setRole(m.role);
    setRotationOrder(String(m.rotationOrder));
    setIsActive(m.isActive);
    setContributionType(m.contributionType ?? 'full');
    setShareAmount(
      m.shareAmountCents
        ? String(m.shareAmountCents / 100)
        : String(settings.monthlySavingsCents / 200)
    );
    setShareGroup(m.shareGroup ?? '');
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert(t.members.title, t.members.fullName);
      return;
    }
    if (
      !editing &&
      contributionType === 'full' &&
      activeFullCount >= settings.targetMemberCount
    ) {
      Alert.alert(
        t.members.seatsFullTitle,
        `${t.members.seatsFullBody} ${settings.targetMemberCount}. ${t.members.seatsFullHint}`
      );
      return;
    }

    let parsedShare: number | null = null;
    if (contributionType === 'split') {
      const c = parseEurToCents(shareAmount);
      if (c === null || c <= 0) {
        Alert.alert(t.members.title, t.common.invalidAmount);
        return;
      }
      parsedShare = c;
    }

    const order = Math.max(1, parseInt(rotationOrder, 10) || members.length + 1);
    await saveMember({
      id: editing?.id,
      createdAt: editing?.createdAt,
      fullName: fullName.trim(),
      phone: phone.trim(),
      role,
      rotationOrder: order,
      isActive,
      contributionType,
      shareAmountCents: parsedShare,
      shareGroup: contributionType === 'split' ? shareGroup.trim() : '',
    });
    setModalVisible(false);
  };

  const handleDelete = (m: Member) => {
    Alert.alert(t.common.delete, t.members.deleteMemberConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await removeMember(m.id);
          setModalVisible(false);
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {!permissions.isAnyAdmin ? (
          <ReadOnlyBanner text={t.common.readOnlyBanner} />
        ) : null}

        {/* Member Seat Limit Card (Super Admin Only +/- Controls) */}
        <Card style={{ marginBottom: spacing.md, padding: spacing.md }}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.seatLabel}>{t.members.seatLimitLabel}</Text>
              <Text style={styles.seatValue}>
                {activeMembers.length} / {settings.targetMemberCount}
              </Text>
              {!permissions.canManageMemberLimit ? (
                <Text style={styles.mutedText}>{t.members.adminOnlyAdjust}</Text>
              ) : null}
            </View>
            {permissions.canManageMemberLimit ? (
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => adjustTargetCount(-1)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="remove" size={20} color={colors.primary} />
                </Pressable>
                <Pressable
                  onPress={() => adjustTargetCount(1)}
                  style={styles.stepperBtn}
                >
                  <Ionicons name="add" size={20} color={colors.primary} />
                </Pressable>
              </View>
            ) : null}
          </View>
        </Card>

        <View style={styles.topActions}>
          {permissions.canAddEditMembers ? (
            <PrimaryButton
              label={t.members.addMember}
              icon="person-add-outline"
              onPress={openAddModal}
              style={{ flex: 1 }}
            />
          ) : null}
          <SecondaryButton
            label={t.bureau.title}
            icon="shield-checkmark-outline"
            onPress={() => router.push('/bureau')}
            style={!permissions.canAddEditMembers ? { flex: 1 } : undefined}
          />
        </View>

        {members.length === 0 ? (
          <EmptyState icon="people-outline" message={t.common.noMembersYet} />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {members.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => router.push(`/member/${m.id}`)}
              >
                <Card style={{ padding: spacing.md }}>
                  <View style={styles.rowBetween}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>#{m.rotationOrder}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.memberName}>{m.fullName}</Text>
                        <StatusPill
                          label={
                            m.contributionType === 'split'
                              ? `${t.common.splitContribution}${
                                  m.shareAmountCents
                                    ? ` (${formatEur(m.shareAmountCents, lang)})`
                                    : ''
                                }`
                              : t.common.fullContribution
                          }
                          tone={
                            m.contributionType === 'split'
                              ? 'warning'
                              : 'neutral'
                          }
                        />
                        {!m.isActive ? (
                          <StatusPill label={t.common.inactive} tone="neutral" />
                        ) : null}
                      </View>
                      <Text style={styles.mutedText}>
                        {t.roles[m.role]}
                        {m.shareGroup ? ` • ${m.shareGroup}` : ''}
                        {m.phone ? ` • ${m.phone}` : ''}
                      </Text>
                    </View>
                    {permissions.canAddEditMembers ? (
                      <Pressable
                        onPress={() => openEditModal(m)}
                        hitSlop={10}
                        style={styles.iconBtn}
                      >
                        <Ionicons
                          name="create-outline"
                          size={20}
                          color={colors.textSecondary}
                        />
                      </Pressable>
                    ) : (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.textMuted}
                      />
                    )}
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Add / Edit Member Modal */}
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
              <Text style={styles.modalTitle}>
                {editing ? t.members.editMember : t.members.addMember}
              </Text>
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
              <InputField
                label={t.members.fullName}
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Alain Kamga"
              />
              <InputField
                label={t.members.phone}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="+33 6 ..."
              />
              <InputField
                label={t.members.rotationOrder}
                value={rotationOrder}
                onChangeText={setRotationOrder}
                keyboardType="number-pad"
              />

              <Text style={styles.pickerLabel}>{t.members.role}</Text>
              <View style={styles.pickerWrap}>
                {ROLES.map((r) => {
                  const selected = role === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setRole(r)}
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
                        {t.roles[r]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.pickerLabel}>
                {t.members.contributionTypeLabel}
              </Text>
              <View style={styles.pickerWrap}>
                {(['full', 'split'] as ContributionType[]).map((ct) => {
                  const selected = contributionType === ct;
                  return (
                    <Pressable
                      key={ct}
                      onPress={() => setContributionType(ct)}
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
                        {ct === 'full'
                          ? `${t.common.fullContribution} (${formatEur(
                              settings.monthlySavingsCents,
                              lang
                            )})`
                          : t.common.splitContribution}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {contributionType === 'split' ? (
                <>
                  <InputField
                    label={t.members.shareAmountLabel}
                    value={shareAmount}
                    onChangeText={setShareAmount}
                    keyboardType="decimal-pad"
                  />
                  <InputField
                    label={t.members.shareGroupLabel}
                    value={shareGroup}
                    onChangeText={setShareGroup}
                    placeholder="e.g. Seat #4"
                  />
                </>
              ) : null}

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>{t.members.activeMember}</Text>
                <Switch
                  value={isActive}
                  onValueChange={setIsActive}
                  trackColor={{ true: colors.primary }}
                />
              </View>

              {editing && permissions.canHardDelete ? (
                <SecondaryButton
                  label={t.common.delete}
                  icon="trash-outline"
                  danger
                  onPress={() => handleDelete(editing)}
                  style={{ marginTop: spacing.md }}
                />
              ) : null}
            </ScrollView>

            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setModalVisible(false)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.save}
                onPress={handleSave}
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
  topActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryLight,
  },
  avatarText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  seatLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textMuted,
  },
  seatValue: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  stepperRow: { flexDirection: 'row', gap: 8 },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberName: {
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 8,
  },
  switchLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
