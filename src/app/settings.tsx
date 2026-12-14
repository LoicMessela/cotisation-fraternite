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
  Switch,
  Text,
  useWindowDimensions,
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
import { parseEurToCents } from '../domain/money';
import { getEligibleBureauMembers } from '../domain/permissions';
import {
  decryptAndValidateBackup,
  exportBackupToFile,
  pickAndValidateBackupFile,
} from '../services/exportImport';
import { colors, radius, spacing } from '../theme/tokens';

export default function SettingsScreen() {
  const {
    settings,
    t,
    members,
    permissions,
    cloudConfigured,
    hasSuperPin,
    hasPin,
    biometricsAvailable,
    setupSuperAdminPin,
    setupBureauPin,
    unlockSuperAdminWithPin,
    unlockSuperAdminWithBiometrics,
    unlockBureauAdminWithPin,
    lockAdminMode,
    updateSettings,
    exportBackup,
    importBackup,
    loadSampleData,
    resetAllData,
  } = useBook();

  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const modalMaxHeight = Math.round(windowHeight * 0.6);
  const modalBottomPadding = spacing.lg + Math.max(insets.bottom, 8);

  const [groupName, setGroupName] = useState(settings.groupName);
  const [targetMemberCount, setTargetMemberCount] = useState(
    String(settings.targetMemberCount)
  );
  const [monthlySavings, setMonthlySavings] = useState(
    String(settings.monthlySavingsCents / 100)
  );
  const [foodFee, setFoodFee] = useState(String(settings.foodFeeCents / 100));
  const [annualSolidarity, setAnnualSolidarity] = useState(
    String(settings.annualSolidarityCents / 100)
  );
  const [loanRatePct, setLoanRatePct] = useState(
    String(Math.round(settings.loanRatePerPeriod * 100))
  );
  const [alertDays, setAlertDays] = useState(String(settings.alertDaysBefore));
  const [recipientPaysSavings, setRecipientPaysSavings] = useState(
    settings.recipientPaysSavings
  );
  const [recipientPaysFood, setRecipientPaysFood] = useState(
    settings.recipientPaysFood
  );

  // PIN modals
  const [pinModalMode, setPinModalMode] = useState<
    'set_super' | 'set_bureau' | 'unlock_super' | 'unlock_bureau' | null
  >(null);
  const [pinInput, setPinInput] = useState('');
  const [selectedBureauMemberId, setSelectedBureauMemberId] = useState<
    string | null
  >(null);

  const eligibleBureauMembers = useMemo(
    () => getEligibleBureauMembers(members, settings.eligibleAdminRoles),
    [members, settings.eligibleAdminRoles]
  );

  const activeBureauMember = useMemo(
    () =>
      settings.activeBureauMemberId
        ? members.find((m) => m.id === settings.activeBureauMemberId) ?? null
        : null,
    [members, settings.activeBureauMemberId]
  );

  // Encrypted backup export/import
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [pendingEncryptedJson, setPendingEncryptedJson] = useState<string | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');

  const handlePinSubmit = async () => {
    const cleaned = pinInput.trim();
    if (pinModalMode === 'set_super' || pinModalMode === 'set_bureau') {
      if (!/^\d{4,6}$/.test(cleaned)) {
        Alert.alert(t.settings.modeSection, t.settings.pinTooShort);
        return;
      }
      if (pinModalMode === 'set_super') {
        await setupSuperAdminPin(cleaned);
      } else {
        await setupBureauPin(cleaned);
      }
      setPinModalMode(null);
      setPinInput('');
      Alert.alert(t.settings.modeSection, t.settings.pinSaved);
      return;
    }

    if (pinModalMode === 'unlock_super') {
      if (hasSuperPin && !/^\d{4,6}$/.test(cleaned)) {
        Alert.alert(t.settings.modeSection, t.settings.pinTooShort);
        return;
      }
      const ok = await unlockSuperAdminWithPin(cleaned);
      if (!ok) {
        Alert.alert(t.settings.modeSection, t.settings.wrongPin);
        return;
      }
      setPinModalMode(null);
      setPinInput('');
      return;
    }

    if (pinModalMode === 'unlock_bureau') {
      if (!selectedBureauMemberId) {
        Alert.alert(t.bureau.unlockBureauAdmin, t.common.selectMember);
        return;
      }
      if (hasPin && !/^\d{4,6}$/.test(cleaned)) {
        Alert.alert(t.bureau.unlockBureauAdmin, t.settings.pinTooShort);
        return;
      }
      const ok = await unlockBureauAdminWithPin(selectedBureauMemberId, cleaned);
      if (!ok) {
        Alert.alert(t.bureau.unlockBureauAdmin, t.settings.wrongPin);
        return;
      }
      setPinModalMode(null);
      setPinInput('');
    }
  };

  const handleBiometricUnlock = async () => {
    const ok = await unlockSuperAdminWithBiometrics();
    if (!ok) {
      Alert.alert(t.settings.modeSection, t.settings.wrongPin);
    }
  };

  const openUnlockBureauModal = () => {
    setSelectedBureauMemberId(eligibleBureauMembers[0]?.id ?? null);
    setPinInput('');
    setPinModalMode('unlock_bureau');
  };

  const openUnlockSuperModal = () => {
    if (!hasSuperPin) {
      void unlockSuperAdminWithPin('');
      return;
    }
    setPinInput('');
    setPinModalMode('unlock_super');
  };

  const handleSaveRules = async () => {
    const sCents = parseEurToCents(monthlySavings);
    const fCents = parseEurToCents(foodFee);
    const solCents = parseEurToCents(annualSolidarity);
    const rateNum = Number(loanRatePct.replace(',', '.'));
    const daysNum = parseInt(alertDays, 10);
    const memberCountNum = parseInt(targetMemberCount, 10);

    if (
      sCents === null ||
      fCents === null ||
      solCents === null ||
      !Number.isFinite(rateNum) ||
      rateNum < 0 ||
      !Number.isFinite(daysNum) ||
      daysNum < 0 ||
      !Number.isFinite(memberCountNum) ||
      memberCountNum < 2
    ) {
      Alert.alert(t.settings.rulesSection, t.common.invalidAmount);
      return;
    }

    await updateSettings({
      groupName: groupName.trim() || 'Cotisation Fraternité',
      targetMemberCount: memberCountNum,
      monthlySavingsCents: sCents,
      foodFeeCents: fCents,
      annualSolidarityCents: solCents,
      loanRatePerPeriod: rateNum / 100,
      alertDaysBefore: daysNum,
      recipientPaysSavings,
      recipientPaysFood,
    });
    Alert.alert(t.settings.title, t.settings.rulesSaved);
  };

  const handleExport = async () => {
    try {
      const payload = await exportBackup();
      await exportBackupToFile(payload, exportPassphrase);
    } catch (err) {
      Alert.alert(
        t.settings.exportBackup,
        err instanceof Error ? err.message : 'Export failed'
      );
    }
  };

  const confirmAndImport = (payload: Parameters<typeof importBackup>[0]) => {
    Alert.alert(t.settings.importConfirmTitle, t.settings.importConfirmBody, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.confirm,
        onPress: async () => {
          await importBackup(payload);
          Alert.alert(t.settings.title, t.settings.importSuccess);
        },
      },
    ]);
  };

  const handleImport = async () => {
    const res = await pickAndValidateBackupFile();
    if (res.status === 'cancelled') return;
    if (res.status === 'error') {
      Alert.alert(t.settings.importBackup, res.message);
      return;
    }
    if (res.status === 'encrypted') {
      setImportPassphrase('');
      setPendingEncryptedJson(res.rawJson);
      return;
    }
    confirmAndImport(res.payload);
  };

  const handleDecryptAndImport = () => {
    if (!pendingEncryptedJson) return;
    const res = decryptAndValidateBackup(pendingEncryptedJson, importPassphrase);
    if (!res.ok) {
      Alert.alert(t.settings.importBackup, res.error);
      return;
    }
    setPendingEncryptedJson(null);
    setImportPassphrase('');
    confirmAndImport(res.payload);
  };

  const handleLoadSample = () => {
    Alert.alert(t.settings.loadSample, t.settings.loadSampleConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.confirm,
        onPress: async () => {
          await loadSampleData();
          Alert.alert(t.settings.title, t.settings.sampleLoaded);
        },
      },
    ]);
  };

  const handleReset = () => {
    Alert.alert(t.settings.resetAll, t.settings.resetConfirm, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: async () => {
          await resetAllData();
          Alert.alert(t.settings.title, t.settings.resetDone);
        },
      },
    ]);
  };

  const activeMembers = members.filter((m) => m.isActive);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + Math.max(insets.bottom, 12) },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {/* Language */}
        <SectionHeader title={t.settings.language} />
        <Card>
          <View style={styles.langRow}>
            <Pressable
              onPress={() => updateSettings({ language: 'en' })}
              style={[
                styles.langBtn,
                settings.language === 'en' && styles.langBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.langText,
                  settings.language === 'en' && styles.langTextActive,
                ]}
              >
                English
              </Text>
            </Pressable>
            <Pressable
              onPress={() => updateSettings({ language: 'fr' })}
              style={[
                styles.langBtn,
                settings.language === 'fr' && styles.langBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.langText,
                  settings.language === 'fr' && styles.langTextActive,
                ]}
              >
                Français
              </Text>
            </Pressable>
          </View>
        </Card>

        {/* Access Mode & Security (3-Tier Governance) */}
        <SectionHeader title={t.settings.modeSection} />
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>
                {t.bureau.accessLevelLabel}
              </Text>
              {settings.accessLevel === 'bureau_admin' && activeBureauMember ? (
                <Text style={styles.activeOfficerText}>
                  {activeBureauMember.fullName} · {t.roles[activeBureauMember.role]}
                </Text>
              ) : null}
            </View>
            <StatusPill
              label={
                settings.accessLevel === 'super_admin'
                  ? t.bureau.superAdminLevel
                  : settings.accessLevel === 'bureau_admin'
                  ? t.bureau.bureauAdminLevel
                  : t.bureau.memberLevel
              }
              tone={
                settings.accessLevel === 'super_admin'
                  ? 'success'
                  : settings.accessLevel === 'bureau_admin'
                  ? 'warning'
                  : 'info'
              }
            />
          </View>
          <Text style={[styles.mutedText, { marginBottom: spacing.md }]}>
            {t.settings.staffModeHint}
          </Text>

          <View style={{ gap: spacing.sm }}>
            {settings.accessLevel === 'super_admin' ? (
              <>
                <PrimaryButton
                  label={t.bureau.title}
                  icon="shield-checkmark-outline"
                  onPress={() => router.push('/bureau')}
                />
                <SecondaryButton
                  label={
                    hasSuperPin
                      ? t.bureau.changeSuperAdminPin
                      : t.bureau.setSuperAdminPin
                  }
                  icon="key-outline"
                  onPress={() => {
                    setPinInput('');
                    setPinModalMode('set_super');
                  }}
                />
                <SecondaryButton
                  label={
                    hasPin ? t.bureau.changeBureauPin : t.bureau.setBureauPin
                  }
                  icon="keypad-outline"
                  onPress={() => {
                    setPinInput('');
                    setPinModalMode('set_bureau');
                  }}
                />
                <SecondaryButton
                  label={t.settings.lockAdmin}
                  icon="lock-closed-outline"
                  onPress={lockAdminMode}
                />
              </>
            ) : settings.accessLevel === 'bureau_admin' ? (
              <>
                <PrimaryButton
                  label={t.bureau.unlockSuperAdmin}
                  icon="shield-outline"
                  onPress={openUnlockSuperModal}
                />
                {biometricsAvailable && hasSuperPin ? (
                  <SecondaryButton
                    label={t.settings.unlockBiometric}
                    icon="finger-print-outline"
                    onPress={handleBiometricUnlock}
                  />
                ) : null}
                <SecondaryButton
                  label={t.bureau.title}
                  icon="people-outline"
                  onPress={() => router.push('/bureau')}
                />
                <SecondaryButton
                  label={t.settings.lockAdmin}
                  icon="lock-closed-outline"
                  onPress={lockAdminMode}
                />
              </>
            ) : (
              <>
                <PrimaryButton
                  label={t.bureau.unlockBureauAdmin}
                  icon="lock-open-outline"
                  onPress={openUnlockBureauModal}
                />
                <SecondaryButton
                  label={t.bureau.unlockSuperAdmin}
                  icon="shield-outline"
                  onPress={openUnlockSuperModal}
                />
                {biometricsAvailable && hasSuperPin ? (
                  <SecondaryButton
                    label={t.settings.unlockBiometric}
                    icon="finger-print-outline"
                    onPress={handleBiometricUnlock}
                  />
                ) : null}
                <SecondaryButton
                  label={t.bureau.title}
                  icon="people-outline"
                  onPress={() => router.push('/bureau')}
                />
              </>
            )}
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchTitle}>{t.settings.appLock}</Text>
              <Text style={styles.mutedText}>{t.settings.appLockHint}</Text>
            </View>
            <Switch
              value={settings.appLockEnabled}
              onValueChange={(val) => updateSettings({ appLockEnabled: val })}
              trackColor={{ true: colors.primary }}
            />
          </View>
        </Card>

        {/* My Profile on This Phone */}
        <SectionHeader title={t.settings.myProfileSection} />
        <Card>
          <Text style={[styles.mutedText, { marginBottom: spacing.md }]}>
            {t.settings.myProfileHint}
          </Text>
          <View style={styles.pickerWrap}>
            <Pressable
              onPress={() => updateSettings({ currentMemberId: null })}
              style={[
                styles.pickerChip,
                !settings.currentMemberId && styles.pickerChipSelected,
              ]}
            >
              <Text
                style={[
                  styles.pickerChipText,
                  !settings.currentMemberId && { color: colors.white },
                ]}
              >
                {t.settings.myProfileNone}
              </Text>
            </Pressable>
            {activeMembers.map((m) => {
              const selected = settings.currentMemberId === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => updateSettings({ currentMemberId: m.id })}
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
        </Card>

        {/* Cloud Sync */}
        <SectionHeader title={t.sync.title} />
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>
                {settings.cloudGroupId && settings.cloudInviteCode
                  ? `${t.sync.connected} · ${settings.cloudInviteCode}`
                  : !cloudConfigured
                  ? t.sync.notConfigured
                  : t.sync.notConnected}
              </Text>
              <Text style={styles.mutedText}>{t.sync.subtitle}</Text>
            </View>
            <StatusPill
              label={
                settings.cloudGroupId
                  ? t.sync.connected
                  : !cloudConfigured
                  ? t.sync.notConfigured
                  : t.sync.notConnected
              }
              tone={
                settings.cloudGroupId
                  ? 'success'
                  : !cloudConfigured
                  ? 'warning'
                  : 'neutral'
              }
            />
          </View>
          <SecondaryButton
            label={t.sync.title}
            icon="cloud-outline"
            onPress={() => router.push('/sync')}
            style={{ marginTop: spacing.md }}
          />
        </Card>

        {/* Encrypted Backup & Sharing */}
        <SectionHeader title={t.settings.backupSection} />
        <Card>
          <Text style={[styles.mutedText, { marginBottom: spacing.md }]}>
            {t.settings.backupHint}
          </Text>
          {permissions.canExportBackup ? (
            <InputField
              label={t.settings.passphraseLabel}
              value={exportPassphrase}
              onChangeText={setExportPassphrase}
              placeholder={t.settings.passphrasePlaceholder}
              secureTextEntry
            />
          ) : null}
          <View style={{ gap: spacing.sm }}>
            {permissions.canExportBackup ? (
              <PrimaryButton
                label={t.settings.exportBackup}
                icon="cloud-upload-outline"
                onPress={handleExport}
              />
            ) : null}
            <SecondaryButton
              label={t.settings.importBackup}
              icon="download-outline"
              onPress={handleImport}
            />
          </View>
        </Card>

        {/* Group Rules (Super Admin only) */}
        {permissions.canManageSeasonRules ? (
          <>
            <SectionHeader title={t.settings.rulesSection} />
            <Card>
              {settings.seasonLaunched ? (
                <View style={styles.seasonBannerRow}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={16}
                    color={colors.warning}
                  />
                  <Text style={styles.seasonBannerText}>
                    {t.meetings.seasonLaunchedBanner}
                  </Text>
                </View>
              ) : null}
              <InputField
                label={t.settings.groupName}
                value={groupName}
                onChangeText={setGroupName}
              />
              <InputField
                label={t.settings.targetMemberCount}
                value={targetMemberCount}
                onChangeText={setTargetMemberCount}
                keyboardType="number-pad"
              />
              <InputField
                label={t.settings.monthlySavings}
                value={monthlySavings}
                onChangeText={setMonthlySavings}
                keyboardType="decimal-pad"
                editable={!settings.seasonLaunched}
              />
              <InputField
                label={t.settings.foodFee}
                value={foodFee}
                onChangeText={setFoodFee}
                keyboardType="decimal-pad"
                editable={!settings.seasonLaunched}
              />
              <InputField
                label={t.settings.annualSolidarity}
                value={annualSolidarity}
                onChangeText={setAnnualSolidarity}
                keyboardType="decimal-pad"
                editable={!settings.seasonLaunched}
              />
              <InputField
                label={t.settings.loanRate}
                value={loanRatePct}
                onChangeText={setLoanRatePct}
                keyboardType="decimal-pad"
              />
              <InputField
                label={t.settings.alertDays}
                value={alertDays}
                onChangeText={setAlertDays}
                keyboardType="number-pad"
              />

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { flex: 1, paddingRight: 10 }]}>
                  {t.settings.recipientPaysSavings}
                </Text>
                <Switch
                  value={recipientPaysSavings}
                  onValueChange={setRecipientPaysSavings}
                  trackColor={{ true: colors.primary }}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { flex: 1, paddingRight: 10 }]}>
                  {t.settings.recipientPaysFood}
                </Text>
                <Switch
                  value={recipientPaysFood}
                  onValueChange={setRecipientPaysFood}
                  trackColor={{ true: colors.primary }}
                />
              </View>

              <PrimaryButton
                label={t.settings.saveRules}
                icon="checkmark-outline"
                onPress={handleSaveRules}
                style={{ marginTop: spacing.md }}
              />
            </Card>
          </>
        ) : null}

        {/* Demo & Reset (Super Admin only) */}
        {permissions.canResetData ? (
          <>
            <SectionHeader title={t.settings.demoSection} />
            <Card>
              <View style={{ gap: spacing.sm }}>
                <SecondaryButton
                  label={t.settings.loadSample}
                  icon="sparkles-outline"
                  onPress={handleLoadSample}
                />
                <SecondaryButton
                  label={t.settings.resetAll}
                  icon="trash-outline"
                  danger
                  onPress={handleReset}
                />
              </View>
            </Card>
          </>
        ) : null}
      </ScrollView>

      {/* Admin / Bureau PIN Modal */}
      <Modal
        visible={pinModalMode !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setPinModalMode(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {pinModalMode === 'set_super'
                  ? hasSuperPin
                    ? t.bureau.changeSuperAdminPin
                    : t.bureau.setSuperAdminPin
                  : pinModalMode === 'set_bureau'
                  ? hasPin
                    ? t.bureau.changeBureauPin
                    : t.bureau.setBureauPin
                  : pinModalMode === 'unlock_super'
                  ? t.bureau.unlockSuperAdmin
                  : t.bureau.unlockBureauAdmin}
              </Text>
              <Pressable
                onPress={() => setPinModalMode(null)}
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
              {pinModalMode === 'unlock_bureau' ? (
                <View style={{ marginBottom: spacing.md }}>
                  <Text style={styles.pickerLabel}>
                    {t.bureau.selectBureauMember}
                  </Text>
                  {eligibleBureauMembers.length === 0 ? (
                    <Text style={styles.mutedText}>
                      {t.bureau.noEligibleMembers}
                    </Text>
                  ) : (
                    <View style={styles.pickerWrap}>
                      {eligibleBureauMembers.map((m) => {
                        const selected = selectedBureauMemberId === m.id;
                        return (
                          <Pressable
                            key={m.id}
                            onPress={() => setSelectedBureauMemberId(m.id)}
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
                              {m.fullName} ({t.roles[m.role]})
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                  {!hasPin ? (
                    <Text style={[styles.mutedText, { marginTop: spacing.sm }]}>
                      {t.bureau.noBureauPinHint}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {pinModalMode !== 'unlock_bureau' ||
              (eligibleBureauMembers.length > 0 && hasPin) ? (
                <InputField
                  label={t.settings.enterPin}
                  value={pinInput}
                  onChangeText={setPinInput}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={6}
                  placeholder={t.settings.newPinPlaceholder}
                />
              ) : null}
            </ScrollView>
            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setPinModalMode(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.confirm}
                onPress={handlePinSubmit}
                disabled={
                  pinModalMode === 'unlock_bureau' &&
                  eligibleBureauMembers.length === 0
                }
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Encrypted Backup Passphrase Modal */}
      <Modal
        visible={pendingEncryptedJson !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setPendingEncryptedJson(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.settings.importBackup}</Text>
              <Pressable
                onPress={() => setPendingEncryptedJson(null)}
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
                label={t.settings.passphraseImportLabel}
                value={importPassphrase}
                onChangeText={setImportPassphrase}
                secureTextEntry
              />
            </ScrollView>
            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={() => setPendingEncryptedJson(null)}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.confirm}
                onPress={handleDecryptAndImport}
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
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  seasonBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: spacing.md,
  },
  seasonBannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.warning,
  },
  langRow: { flexDirection: 'row', gap: spacing.sm },
  langBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  langText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  langTextActive: { color: colors.white, fontWeight: '600' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 6,
  },
  switchTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
  },
  activeOfficerText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.primary,
    marginTop: 2,
  },
  pickerLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  switchLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  mutedText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
    marginTop: 2,
  },
  pickerWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
