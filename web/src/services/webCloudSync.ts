import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PinMaterial } from '../data/webStorage';
import type { AccessLevel, BackupPayload } from '../domain/types';

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O, 1/I/L)
const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudGroupSnapshot {
  id: string;
  inviteCode: string;
  groupName: string;
  revision: number;
  payload: BackupPayload;
  pinMaterial: PinMaterial;
  updatedByLabel: string;
  updatedAt: string;
  accessLevel: AccessLevel;
}

let client: SupabaseClient | null = null;

function getSupabaseEnv(): { url: string; anonKey: string } {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isCloudConfigured(): boolean {
  const { url, anonKey } = getSupabaseEnv();
  return Boolean(url && anonKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured()) return null;
  if (!client) {
    const { url, anonKey } = getSupabaseEnv();
    client = createClient(url, anonKey, {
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

export function generateInviteCode(prefix = 'FRAT'): string {
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
    suffix += INVITE_ALPHABET[idx];
  }
  return `${prefix.toUpperCase()}-${suffix}`;
}

export function normalizeInviteCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '');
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
    pinMaterial: {
      superAdminPinSalt:
        typeof raw.super_admin_pin_salt === 'string'
          ? raw.super_admin_pin_salt
          : null,
      superAdminPinHash:
        typeof raw.super_admin_pin_hash === 'string'
          ? raw.super_admin_pin_hash
          : null,
      bureauAdminPinSalt:
        typeof raw.bureau_admin_pin_salt === 'string'
          ? raw.bureau_admin_pin_salt
          : null,
      bureauAdminPinHash:
        typeof raw.bureau_admin_pin_hash === 'string'
          ? raw.bureau_admin_pin_hash
          : null,
    },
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
  pinMaterial: PinMaterial;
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
    p_super_salt: input.pinMaterial.superAdminPinSalt,
    p_super_hash: input.pinMaterial.superAdminPinHash,
    p_bureau_salt: input.pinMaterial.bureauAdminPinSalt,
    p_bureau_hash: input.pinMaterial.bureauAdminPinHash,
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
  pinMaterial?: PinMaterial;
}): Promise<{ id: string; revision: number; updatedAt: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Cloud sync is not configured');

  await ensureAnonymousSession();

  const { data, error } = await supabase.rpc('push_group_payload', {
    p_group_id: input.groupId,
    p_payload: input.payload,
    p_updated_by: input.updatedByLabel ?? '',
    p_super_salt: input.pinMaterial?.superAdminPinSalt ?? null,
    p_super_hash: input.pinMaterial?.superAdminPinHash ?? null,
    p_bureau_salt: input.pinMaterial?.bureauAdminPinSalt ?? null,
    p_bureau_hash: input.pinMaterial?.bureauAdminPinHash ?? null,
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
  };
}

export async function syncDeviceAccessLevel(input: {
  groupId: string;
  accessLevel: AccessLevel;
  memberId?: string | null;
  pinHash?: string | null;
}): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  await ensureAnonymousSession();

  const { error } = await supabase.rpc('set_device_access_level', {
    p_group_id: input.groupId,
    p_access_level: input.accessLevel,
    p_member_id: input.memberId ?? null,
    p_pin_hash: input.pinHash ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }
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
