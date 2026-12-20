import { afterEach, describe, expect, it } from 'vitest';
import { createEmptyLedger, verifySuperAdminPin } from '../src/data/webStorage';
import {
  buildInviteLink,
  generateInviteCode,
  isCloudConfigured,
  normalizeInviteCode,
  validateSupabaseConfig,
} from '../src/services/webCloudSync';

describe('webCloudSync utilities', () => {
  const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    if (origUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;

    if (origKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
  });

  it('generates valid FRAT-XXXX-XXXX invite codes with unambiguous alphanumeric characters', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(
        /^FRAT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/
      );
      expect(code).not.toMatch(/[01OIL]/);
    }
  });

  it('normalizes user-typed invite codes cleanly', () => {
    expect(normalizeInviteCode('  frat-7k4m-9p2q  ')).toBe('FRAT-7K4M-9P2Q');
    expect(normalizeInviteCode('frat - 9a 2b!')).toBe('FRAT-9A2B');
    expect(normalizeInviteCode('   ')).toBe('');
  });

  it('builds a normalized 1-tap invite link', () => {
    expect(
      buildInviteLink('frat-7k4m-9p2q', 'https://cotisation-fraternite.vercel.app/')
    ).toBe(
      'https://cotisation-fraternite.vercel.app/sync?code=FRAT-7K4M-9P2Q'
    );
  });

  it('starts fresh ledgers in member read-only mode and fails closed when no Super Admin PIN is set', async () => {
    const empty = createEmptyLedger();
    expect(empty.settings.accessLevel).toBe('member');
    expect(empty.settings.staffMode).toBe(false);
    expect(empty.settings.appLockEnabled).toBe(false);
    expect(await verifySuperAdminPin('1234')).toBe(false);
  });

  it('detects whether Supabase env vars are configured', () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect(isCloudConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(isCloudConfigured()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-123';
    expect(isCloudConfigured()).toBe(true);
  });

  it('rejects non-HTTP Supabase URLs and sb_secret_ keys', () => {
    expect(
      validateSupabaseConfig('sb_publishable_abc123', 'sb_secret_xyz').valid
    ).toBe(false);
    expect(
      validateSupabaseConfig('https://example.supabase.co', 'sb_secret_xyz').valid
    ).toBe(false);
    expect(
      validateSupabaseConfig(
        '"https://example.supabase.co/"',
        'sb_publishable_valid123'
      )
    ).toEqual({
      valid: true,
      url: 'https://example.supabase.co',
      anonKey: 'sb_publishable_valid123',
    });
  });
});
