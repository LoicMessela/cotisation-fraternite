import { beforeEach, describe, expect, it, vi } from 'vitest';

const stubs = vi.hoisted(() => ({
  platform: { OS: 'android' },
  getItem: vi.fn(),
  setItem: vi.fn(),
  getDeviceLevel: vi.fn(),
  authenticate: vi.fn(),
  getKeys: vi.fn(),
  removeKeys: vi.fn(),
  deleteItem: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: stubs.platform }));
vi.mock('expo-local-authentication', () => ({
  SecurityLevel: { NONE: 0 },
  getEnrolledLevelAsync: stubs.getDeviceLevel,
  authenticateAsync: stubs.authenticate,
}));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only',
  getItemAsync: stubs.getItem,
  setItemAsync: stubs.setItem,
  deleteItemAsync: stubs.deleteItem,
}));
vi.mock('expo-crypto', () => ({
  getRandomBytesAsync: vi.fn(async () => new Uint8Array(16)),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getAllKeys: stubs.getKeys, multiRemove: stubs.removeKeys },
}));

import {
  authenticateDevice, isValidNewPin, retireLegacyCredentials, verifySuperAdminPin,
} from '../src/services/security';

beforeEach(() => {
  vi.resetAllMocks();
  stubs.platform.OS = 'android';
});

describe('device-local security', () => {
  it('requires a supported native platform and a device screen lock', async () => {
    stubs.platform.OS = 'web';
    expect(await authenticateDevice('Unlock')).toBe(false);
    expect(stubs.authenticate).not.toHaveBeenCalled();
    stubs.platform.OS = 'android';
    stubs.getDeviceLevel.mockResolvedValue(0);
    expect(await authenticateDevice('Unlock')).toBe(false);
    stubs.getDeviceLevel.mockResolvedValue(1);
    stubs.authenticate.mockResolvedValue({ success: true });
    expect(await authenticateDevice('Unlock')).toBe(true);
    expect(stubs.authenticate).toHaveBeenCalledWith(expect.objectContaining({ biometricsSecurityLevel: 'strong' }));
  });

  it('does not open a session when the local credential is missing or unreadable', async () => {
    stubs.getItem.mockResolvedValueOnce(null).mockResolvedValueOnce('invalid');
    expect(await verifySuperAdminPin('12345678')).toBe(false);
    expect(await verifySuperAdminPin('12345678')).toBe(false);
    expect(stubs.setItem).not.toHaveBeenCalled();
    expect(isValidNewPin('1234567')).toBe(false);
    expect(isValidNewPin('123456789012')).toBe(true);
  });

  it('respects stored retry window', async () => {
    stubs.getItem.mockResolvedValue(JSON.stringify({ attempts: 4, retryAt: Date.now() + 100000,
      salt: 'ab'.repeat(16), hash: 'ab'.repeat(32) }));
    expect(await verifySuperAdminPin('12345678')).toBe(false);
    expect(stubs.setItem).not.toHaveBeenCalled();
  });

  it('purges legacy session credentials without clearing unrelated settings', async () => {
    stubs.getKeys.mockResolvedValue(['preferences', 'sb-project-auth-token', 'sb-project-auth-token-code-verifier']);
    await retireLegacyCredentials();
    expect(stubs.removeKeys).toHaveBeenCalledWith(['sb-project-auth-token', 'sb-project-auth-token-code-verifier']);
    expect(stubs.deleteItem).toHaveBeenCalledTimes(4);
  });
});
