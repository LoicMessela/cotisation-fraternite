import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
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
  ReadOnlyBanner,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '../components/UI';
import { useBook } from '../context/BookContext';
import {
  ALL_BUREAU_ROLES,
  getEligibleBureauMembers,
} from '../domain/permissions';
import type { MemberRole } from '../domain/types';
import { colors, radius, spacing } from '../theme/tokens';

export default function BureauGovernanceScreen() {
  const {
    settings,
    t,
    members,
    permissions,
    toggleEligibleAdminRole,
    assignRoleToMember,
  } = useBook();

  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);
  const [assigningRole, setAssigningRole] = useState<MemberRole | null>(null);

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => m.isActive)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [members]
  );

  const enabledRoles = useMemo(
    () =>
      ALL_BUREAU_ROLES.filter((role) =>
        settings.eligibleAdminRoles.includes(role)
      ),
    [settings.eligibleAdminRoles]
  );

  const eligibleMembers = useMemo(
    () => getEligibleBureauMembers(members, settings.eligibleAdminRoles),
    [members, settings.eligibleAdminRoles]
  );

  const handleAssignMember = async (memberId: string, role: MemberRole) => {
    await assignRoleToMember(memberId, role);
    setAssigningRole(null);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + Math.max(insets.bottom, 12) },
        ]}
      >
        {!permissions.canManageBureau ? (
          <ReadOnlyBanner text={t.bureau.superAdminOnlyHint} />
        ) : null}

        <Text style={styles.subtitle}>{t.bureau.subtitle}</Text>

        {/* Card 1: Eligible Admin Roles for This Season */}
        <SectionHeader title={t.bureau.eligibleRolesTitle} />
        <Card>
          <Text style={styles.hintText}>{t.bureau.eligibleRolesHint}</Text>
          <View style={styles.list}>
            {ALL_BUREAU_ROLES.map((role, index) => {
              const isEnabled = settings.eligibleAdminRoles.includes(role);
              return (
                <View
                  key={role}
                  style={[
                    styles.roleToggleRow,
                    index === 0 && styles.firstRow,
                  ]}
                >
                  <Text style={styles.roleLabel}>{t.roles[role]}</Text>
                  <Switch
                    value={isEnabled}
                    onValueChange={() => toggleEligibleAdminRole(role)}
                    disabled={!permissions.canManageBureau}
                    trackColor={{ true: colors.primary }}
                  />
                </View>
              );
            })}
          </View>
        </Card>

        {/* Card 2: Appointed Bureau Officers */}
        <SectionHeader title={t.bureau.officersTitle} />
        <Card>
          <Text style={styles.hintText}>{t.bureau.officersHint}</Text>
          {enabledRoles.length === 0 ? (
            <Text style={styles.emptyText}>{t.bureau.noEligibleMembers}</Text>
          ) : (
            <View style={styles.list}>
              {enabledRoles.map((role, index) => {
                const assigned = activeMembers.filter((m) => m.role === role);
                const rowContent = (
                  <View
                    style={[
                      styles.officerRow,
                      index === 0 && styles.firstRow,
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.roleLabel}>{t.roles[role]}</Text>
                      {assigned.length > 0 ? (
                        <Text style={styles.assignedText}>
                          {assigned.map((m) => m.fullName).join(', ')}
                        </Text>
                      ) : (
                        <Text style={styles.unassignedText}>
                          {t.bureau.unassigned}
                        </Text>
                      )}
                    </View>
                    {permissions.canManageBureau ? (
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.textMuted}
                      />
                    ) : null}
                  </View>
                );

                if (permissions.canManageBureau) {
                  return (
                    <Pressable
                      key={role}
                      onPress={() => setAssigningRole(role)}
                    >
                      {rowContent}
                    </Pressable>
                  );
                }

                return <View key={role}>{rowContent}</View>;
              })}
            </View>
          )}
        </Card>

        {/* Card 3: Eligible Bureau Admins Summary */}
        <SectionHeader title={t.bureau.eligibleSummaryTitle} />
        <Card>
          {eligibleMembers.length === 0 ? (
            <Text style={styles.emptyText}>{t.bureau.noEligibleMembers}</Text>
          ) : (
            <View style={styles.list}>
              {eligibleMembers.map((m, index) => (
                <View
                  key={m.id}
                  style={[
                    styles.summaryRow,
                    index === 0 && styles.firstRow,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.memberName}>{m.fullName}</Text>
                    {m.phone ? (
                      <Text style={styles.mutedText}>{m.phone}</Text>
                    ) : null}
                  </View>
                  <StatusPill label={t.roles[m.role]} tone="success" />
                </View>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      {/* Assign Member to Bureau Role Modal (Super Admin Only) */}
      <Modal
        visible={assigningRole !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setAssigningRole(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {assigningRole
                  ? `${t.bureau.assignMember}: ${t.roles[assigningRole]}`
                  : t.bureau.assignMember}
              </Text>
              <Pressable
                onPress={() => setAssigningRole(null)}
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
              {assigningRole ? (
                <View style={styles.list}>
                  {activeMembers.map((m, index) => {
                    const isHolder = m.role === assigningRole;
                    return (
                      <Pressable
                        key={m.id}
                        onPress={() =>
                          handleAssignMember(
                            m.id,
                            isHolder ? 'member' : assigningRole
                          )
                        }
                        style={[
                          styles.pickerRow,
                          index === 0 && styles.firstRow,
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName}>{m.fullName}</Text>
                          <Text style={styles.mutedText}>{t.roles[m.role]}</Text>
                        </View>
                        {isHolder ? (
                          <View style={styles.holderBadgeRow}>
                            <StatusPill
                              label={t.bureau.removeOfficer}
                              tone="danger"
                            />
                          </View>
                        ) : (
                          <Ionicons
                            name="add-circle-outline"
                            size={20}
                            color={colors.primary}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </ScrollView>

            <View style={{ marginTop: spacing.md }}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setAssigningRole(null)}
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
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  hintText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    paddingVertical: spacing.xs,
  },
  list: { marginTop: 2 },
  firstRow: { borderTopWidth: 0 },
  roleToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  officerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  roleLabel: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  assignedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.primary,
    marginTop: 2,
  },
  unassignedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    marginTop: 2,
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
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingVertical: 8,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  holderBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
