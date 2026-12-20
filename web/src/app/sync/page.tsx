'use client';

import { useSearchParams } from 'next/navigation';
import React, { Suspense, useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Info,
  KeyRound,
  LogIn,
  RefreshCw,
  Share2,
  Shield,
  Unlink,
} from 'lucide-react';
import {
  Card,
  InputField,
  PrimaryButton,
  SecondaryButton,
  SectionHeader,
  StatusPill,
} from '@/components/UI';
import { useBook } from '@/context/BookContext';
import { buildInviteLink, normalizeInviteCode } from '@/services/webCloudSync';
import { shareTextOrWhatsApp } from '@/services/webExport';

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

function CloudSyncInner() {
  const searchParams = useSearchParams();
  const {
    settings,
    t,
    permissions,
    cloudConfigured,
    syncStatus,
    createCloudSpace,
    joinCloudSpace,
    rotateCloudInviteCode,
    syncNow,
    disconnectCloudSpace,
  } = useBook();

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [linkDetected, setLinkDetected] = useState(false);
  const [superPinInput, setSuperPinInput] = useState('');
  const [bureauPinInput, setBureauPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const rawCode = searchParams.get('code');
    if (!rawCode) return;
    const normalized = normalizeInviteCode(rawCode);
    if (normalized.length >= 4) {
      setInviteCodeInput(normalized);
      setLinkDetected(true);
    }
  }, [searchParams]);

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
    const cleanSuper = superPinInput.trim();
    const cleanBureau = bureauPinInput.trim();
    if (!/^\d{4,12}$/.test(cleanSuper)) {
      setStatusMessage({ tone: 'error', text: t.settings.pinTooShort });
      return;
    }
    if (cleanBureau && !/^\d{4,12}$/.test(cleanBureau)) {
      setStatusMessage({ tone: 'error', text: t.settings.pinTooShort });
      return;
    }

    setBusy(true);
    setStatusMessage(null);
    try {
      const code = await createCloudSpace({
        superPin: cleanSuper,
        bureauPin: cleanBureau || undefined,
      });
      setSuperPinInput('');
      setBureauPinInput('');
      setStatusMessage({
        tone: 'success',
        text: `${t.sync.groupCreated}: ${code}`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : t.sync.offlineSaved,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSpace = async () => {
    const normalized = normalizeInviteCode(inviteCodeInput);
    if (normalized.length < 4) {
      setStatusMessage({ tone: 'error', text: t.sync.invalidCode });
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      await joinCloudSpace(normalized);
      setInviteCodeInput('');
      setLinkDetected(false);
      setStatusMessage({ tone: 'success', text: t.sync.groupJoined });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : t.sync.invalidCode,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      await syncNow();
      setStatusMessage({ tone: 'success', text: t.sync.synced });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : t.sync.offlineSaved,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleShareInvite = async () => {
    if (busy || !settings.cloudInviteCode) return;
    const link = buildInviteLink(settings.cloudInviteCode);
    await shareTextOrWhatsApp(
      `${settings.groupName}\n${link}\n${t.sync.inviteCode}: ${settings.cloudInviteCode}`
    );
  };

  const handleCopyInviteLink = async () => {
    if (busy || !settings.cloudInviteCode) return;
    const link = buildInviteLink(settings.cloudInviteCode);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        setStatusMessage({ tone: 'success', text: t.sync.inviteLinkCopied });
        return;
      }
    } catch {
      // Fall back to share helper
    }
    await shareTextOrWhatsApp(link);
  };

  const handleRotateCode = async () => {
    if (busy || !permissions.isSuperAdmin) return;
    if (!window.confirm(t.sync.rotateCodeConfirm)) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      const nextCode = await rotateCloudInviteCode();
      setStatusMessage({
        tone: 'success',
        text: `${t.sync.codeRotated}: ${nextCode}`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : t.sync.offlineSaved,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    if (!window.confirm(t.sync.disconnectConfirm)) return;
    setBusy(true);
    setStatusMessage(null);
    try {
      await disconnectCloudSpace();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Status Summary Card */}
      <Card>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isConnected ? (
              <Cloud className="h-[18px] w-[18px] text-[#14532D]" />
            ) : (
              <CloudOff className="h-[18px] w-[18px] text-[#57534E]" />
            )}
            <h1 className="text-[16px] leading-[22px] font-semibold text-[#1A1916]">
              {t.sync.title}
            </h1>
          </div>
          <StatusPill label={statusPill.label} tone={statusPill.tone} />
        </div>
        <p className="mt-1.5 text-[13px] leading-[18px] text-[#57534E]">
          {t.sync.subtitle}
        </p>
      </Card>

      {statusMessage ? (
        <div
          className={`rounded-[12px] border px-3.5 py-2.5 text-[13px] leading-[18px] font-medium ${
            statusMessage.tone === 'success'
              ? 'border-[#D5E8DC] bg-[#EDF5F0] text-[#166534]'
              : 'border-[#F5C2C2] bg-[#FDF2F2] text-[#991B1B]'
          }`}
        >
          {statusMessage.text}
        </div>
      ) : null}

      {!cloudConfigured ? (
        <div>
          <SectionHeader title={t.sync.notConfigured} />
          <Card>
            <div className="flex items-start gap-2.5 text-[13px] leading-[19px] text-[#57534E]">
              <Info className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#9A5B13]" />
              <p>
                Configure NEXT_PUBLIC_SUPABASE_URL and
                NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment variables,
                then run web/supabase/sync-schema.sql in your Supabase SQL
                Editor.
              </p>
            </div>
          </Card>
        </div>
      ) : isConnected ? (
        <div>
          <SectionHeader title={t.sync.connected} />
          <Card>
            <p className="mb-1.5 text-[13px] leading-[18px] font-medium text-[#57534E]">
              {t.sync.inviteCode}
            </p>
            <div className="rounded-[12px] border border-[#D5E8DC] bg-[#EDF5F0] px-4 py-3 text-center">
              <p className="select-all text-[22px] leading-[28px] font-semibold tracking-[0.06em] text-[#14532D] tabular-nums break-all">
                {settings.cloudInviteCode}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[rgba(26,25,22,0.09)] pt-3 text-[13px] leading-[18px]">
              <span className="text-[#857F76]">{t.sync.lastSynced}</span>
              <span className="font-medium text-[#1A1916] tabular-nums">
                {formatSyncTimestamp(settings.lastSyncedAt, settings.language)}
              </span>
            </div>

            <div className="mt-4 space-y-2">
              <PrimaryButton
                label={t.sync.syncNow}
                icon={<RefreshCw className="h-[18px] w-[18px]" />}
                onClick={handleSyncNow}
                disabled={busy || syncStatus === 'syncing'}
                className="w-full"
              />
              <SecondaryButton
                label={t.sync.shareInviteLink}
                icon={<Share2 className="h-[18px] w-[18px]" />}
                onClick={handleShareInvite}
                disabled={busy}
                className="w-full"
              />
              <SecondaryButton
                label={t.sync.copyInviteLink}
                icon={<Copy className="h-[18px] w-[18px]" />}
                onClick={handleCopyInviteLink}
                disabled={busy}
                className="w-full"
              />
              {permissions.isSuperAdmin ? (
                <SecondaryButton
                  label={t.sync.rotateCode}
                  icon={<KeyRound className="h-[18px] w-[18px]" />}
                  onClick={handleRotateCode}
                  disabled={busy}
                  className="w-full"
                />
              ) : null}
              <SecondaryButton
                label={t.sync.disconnect}
                icon={<Unlink className="h-[18px] w-[18px]" />}
                danger
                onClick={handleDisconnect}
                disabled={busy}
                className="w-full"
              />
            </div>
          </Card>
        </div>
      ) : (
        <>
          {/* Join Existing Group Card (1-tap friendly for new members) */}
          <div>
            <SectionHeader title={t.sync.joinPromptTitle} />
            <Card>
              {linkDetected ? (
                <div className="mb-3 rounded-[10px] border border-[#D5E8DC] bg-[#EDF5F0] px-3 py-2 text-[13px] leading-[18px] font-medium text-[#166534]">
                  {t.sync.inviteLinkDetected}
                </div>
              ) : null}
              <p className="mb-3 text-[13px] leading-[18px] text-[#857F76]">
                {t.sync.joinPromptHint}
              </p>
              <div className="space-y-3">
                <InputField
                  label={t.sync.inviteCode}
                  value={inviteCodeInput}
                  onValueChange={(val) => {
                    setInviteCodeInput(val);
                    if (linkDetected) setLinkDetected(false);
                  }}
                  placeholder={t.sync.inviteCodePlaceholder}
                />
                <PrimaryButton
                  label={t.sync.joinGroup}
                  icon={<LogIn className="h-[18px] w-[18px]" />}
                  onClick={handleJoinSpace}
                  disabled={busy}
                  className="w-full"
                />
              </div>
            </Card>
          </div>

          {/* Create Group Space Card (Requires Super Admin Authentication) */}
          <div>
            <SectionHeader title={t.sync.createGroup} />
            <Card>
              {permissions.isSuperAdmin ? (
                <div className="space-y-3">
                  <p className="text-[13px] leading-[18px] text-[#857F76]">
                    {t.sync.confirmSuperPinHint}
                  </p>
                  <InputField
                    label={`${t.sync.confirmSuperPinLabel} (${t.web.pinLengthHint})`}
                    value={superPinInput}
                    onValueChange={setSuperPinInput}
                    placeholder={t.settings.newPinPlaceholder}
                    type="password"
                    inputMode="numeric"
                  />
                  <InputField
                    label={`${t.sync.optionalBureauPinLabel} (${t.web.pinLengthHint})`}
                    value={bureauPinInput}
                    onValueChange={setBureauPinInput}
                    placeholder={t.settings.newPinPlaceholder}
                    type="password"
                    inputMode="numeric"
                  />
                  <PrimaryButton
                    label={t.sync.createGroup}
                    icon={<CloudUpload className="h-[18px] w-[18px]" />}
                    onClick={handleCreateSpace}
                    disabled={busy}
                    className="w-full"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-[13px] leading-[18px] text-[#857F76]">
                    {t.sync.superAdminRequiredToCreate}
                  </p>
                  <SecondaryButton
                    label={t.sync.signInSuperAdmin}
                    icon={<Shield className="h-[18px] w-[18px]" />}
                    href="/settings"
                    className="w-full"
                  />
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

export default function CloudSyncPage() {
  return (
    <Suspense fallback={null}>
      <CloudSyncInner />
    </Suspense>
  );
}
