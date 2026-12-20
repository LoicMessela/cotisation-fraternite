'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudUpload,
  Download,
  KeyRound,
  Lock,
  LockOpen,
  PlayCircle,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Card,
  InputField,
  ModalSheet,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { parseEurToCents } from '@/domain/money';
import {
  REPLAY_ONBOARDING_EVENT,
  resetOnboardingSeen,
} from '@/domain/onboardingSteps';
import { getEligibleBureauMembers } from '@/domain/permissions';
import {
  decryptAndValidateBackup,
  downloadEncryptedBackup,
  readBackupFile,
} from '@/services/webExport';

export default function SettingsPage() {
  const {
    settings,
    t,
    members,
    permissions,
    cloudConfigured,
    hasSuperPin,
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

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  // PIN modal
  const [pinModalMode, setPinModalMode] = useState<
    'set_super' | 'set_bureau' | 'unlock_super' | 'unlock_bureau' | null
  >(null);
  const [pinInput, setPinInput] = useState('');
  const [selectedBureauMemberId, setSelectedBureauMemberId] = useState<
    string | null
  >(null);
  const [pinError, setPinError] = useState<string | null>(null);

  // Encrypted backup export/import
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [pendingEncryptedJson, setPendingEncryptedJson] = useState<
    string | null
  >(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Inline feedback banner
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const showFeedback = (tone: 'success' | 'error', text: string) => {
    setFeedback({ tone, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const activeMembers = useMemo(
    () => members.filter((m) => m.isActive),
    [members]
  );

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

  const openUnlockBureauModal = () => {
    setSelectedBureauMemberId(eligibleBureauMembers[0]?.id ?? null);
    setPinInput('');
    setPinError(null);
    setPinModalMode('unlock_bureau');
  };

  const openUnlockSuperModal = () => {
    if (!hasSuperPin && !settings.cloudGroupId) {
      openSetPinModal('set_super');
      return;
    }
    setPinInput('');
    setPinError(null);
    setPinModalMode('unlock_super');
  };

  const openSetPinModal = (mode: 'set_super' | 'set_bureau') => {
    setPinInput('');
    setPinError(null);
    setPinModalMode(mode);
  };

  const mapUnlockError = (reason?: string): string => {
    switch (reason) {
      case 'locked':
        return t.settings.pinLockedOut;
      case 'not_eligible':
        return t.settings.memberNotEligible;
      case 'pin_not_configured':
        return t.settings.pinNotConfigured;
      case 'offline':
        return t.settings.cloudVerifyOffline;
      default:
        return t.settings.wrongPin;
    }
  };

  const handlePinSubmit = async () => {
    const cleaned = pinInput.trim();
    if (pinModalMode === 'set_super' || pinModalMode === 'set_bureau') {
      if (!/^\d{4,12}$/.test(cleaned)) {
        setPinError(t.web.pinLengthHint);
        return;
      }
      if (pinModalMode === 'set_super') {
        await setupSuperAdminPin(cleaned);
      } else {
        await setupBureauPin(cleaned);
      }
      setPinModalMode(null);
      setPinInput('');
      setPinError(null);
      showFeedback('success', t.settings.pinSaved);
      return;
    }

    if (pinModalMode === 'unlock_super') {
      if (!/^\d{4,12}$/.test(cleaned)) {
        setPinError(t.web.pinLengthHint);
        return;
      }
      const res = await unlockSuperAdminWithPin(cleaned);
      if (!res.ok) {
        setPinError(mapUnlockError(res.reason));
        return;
      }
      setPinModalMode(null);
      setPinInput('');
      setPinError(null);
      return;
    }

    if (pinModalMode === 'unlock_bureau') {
      if (!selectedBureauMemberId) {
        setPinError(t.common.selectMember);
        return;
      }
      if (!/^\d{4,12}$/.test(cleaned)) {
        setPinError(t.web.pinLengthHint);
        return;
      }
      const res = await unlockBureauAdminWithPin(
        selectedBureauMemberId,
        cleaned
      );
      if (!res.ok) {
        setPinError(mapUnlockError(res.reason));
        return;
      }
      setPinModalMode(null);
      setPinInput('');
      setPinError(null);
    }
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
      showFeedback('error', t.common.invalidAmount);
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
    showFeedback('success', t.settings.rulesSaved);
  };

  const handleExport = async () => {
    try {
      const payload = await exportBackup();
      await downloadEncryptedBackup(payload, exportPassphrase);
      setExportPassphrase('');
      showFeedback('success', t.settings.exportBackup);
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'Export failed'
      );
    }
  };

  const confirmAndImport = async (
    payload: Parameters<typeof importBackup>[0]
  ) => {
    if (!window.confirm(t.settings.importConfirmBody)) return;
    await importBackup(payload);
    showFeedback('success', t.settings.importSuccess);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await readBackupFile(file);
    if (res.status === 'error') {
      showFeedback('error', res.message);
      return;
    }
    if (res.status === 'encrypted') {
      setImportPassphrase('');
      setImportError(null);
      setPendingEncryptedJson(res.rawJson);
      return;
    }
    await confirmAndImport(res.payload);
  };

  const handleDecryptAndImport = async () => {
    if (!pendingEncryptedJson) return;
    const res = await decryptAndValidateBackup(
      pendingEncryptedJson,
      importPassphrase
    );
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    setPendingEncryptedJson(null);
    setImportPassphrase('');
    setImportError(null);
    await confirmAndImport(res.payload);
  };

  const handleLoadSample = async () => {
    if (!window.confirm(t.settings.loadSampleConfirm)) return;
    await loadSampleData();
    showFeedback('success', t.settings.sampleLoaded);
  };

  const handleReset = async () => {
    if (!window.confirm(t.settings.resetConfirm)) return;
    await resetAllData();
    showFeedback('success', t.settings.resetDone);
  };

  return (
    <div className="space-y-4 pb-8">
      {feedback ? (
        <div
          className={`rounded-[12px] border px-3.5 py-2.5 text-[13px] leading-[18px] font-medium ${
            feedback.tone === 'success'
              ? 'border-[#D5E8DC] bg-[#EDF5F0] text-[#166534]'
              : 'border-[#F5C2C2] bg-[#FDF2F2] text-[#991B1B]'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Language */}
      <div>
        <SectionHeader title={t.settings.language} />
        <Card>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ language: 'en' })}
              className={`min-h-[44px] rounded-[10px] border text-[14px] leading-[20px] transition ${
                settings.language === 'en'
                  ? 'border-[#14532D] bg-[#14532D] font-semibold text-white'
                  : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] font-medium text-[#57534E]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => updateSettings({ language: 'fr' })}
              className={`min-h-[44px] rounded-[10px] border text-[14px] leading-[20px] transition ${
                settings.language === 'fr'
                  ? 'border-[#14532D] bg-[#14532D] font-semibold text-white'
                  : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] font-medium text-[#57534E]'
              }`}
            >
              Français
            </button>
          </div>
          <SecondaryButton
            label={t.web.replayOnboarding}
            icon={<PlayCircle className="h-[18px] w-[18px]" />}
            onClick={() => {
              resetOnboardingSeen();
              window.dispatchEvent(new Event(REPLAY_ONBOARDING_EVENT));
            }}
            className="mt-3 w-full"
          />
        </Card>
      </div>

      {/* Access Mode & Security (3-Tier Governance, Zero Biometrics) */}
      <div>
        <SectionHeader title={t.settings.modeSection} />
        <Card>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916]">
                {t.bureau.accessLevelLabel}
              </p>
              {settings.accessLevel === 'bureau_admin' && activeBureauMember ? (
                <p className="mt-0.5 text-[13px] leading-[18px] font-medium text-[#14532D]">
                  {activeBureauMember.fullName} ·{' '}
                  {t.roles[activeBureauMember.role]}
                </p>
              ) : null}
            </div>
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
          </div>
          <p className="mt-1 mb-4 text-[13px] leading-[18px] text-[#857F76]">
            {t.settings.staffModeHint}
          </p>

          <div className="space-y-2">
            {settings.accessLevel === 'super_admin' ? (
              <>
                <PrimaryButton
                  label={t.bureau.title}
                  icon={<ShieldCheck className="h-[18px] w-[18px]" />}
                  href="/bureau"
                  className="w-full"
                />
                <SecondaryButton
                  label={
                    hasSuperPin
                      ? t.bureau.changeSuperAdminPin
                      : t.bureau.setSuperAdminPin
                  }
                  icon={<KeyRound className="h-[18px] w-[18px]" />}
                  onClick={() => openSetPinModal('set_super')}
                  className="w-full"
                />
                <SecondaryButton
                  label={
                    hasPin ? t.bureau.changeBureauPin : t.bureau.setBureauPin
                  }
                  icon={<KeyRound className="h-[18px] w-[18px]" />}
                  onClick={() => openSetPinModal('set_bureau')}
                  className="w-full"
                />
                <SecondaryButton
                  label={t.settings.lockAdmin}
                  icon={<Lock className="h-[18px] w-[18px]" />}
                  onClick={lockAdminMode}
                  className="w-full"
                />
              </>
            ) : settings.accessLevel === 'bureau_admin' ? (
              <>
                <PrimaryButton
                  label={t.bureau.unlockSuperAdmin}
                  icon={<Shield className="h-[18px] w-[18px]" />}
                  onClick={openUnlockSuperModal}
                  className="w-full"
                />
                <SecondaryButton
                  label={t.bureau.title}
                  icon={<Users className="h-[18px] w-[18px]" />}
                  href="/bureau"
                  className="w-full"
                />
                <SecondaryButton
                  label={t.settings.lockAdmin}
                  icon={<Lock className="h-[18px] w-[18px]" />}
                  onClick={lockAdminMode}
                  className="w-full"
                />
              </>
            ) : !hasSuperPin && !settings.cloudGroupId ? (
              <>
                <PrimaryButton
                  label={t.bureau.setSuperAdminPin}
                  icon={<Shield className="h-[18px] w-[18px]" />}
                  onClick={() => openSetPinModal('set_super')}
                  className="w-full"
                />
                <SecondaryButton
                  label={t.bureau.title}
                  icon={<Users className="h-[18px] w-[18px]" />}
                  href="/bureau"
                  className="w-full"
                />
              </>
            ) : (
              <>
                <PrimaryButton
                  label={t.bureau.unlockBureauAdmin}
                  icon={<LockOpen className="h-[18px] w-[18px]" />}
                  onClick={openUnlockBureauModal}
                  className="w-full"
                />
                <SecondaryButton
                  label={t.bureau.unlockSuperAdmin}
                  icon={<Shield className="h-[18px] w-[18px]" />}
                  onClick={openUnlockSuperModal}
                  className="w-full"
                />
                <SecondaryButton
                  label={t.bureau.title}
                  icon={<Users className="h-[18px] w-[18px]" />}
                  href="/bureau"
                  className="w-full"
                />
              </>
            )}
          </div>
        </Card>
      </div>

      {/* My Profile on This Phone */}
      <div>
        <SectionHeader title={t.settings.myProfileSection} />
        <Card>
          <p className="mb-3 text-[13px] leading-[18px] text-[#857F76]">
            {t.settings.myProfileHint}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ currentMemberId: null })}
              className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium transition ${
                !settings.currentMemberId
                  ? 'border-[#14532D] bg-[#14532D] text-white'
                  : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
              }`}
            >
              {t.settings.myProfileNone}
            </button>
            {activeMembers.map((m) => {
              const selected = settings.currentMemberId === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateSettings({ currentMemberId: m.id })}
                  className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium transition ${
                    selected
                      ? 'border-[#14532D] bg-[#14532D] text-white'
                      : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                  }`}
                >
                  {m.fullName}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Cloud Sync Summary */}
      <div>
        <SectionHeader title={t.sync.title} />
        <Card>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-[20px] font-semibold text-[#1A1916] tabular-nums">
                {settings.cloudGroupId && settings.cloudInviteCode
                  ? `${t.sync.connected} · ${settings.cloudInviteCode}`
                  : !cloudConfigured
                  ? t.sync.notConfigured
                  : t.sync.notConnected}
              </p>
              <p className="mt-0.5 text-[13px] leading-[18px] text-[#857F76]">
                {t.sync.subtitle}
              </p>
            </div>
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
          </div>
          <SecondaryButton
            label={t.sync.title}
            icon={<Cloud className="h-[18px] w-[18px]" />}
            href="/sync"
            className="mt-3 w-full"
          />
        </Card>
      </div>

      {/* Encrypted Backup & Sharing */}
      <div>
        <SectionHeader title={t.settings.backupSection} />
        <Card>
          <p className="mb-3 text-[13px] leading-[18px] text-[#857F76]">
            {t.settings.backupHint}
          </p>
          <div className="space-y-3">
            {permissions.canExportBackup ? (
              <>
                <InputField
                  label={t.settings.passphraseLabel}
                  value={exportPassphrase}
                  onValueChange={setExportPassphrase}
                  placeholder={t.settings.passphrasePlaceholder}
                  type="password"
                />
                <PrimaryButton
                  label={t.settings.exportBackup}
                  icon={<CloudUpload className="h-[18px] w-[18px]" />}
                  onClick={handleExport}
                  className="w-full"
                />
              </>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <SecondaryButton
              label={t.web.importBackupFile}
              icon={<Download className="h-[18px] w-[18px]" />}
              onClick={() => fileInputRef.current?.click()}
              className="w-full"
            />
          </div>
        </Card>
      </div>

      {/* Group Rules (Super Admin only) */}
      {permissions.canManageSeasonRules ? (
        <div>
          <SectionHeader title={t.settings.rulesSection} />
          <Card>
            {settings.seasonLaunched ? (
              <div className="mb-3 flex items-center gap-2 text-[13px] leading-[18px] font-medium text-[#9A5B13]">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{t.meetings.seasonLaunchedBanner}</span>
              </div>
            ) : null}
            <div className="space-y-3">
              <InputField
                label={t.settings.groupName}
                value={groupName}
                onValueChange={setGroupName}
              />
              <InputField
                label={t.settings.targetMemberCount}
                value={targetMemberCount}
                onValueChange={setTargetMemberCount}
                inputMode="numeric"
              />
              <InputField
                label={t.settings.monthlySavings}
                value={monthlySavings}
                onValueChange={setMonthlySavings}
                inputMode="decimal"
                disabled={settings.seasonLaunched}
              />
              <InputField
                label={t.settings.foodFee}
                value={foodFee}
                onValueChange={setFoodFee}
                inputMode="decimal"
                disabled={settings.seasonLaunched}
              />
              <InputField
                label={t.settings.annualSolidarity}
                value={annualSolidarity}
                onValueChange={setAnnualSolidarity}
                inputMode="decimal"
                disabled={settings.seasonLaunched}
              />
              <InputField
                label={t.settings.loanRate}
                value={loanRatePct}
                onValueChange={setLoanRatePct}
                inputMode="decimal"
              />
              <InputField
                label={t.settings.alertDays}
                value={alertDays}
                onValueChange={setAlertDays}
                inputMode="numeric"
              />

              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
                <span className="text-[13px] leading-[18px] font-medium text-[#57534E]">
                  {t.settings.recipientPaysSavings}
                </span>
                <input
                  type="checkbox"
                  checked={recipientPaysSavings}
                  onChange={(e) => setRecipientPaysSavings(e.target.checked)}
                  className="h-5 w-5 accent-[#14532D]"
                />
              </label>

              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-1">
                <span className="text-[13px] leading-[18px] font-medium text-[#57534E]">
                  {t.settings.recipientPaysFood}
                </span>
                <input
                  type="checkbox"
                  checked={recipientPaysFood}
                  onChange={(e) => setRecipientPaysFood(e.target.checked)}
                  className="h-5 w-5 accent-[#14532D]"
                />
              </label>

              <PrimaryButton
                label={t.settings.saveRules}
                icon={<Check className="h-[18px] w-[18px]" />}
                onClick={handleSaveRules}
                className="w-full"
              />
            </div>
          </Card>
        </div>
      ) : null}

      {/* Demo & Reset (Super Admin only) */}
      {permissions.canResetData ? (
        <div>
          <SectionHeader title={t.settings.demoSection} />
          <Card>
            <div className="space-y-2">
              <SecondaryButton
                label={t.settings.loadSample}
                icon={<Sparkles className="h-[18px] w-[18px]" />}
                onClick={handleLoadSample}
                className="w-full"
              />
              <SecondaryButton
                label={t.settings.resetAll}
                icon={<Trash2 className="h-[18px] w-[18px]" />}
                danger
                onClick={handleReset}
                className="w-full"
              />
            </div>
          </Card>
        </div>
      ) : null}

      {/* Admin / Bureau PIN Modal */}
      <ModalSheet
        open={pinModalMode !== null}
        onClose={() => setPinModalMode(null)}
        title={
          pinModalMode === 'set_super'
            ? hasSuperPin
              ? t.bureau.changeSuperAdminPin
              : t.bureau.setSuperAdminPin
            : pinModalMode === 'set_bureau'
            ? hasPin
              ? t.bureau.changeBureauPin
              : t.bureau.setBureauPin
            : pinModalMode === 'unlock_super'
            ? t.bureau.unlockSuperAdmin
            : t.bureau.unlockBureauAdmin
        }
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => setPinModalMode(null)}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.confirm}
              onClick={handlePinSubmit}
              disabled={
                pinModalMode === 'unlock_bureau' &&
                eligibleBureauMembers.length === 0
              }
              className="flex-1"
            />
          </div>
        }
      >
        <div className="space-y-3">
          {pinModalMode === 'unlock_bureau' ? (
            <div>
              <p className="mb-2 text-[13px] leading-[18px] font-medium text-[#57534E]">
                {t.bureau.selectBureauMember}
              </p>
              {eligibleBureauMembers.length === 0 ? (
                <p className="text-[13px] leading-[18px] text-[#857F76]">
                  {t.bureau.noEligibleMembers}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {eligibleBureauMembers.map((m) => {
                    const selected = selectedBureauMemberId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedBureauMemberId(m.id)}
                        className={`min-h-[44px] rounded-[10px] border px-3 py-2 text-[13px] leading-[18px] font-medium transition ${
                          selected
                            ? 'border-[#14532D] bg-[#14532D] text-white'
                            : 'border-[rgba(26,25,22,0.09)] bg-[#EFECE5] text-[#1A1916]'
                        }`}
                      >
                        {m.fullName} ({t.roles[m.role]})
                      </button>
                    );
                  })}
                </div>
              )}
              {!hasPin ? (
                <p className="mt-2 text-[13px] leading-[18px] text-[#857F76]">
                  {t.bureau.noBureauPinHint}
                </p>
              ) : null}
            </div>
          ) : null}

          {pinModalMode !== 'unlock_bureau' ||
          (eligibleBureauMembers.length > 0 && hasPin) ? (
            <InputField
              label={`${t.settings.enterPin} (${t.web.pinLengthHint})`}
              value={pinInput}
              onValueChange={setPinInput}
              type="password"
              inputMode="numeric"
              placeholder={t.settings.newPinPlaceholder}
            />
          ) : null}

          {pinError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {pinError}
            </p>
          ) : null}
        </div>
      </ModalSheet>

      {/* Encrypted Backup Passphrase Modal */}
      <ModalSheet
        open={pendingEncryptedJson !== null}
        onClose={() => {
          setPendingEncryptedJson(null);
          setImportPassphrase('');
          setImportError(null);
        }}
        title={t.settings.importBackup}
        footer={
          <div className="flex gap-2">
            <SecondaryButton
              label={t.common.cancel}
              onClick={() => {
                setPendingEncryptedJson(null);
                setImportPassphrase('');
                setImportError(null);
              }}
              className="flex-1"
            />
            <PrimaryButton
              label={t.common.confirm}
              onClick={handleDecryptAndImport}
              className="flex-1"
            />
          </div>
        }
      >
        <div className="space-y-3">
          <InputField
            label={t.settings.passphraseImportLabel}
            value={importPassphrase}
            onValueChange={setImportPassphrase}
            type="password"
          />
          {importError ? (
            <p className="text-[13px] leading-[18px] text-[#991B1B]">
              {importError}
            </p>
          ) : null}
        </div>
      </ModalSheet>
    </div>
  );
}
