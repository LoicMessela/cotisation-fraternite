import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

import { generateInviteCode, normalizeInviteCode } from '../src/services/cloudSync';
import { isCloudConfigured } from '../src/services/supabase';

describe('cloudSync utilities', () => {
  const origUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const origKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  afterEach(() => {
    if (origUrl === undefined) {
      delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    } else {
      process.env.EXPO_PUBLIC_SUPABASE_URL = origUrl;
    }
    if (origKey === undefined) {
      delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    } else {
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('generates valid FRAT-XXXX invite codes with unambiguous alphanumeric characters', () => {
    for (let i = 0; i < 20; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(/^FRAT-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
      expect(code).not.toMatch(/[01OIL]/);
    }
  });

  it('normalizes user-typed invite codes cleanly', () => {
    expect(normalizeInviteCode('  frat-7k4m  ')).toBe('FRAT-7K4M');
    expect(normalizeInviteCode('frat - 9a 2b!')).toBe('FRAT-9A2B');
    expect(normalizeInviteCode('   ')).toBe('');
  });

  it('detects whether Supabase cloud env vars are configured', () => {
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    expect(isCloudConfigured()).toBe(false);

    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    expect(isCloudConfigured()).toBe(false);

    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-key-123';
    expect(isCloudConfigured()).toBe(true);
  });
});
