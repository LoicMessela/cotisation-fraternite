import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AccessLevel, BackupPayload } from '../domain/types';

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O, 1/I/L)
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DEFAULT_APP_ORIGIN = 'https://cotisation-fraternite.vercel.app';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export type AccessLevelSyncReason =
  | 'invalid_pin'
  | 'locked'
  | 'not_eligible'
  | 'pin_not_configured'
  | 'offline';

export interface AccessLevelSyncResult {
  ok: boolean;
  reason?: AccessLevelSyncReason;
  lockedUntil?: string | null;
  attemptsRemaining?: number | null;
}

export interface CloudGroupSnapshot {
  id: string;
  inviteCode: string;
  groupName: string;
  revision: number;
  payload: BackupPayload;
  hasSuperPin: boolean;
  hasBureauPin: boolean;
  updatedByLabel: string;
  updatedAt: string;
  accessLevel: AccessLevel;
}

let client: SupabaseClient | null = null;

export function validateSupabaseConfig(
  rawUrl: string,
  rawAnonKey: string
): { valid: boolean; url: string; anonKey: string } {
  const url = rawUrl.trim().replace(/^["']|["']$/g, '');
  const anonKey = rawAnonKey.trim().replace(/^["']|["']$/g, '');
  if (!url || !anonKey) return { valid: false, url: '', anonKey: '' };
  if (anonKey.startsWith('sb_secret_')) {
    return { valid: false, url: '', anonKey: '' };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, url: '', anonKey: '' };
    }
    return { valid: true, url: parsed.origin, anonKey };
  } catch {
    return { valid: false, url: '', anonKey: '' };
  }
}

function getSupabaseEnv(): { valid: boolean; url: string; anonKey: string } {
  return validateSupabaseConfig(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
  );
}

export function isCloudConfigured(): boolean {
  return getSupabaseEnv().valid;
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseEnv();
  if (!cfg.valid) return null;
  if (!client) {
    client = createClient(cfg.url, cfg.anonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

export async function ensureAnonymousSession(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  if (sessionData.session?.user?.id) {
    return sessionData.session.user.id;
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user?.id) {
    throw new Error(error?.message || 'Unable to sign in anonymously');
  }
  return data.user.id;
}

function randomAlphabetChars(count: number): string {
  const bytes = new Uint8Array(count);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < count; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < count; i += 1) {
    out += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return out;
}

export function generateInviteCode(prefix = 'FRAT'): string {
  const part1 = randomAlphabetChars(4);
  const part2 = randomAlphabetChars(4);
  return `${prefix.toUpperCase()}-${part1}-${part2}`;
}

export function normalizeInviteCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '');
}

export function buildInviteLink(inviteCode: string, origin?: string): string {
  const base =
    origin ??
    (typeof window !== 'undefined' ? window.location.origin : DEFAULT_APP_ORIGIN);
  const code = normalizeInviteCode(inviteCode);
  return `${base.replace(/\/$/, '')}/sync?code=${encodeURIComponent(code)}`;
}

function parseSnapshot(raw: Record<string, unknown>): CloudGroupSnapshot {
  const accessRaw = raw.access_level;
  const accessLevel: AccessLevel =
    accessRaw === 'super_admin' || accessRaw === 'bureau_admin'
      ? accessRaw
      : 'member';

  return {
    id: String(raw.id ?? ''),
    inviteCode: String(raw.invite_code ?? ''),
    groupName: String(raw.group_name ?? 'Cotisation Fraternité'),
    revision:
      typeof raw.revision === 'number' ? raw.revision : Number(raw.revision ?? 1),
    payload: raw.payload as BackupPayload,
    hasSuperPin: Boolean(raw.has_super_pin),
    hasBureauPin: Boolean(raw.has_bureau_pin),
    updatedByLabel:
      typeof raw.updated_by_label === 'string' ? raw.updated_by_label : '',
    updatedAt:
      typeof raw.updated_at === 'string'
        ? raw.updated_at
        : new Date().toISOString(),
    accessLevel,
  };
}

export async function createCloudGroup(input: {
  groupName: string;
  payload: BackupPayload;
  superPin: string;
  bureauPin?: string | null;
  updatedByLabel?: string;
  inviteCode?: string;
}): Promise<CloudGroupSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  await ensureAnonymousSession();

  const code = normalizeInviteCode(input.inviteCode ?? generateInviteCode());
  const { data, error } = await supabase.rpc('create_group', {
    p_invite_code: code,
    p_group_name: input.groupName,
    p_payload: input.payload,
    p_super_pin: input.superPin.trim(),
    p_bureau_pin: input.bureauPin?.trim() || null,
    p_updated_by: input.updatedByLabel ?? '',
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to create cloud group');
  }
  return parseSnapshot(data as Record<string, unknown>);
}

export async function joinCloudGroup(
  inviteCode: string
): Promise<CloudGroupSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  const normalized = normalizeInviteCode(inviteCode);
  if (!normalized) throw new Error('Invalid invite code');

  await ensureAnonymousSession();

  const { data, error } = await supabase.rpc('join_group_by_code', {
    p_invite_code: normalized,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Group not found for invite code');
  }
  return parseSnapshot(data as Record<string, unknown>);
}

export async function pullCloudGroup(
  groupId: string
): Promise<CloudGroupSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  await ensureAnonymousSession();

  const { data, error } = await supabase.rpc('pull_group_latest', {
    p_group_id: groupId,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to pull latest cloud group data');
  }
  return parseSnapshot(data as Record<string, unknown>);
}

export async function pushCloudGroup(input: {
  groupId: string;
  payload: BackupPayload;
  updatedByLabel?: string;
  newSuperPin?: string | null;
  newBureauPin?: string | null;
}): Promise<{
  id: string;
  revision: number;
  updatedAt: string;
  hasSuperPin: boolean;
  hasBureauPin: boolean;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  await ensureAnonymousSession();

  const { data, error } = await supabase.rpc('push_group_payload', {
    p_group_id: input.groupId,
    p_payload: input.payload,
    p_updated_by: input.updatedByLabel ?? '',
    p_new_super_pin: input.newSuperPin?.trim() || null,
    p_new_bureau_pin: input.newBureauPin?.trim() || null,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to push cloud group update');
  }

  const raw = data as Record<string, unknown>;
  return {
    id: String(raw.id ?? input.groupId),
    revision:
      typeof raw.revision === 'number' ? raw.revision : Number(raw.revision ?? 1),
    updatedAt:
      typeof raw.updated_at === 'string'
        ? raw.updated_at
        : new Date().toISOString(),
    hasSuperPin: Boolean(raw.has_super_pin),
    hasBureauPin: Boolean(raw.has_bureau_pin),
  };
}

export async function syncDeviceAccessLevel(input: {
  groupId: string;
  accessLevel: AccessLevel;
  memberId?: string | null;
  pin?: string | null;
}): Promise<AccessLevelSyncResult> {
  const supabase = getSupabaseClient();
  if (!supabase) return { ok: false, reason: 'offline' };

  await ensureAnonymousSession();

  const { data, error } = await supabase.rpc('set_device_access_level', {
    p_group_id: input.groupId,
    p_access_level: input.accessLevel,
    p_member_id: input.memberId ?? null,
    p_pin: input.pin?.trim() || null,
  });

  if (error) {
    throw new Error(error.message);
  }

  const raw = (data ?? {}) as Record<string, unknown>;
  if (raw.ok === true) {
    return { ok: true };
  }

  const rawReason = raw.reason;
  const reason: AccessLevelSyncReason =
    rawReason === 'locked' ||
    rawReason === 'not_eligible' ||
    rawReason === 'pin_not_configured' ||
    rawReason === 'invalid_pin'
      ? rawReason
      : 'invalid_pin';

  return {
    ok: false,
    reason,
    lockedUntil:
      typeof raw.locked_until === 'string' ? raw.locked_until : null,
    attemptsRemaining:
      typeof raw.attempts_remaining === 'number'
        ? raw.attempts_remaining
        : null,
  };
}

export async function rotateCloudInviteCode(
  groupId: string,
  newInviteCode?: string
): Promise<{
  id: string;
  inviteCode: string;
  revision: number;
  updatedAt: string;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  await ensureAnonymousSession();

  const code = normalizeInviteCode(newInviteCode ?? generateInviteCode());
  const { data, error } = await supabase.rpc('rotate_invite_code', {
    p_group_id: groupId,
    p_new_invite_code: code,
  });

  if (error || !data) {
    throw new Error(error?.message || 'Unable to rotate invite code');
  }

  const raw = data as Record<string, unknown>;
  return {
    id: String(raw.id ?? groupId),
    inviteCode: String(raw.invite_code ?? code),
    revision:
      typeof raw.revision === 'number' ? raw.revision : Number(raw.revision ?? 1),
    updatedAt:
      typeof raw.updated_at === 'string'
        ? raw.updated_at
        : new Date().toISOString(),
  };
}

export function subscribeToCloudGroup(
  groupId: string,
  onRemoteUpdate: (revision: number) => void
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`group-sync-${groupId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'groups',
        filter: `id=eq.${groupId}`,
      },
      (payload) => {
        const nextRev = Number(
          (payload.new as { revision?: number } | undefined)?.revision ?? 0
        );
        onRemoteUpdate(nextRev);
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
