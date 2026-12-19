'use client';

import React, { useState } from 'react';
import {
  Cloud,
  CloudOff,
  CloudUpload,
  Info,
  LogIn,
  RefreshCw,
  Share2,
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
import { normalizeInviteCode } from '@/services/webCloudSync';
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

export default function CloudSyncPage() {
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

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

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
    setStatusMessage(null);
    try {
      const code = await createCloudSpace();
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
    await shareTextOrWhatsApp(
      `${settings.groupName}\n${t.sync.inviteCode}: ${settings.cloudInviteCode}`
    );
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
              <p className="select-all text-[24px] leading-[30px] font-semibold tracking-[0.08em] text-[#14532D] tabular-nums">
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
                label={t.sync.shareInvite}
                icon={<Share2 className="h-[18px] w-[18px]" />}
                onClick={handleShareInvite}
                disabled={busy}
                className="w-full"
              />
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
          {/* Join Existing Group Card (Open to Everyone) */}
          <div>
            <SectionHeader title={t.sync.joinPromptTitle} />
            <Card>
              <p className="mb-3 text-[13px] leading-[18px] text-[#857F76]">
                {t.sync.joinPromptHint}
              </p>
              <div className="space-y-3">
                <InputField
                  label={t.sync.inviteCode}
                  value={inviteCodeInput}
                  onValueChange={setInviteCodeInput}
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

          {/* Create Group Space Card (Super Admin Only) */}
          {permissions.isSuperAdmin ? (
            <div>
              <SectionHeader title={t.sync.createGroup} />
              <Card>
                <p className="mb-3 text-[13px] leading-[18px] text-[#857F76]">
                  {t.sync.subtitle}
                </p>
                <PrimaryButton
                  label={t.sync.createGroup}
                  icon={<CloudUpload className="h-[18px] w-[18px]" />}
                  onClick={handleCreateSpace}
                  disabled={busy}
                  className="w-full"
                />
              </Card>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
