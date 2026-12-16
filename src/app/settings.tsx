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
  InputField,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '../components/UI';
import { useBook } from '../context/BookContext';
import { parseEurToCents } from '../domain/money';
import {
  decryptAndValidateBackup,
  exportBackupToFile,
} from '../services/exportImport';
import { colors, radius, spacing } from '../theme/tokens';

export default function SettingsScreen() {
  const { bookVersion, settings } = useBook();
  return <SettingsForm key={settings.accessLevel + ':' + bookVersion} />;
}

function SettingsForm() {
  const {
    settings,
    t,
    permissions,
    hasSuperPin,
    ownerEnrollmentAllowed,
    pendingEncryptedBackup,
    selectEncryptedBackup,
    clearPendingBackup,
    hasPin,
    setupSuperAdminPin,
    setupBureauPin,
    unlockSuperAdminWithPin,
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
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const fr = settings.language === 'fr';

  const closePin = () => {
    setPinInput('');
    setConfirmPin('');
    setPinModalMode(null);
  };

  // Encrypted backup export/import
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [hidePendingBackup, setHidePendingBackup] = useState(false);
  const pendingEncryptedJson = hidePendingBackup ? null : pendingEncryptedBackup;
  const cancelPendingBackup = () => {
    clearPendingBackup();
    setImportPassphrase('');
    setHidePendingBackup(false);
  };
  const [importPassphrase, setImportPassphrase] = useState('');

  const handlePinSubmit = async () => {
    if (pinBusy) return;
    if (!/^\d{8,12}$/.test(pinInput)) {
      Alert.alert(fr ? 'Utilisez 8 à 12 chiffres.' : 'Use 8 to 12 digits.');
      return;
    }
    const setting = pinModalMode === 'set_super' || pinModalMode === 'set_bureau';
    if (setting && pinInput !== confirmPin) {
      Alert.alert(fr ? 'Les codes ne correspondent pas.' : 'The PINs do not match.');
      return;
    }
    setPinBusy(true);
    try {
      if (pinModalMode === 'set_super') await setupSuperAdminPin(pinInput);
      else if (pinModalMode === 'set_bureau') await setupBureauPin(pinInput);
      else {
        const ok = pinModalMode === 'unlock_super'
          ? await unlockSuperAdminWithPin(pinInput)
          : await unlockBureauAdminWithPin(pinInput);
        if (!ok) {
          Alert.alert(fr ? 'Code refusé. Patientez avant de réessayer.' : 'PIN not accepted. Wait before trying again.');
          return;
        }
      }
      closePin();
    } catch {
      Alert.alert(fr ? 'Accès non modifié.' : 'Access was not changed.');
    } finally {
      setPinBusy(false);
    }
  };

  const openPin = (mode: typeof pinModalMode) => {
    setPinInput('');
    setConfirmPin('');
    setPinModalMode(mode);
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
      rateNum < 0 || rateNum > 100 ||
      !Number.isFinite(daysNum) ||
      daysNum < 0 || daysNum > 365 ||
      !Number.isFinite(memberCountNum) ||
      memberCountNum < 2 || memberCountNum > 1000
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
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const payload = await exportBackup();
      await exportBackupToFile(payload, exportPassphrase);
      setExportPassphrase('');
    } catch (err) {
      Alert.alert(
        t.settings.exportBackup,
        err instanceof Error ? err.message : 'Export failed'
      );
    } finally {
      setExportPassphrase('');
      setBackupBusy(false);
    }
  };

  const confirmAndImport = (payload: Parameters<typeof importBackup>[0]) => {
    const d = payload.data;
    const review = fr
      ? `${d.members.length} membres, ${d.meetings.length} réunions, ${d.loans.length} prêts. Cette restauration remplacera les données de cet appareil. Conservez d’abord une sauvegarde chiffrée du registre actuel.`
      : `${d.members.length} members, ${d.meetings.length} meetings, ${d.loans.length} loans. This restore replaces the records on this device. Keep an encrypted backup of the current ledger first.`;
    Alert.alert(t.settings.importConfirmTitle, review, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.confirm,
        onPress: async () => {
          try {
            await importBackup(payload);
            Alert.alert(t.settings.title, t.settings.importSuccess);
          } catch {
            Alert.alert(fr ? 'Restauration impossible.' : 'Restore could not be completed.');
          }
        },
      },
    ]);
  };

  const handleImport = async () => {
    setHidePendingBackup(false);
    try {
      await selectEncryptedBackup();
    } catch (error) {
      Alert.alert(t.settings.importBackup, error instanceof Error ? error.message : 'Backup unavailable.');
    }
  };

  const handleDecryptAndImport = async () => {
    if (!pendingEncryptedJson || backupBusy) return;
    setBackupBusy(true);
    try {
      const res = await decryptAndValidateBackup(pendingEncryptedJson, importPassphrase);
      if (!res.ok) {
        Alert.alert(t.settings.importBackup, res.error);
        return;
      }
      setHidePendingBackup(true);
      clearPendingBackup();
      setImportPassphrase('');
      confirmAndImport(res.payload);
    } catch {
      Alert.alert(fr ? 'Sauvegarde illisible.' : 'Backup could not be read.');
    } finally {
      setBackupBusy(false);
    }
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
          <Text style={styles.mutedText}>
            {fr ? 'Votre registre reste sur cet appareil. La synchronisation cloud est désactivée.'
              : 'Your ledger stays on this device. Cloud sync is disabled.'}
          </Text>
          <View style={{ gap: spacing.sm }}>
            {settings.accessLevel === 'member' ? (
              <>
                {hasSuperPin || ownerEnrollmentAllowed ? (
                  <PrimaryButton
                    label={hasSuperPin ? t.bureau.unlockSuperAdmin : t.bureau.setSuperAdminPin}
                    icon="shield-outline"
                    onPress={() => openPin(hasSuperPin ? 'unlock_super' : 'set_super')}
                  />
                ) : (
                  <Text style={styles.mutedText}>
                    {fr ? 'Le code du responsable est indisponible. Demandez une restauration sécurisée.'
                      : 'The owner PIN is unavailable. Use the supported recovery process.'}
                  </Text>
                )}
                {hasPin ? (
                  <SecondaryButton label={t.bureau.unlockBureauAdmin}
                    icon="lock-open-outline" onPress={() => openPin('unlock_bureau')} />
                ) : null}
              </>
            ) : (
              <>
                <PrimaryButton label={fr ? 'Ouvrir le registre' : 'Open ledger'}
                  icon="book-outline" onPress={() => router.replace('/(tabs)')} />
                {settings.accessLevel === 'super_admin' ? (
                  <>
                    <SecondaryButton label={t.bureau.title} icon="people-outline"
                      onPress={() => router.push('/bureau')} />
                    <SecondaryButton label={t.bureau.changeSuperAdminPin} icon="key-outline"
                      onPress={() => openPin('set_super')} />
                    <SecondaryButton label={hasPin ? t.bureau.changeBureauPin : t.bureau.setBureauPin}
                      icon="keypad-outline" onPress={() => openPin('set_bureau')} />
                  </>
                ) : (
                  <SecondaryButton label={t.bureau.unlockSuperAdmin} icon="shield-outline"
                    onPress={() => openPin('unlock_super')} />
                )}
                <SecondaryButton label={t.settings.lockAdmin} icon="lock-closed-outline"
                  onPress={lockAdminMode} />
              </>
            )}
          </View>
        </Card>

        {/* Encrypted Backup & Sharing */}
        <SectionHeader title={t.settings.backupSection} />
        <Card>
          <Text style={[styles.mutedText, { marginBottom: spacing.md }]}>
            {fr ? 'Les sauvegardes sont chiffrées et réservées au responsable du registre. Conservez la phrase secrète séparément.' : 'Backups are encrypted and reserved for the ledger owner. Store the passphrase separately.'}
          </Text>
          {permissions.isSuperAdmin ? (
            <InputField
              label={fr ? 'Phrase secrète (14 à 256 caractères)' : 'Passphrase (14 to 256 characters)'}
              value={exportPassphrase}
              onChangeText={setExportPassphrase}
              placeholder={fr ? 'Phrase secrète obligatoire' : 'Passphrase required'}
              secureTextEntry
            />
          ) : null}
          <View style={{ gap: spacing.sm }}>
            {permissions.isSuperAdmin ? (
              <PrimaryButton
                label={t.settings.exportBackup}
                icon="cloud-upload-outline"
                onPress={handleExport}
                disabled={backupBusy}
              />
            ) : null}
            {permissions.isSuperAdmin ? (
              <SecondaryButton label={t.settings.importBackup} icon="download-outline"
                onPress={handleImport} />
            ) : null}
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
        onRequestClose={closePin}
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
                onPress={closePin}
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
                label={fr ? 'Code (8 à 12 chiffres)' : 'PIN (8–12 digits)'}
                value={pinInput}
                onChangeText={setPinInput}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={12}
              />
              {pinModalMode === 'set_super' || pinModalMode === 'set_bureau' ? (
                <InputField
                  label={fr ? 'Confirmer le code' : 'Confirm PIN'}
                  value={confirmPin}
                  onChangeText={setConfirmPin}
                  keyboardType="number-pad"
                  secureTextEntry
                  maxLength={12}
                />
              ) : null}
            </ScrollView>
            <View style={styles.modalActions}>
              <SecondaryButton
                label={t.common.cancel}
                onPress={closePin}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.confirm}
                onPress={handlePinSubmit}
                disabled={pinBusy}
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
        onRequestClose={() => cancelPendingBackup()}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: modalBottomPadding }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{t.settings.importBackup}</Text>
              <Pressable
                onPress={() => cancelPendingBackup()}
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
                onPress={() => cancelPendingBackup()}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label={t.common.confirm}
                onPress={handleDecryptAndImport}
                disabled={backupBusy}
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
