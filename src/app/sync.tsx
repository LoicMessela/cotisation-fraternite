import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Card,
  InputField,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '../components/UI';
import { useBook } from '../context/BookContext';
import { normalizeInviteCode } from '../services/cloudSync';
import { colors, radius, spacing } from '../theme/tokens';

function formatSyncTimestamp(iso: string | null, lang: 'en' | 'fr'): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return date.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export default function CloudSyncScreen() {
  const {
    settings,
    t,
    permissions,
    cloudConfigured,
    syncStatus,
    createCloudSpace,
    joinCloudSpace,
    syncNow,
    disconnectCloudSpace,
  } = useBook();

  const insets = useSafeAreaInsets();
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [busy, setBusy] = useState(false);

  const isConnected = Boolean(
    settings.cloudGroupId && settings.cloudInviteCode
  );

  const statusPill = (() => {
    if (!cloudConfigured) {
      return { label: t.sync.notConfigured, tone: 'warning' as const };
    }
    if (!isConnected) {
      return { label: t.sync.notConnected, tone: 'neutral' as const };
    }
    if (syncStatus === 'syncing') {
      return { label: t.sync.syncing, tone: 'info' as const };
    }
    if (syncStatus === 'offline' || syncStatus === 'error') {
      return { label: t.sync.offlineSaved, tone: 'warning' as const };
    }
    return { label: t.sync.synced, tone: 'success' as const };
  })();

  const handleCreateSpace = async () => {
    setBusy(true);
    try {
      const code = await createCloudSpace();
      Alert.alert(t.sync.title, `${t.sync.groupCreated}: ${code}`);
    } catch (err) {
      Alert.alert(
        t.sync.title,
        err instanceof Error ? err.message : t.sync.offlineSaved
      );
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSpace = async () => {
    const normalized = normalizeInviteCode(inviteCodeInput);
    if (normalized.length < 4) {
      Alert.alert(t.sync.joinGroup, t.sync.invalidCode);
      return;
    }
    setBusy(true);
    try {
      await joinCloudSpace(normalized);
      setInviteCodeInput('');
      Alert.alert(t.sync.title, t.sync.groupJoined);
    } catch (err) {
      Alert.alert(
        t.sync.joinGroup,
        err instanceof Error ? err.message : t.sync.invalidCode
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    try {
      await syncNow();
    } catch (err) {
      Alert.alert(
        t.sync.syncNow,
        err instanceof Error ? err.message : t.sync.offlineSaved
      );
    } finally {
      setBusy(false);
    }
  };

  const handleShareInvite = async () => {
    if (busy || !settings.cloudInviteCode) return;
    await Share.share({
      message: `${settings.groupName}\n${t.sync.inviteCode}: ${settings.cloudInviteCode}`,
    });
  };

  const handleDisconnect = () => {
    if (busy) return;
    Alert.alert(t.sync.disconnect, t.sync.disconnectConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.sync.disconnect,
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await disconnectCloudSpace();
          } finally {
            setBusy(false);
          }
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
        keyboardShouldPersistTaps="handled"
      >
        {/* Status Summary Card */}
        <Card>
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Ionicons
                name={
                  isConnected ? 'cloud-done-outline' : 'cloud-offline-outline'
                }
                size={18}
                color={isConnected ? colors.primary : colors.textSecondary}
              />
              <Text style={styles.cardTitle}>{t.sync.title}</Text>
            </View>
            <StatusPill label={statusPill.label} tone={statusPill.tone} />
          </View>
          <Text style={styles.subtitle}>{t.sync.subtitle}</Text>
        </Card>

        {!cloudConfigured ? (
          <>
            <SectionHeader title={t.sync.notConfigured} />
            <Card>
              <View style={styles.infoRow}>
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={colors.warning}
                />
                <Text style={styles.infoText}>
                  Configure EXPO_PUBLIC_SUPABASE_URL and
                  EXPO_PUBLIC_SUPABASE_ANON_KEY in .env, then run
                  supabase/schema.sql in your Supabase SQL Editor.
                </Text>
              </View>
            </Card>
          </>
        ) : isConnected ? (
          <>
            {/* Connected Group Invite Code Card */}
            <SectionHeader title={t.sync.connected} />
            <Card>
              <Text style={styles.codeLabel}>{t.sync.inviteCode}</Text>
              <View style={styles.codeBox}>
                <Text selectable style={styles.codeValue}>
                  {settings.cloudInviteCode}
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Text style={styles.metaLabel}>{t.sync.lastSynced}</Text>
                <Text style={styles.metaValue}>
                  {formatSyncTimestamp(settings.lastSyncedAt, settings.language)}
                </Text>
              </View>

              <View style={styles.actionsStack}>
                <PrimaryButton
                  label={t.sync.syncNow}
                  icon="sync-outline"
                  onPress={handleSyncNow}
                  disabled={busy || syncStatus === 'syncing'}
                />
                <SecondaryButton
                  label={t.sync.shareInvite}
                  icon="share-social-outline"
                  onPress={handleShareInvite}
                />
                <SecondaryButton
                  label={t.sync.disconnect}
                  icon="unlink-outline"
                  danger
                  onPress={handleDisconnect}
                />
              </View>
            </Card>
          </>
        ) : (
          <>
            {/* Join Existing Group Card (Open to Everyone) */}
            <SectionHeader title={t.sync.joinPromptTitle} />
            <Card>
              <Text style={styles.hintText}>{t.sync.joinPromptHint}</Text>
              <InputField
                label={t.sync.inviteCode}
                value={inviteCodeInput}
                onChangeText={setInviteCodeInput}
                placeholder={t.sync.inviteCodePlaceholder}
                autoCapitalize="characters"
              />
              <PrimaryButton
                label={t.sync.joinGroup}
                icon="enter-outline"
                onPress={handleJoinSpace}
                disabled={busy}
              />
            </Card>

            {/* Create Group Space Card (Super Admin Only) */}
            {permissions.isSuperAdmin ? (
              <>
                <SectionHeader title={t.sync.createGroup} />
                <Card>
                  <Text style={styles.hintText}>{t.sync.subtitle}</Text>
                  <PrimaryButton
                    label={t.sync.createGroup}
                    icon="cloud-upload-outline"
                    onPress={handleCreateSpace}
                    disabled={busy}
                  />
                </Card>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: 40 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  cardTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  hintText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  codeLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  codeBox: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.primaryLight,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeValue: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    color: colors.primary,
    letterSpacing: 1.5,
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  metaLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
  },
  metaValue: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  actionsStack: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
