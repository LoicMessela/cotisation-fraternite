import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openEncryptedLedger } from '../src/data/ledgerStorage';

// Exercise fail-closed decisions, not native cryptography. A release must
// additionally test the compiled SQLCipher engine and the device keystore.
const device = vi.hoisted(() => ({
  names: [] as string[],
  key: null as string | null,
  events: [] as string[],
  available: true,
  version: true,
  active: true,
  wrongKey: false,
  platform: { OS: 'android' },
  randomBytes: vi.fn(async (n: number) => new Uint8Array(n).fill(0xa5)),
  write: vi.fn(async (_name: string, value: string, _options: object) => { device.key = value; }),
  close: vi.fn(async () => undefined),
  open: vi.fn(async () => ({
    closeAsync: device.close,
    getFirstAsync: async (sql: string) => {
      device.events.push(sql);
      if (sql === 'PRAGMA cipher_version') return device.version ? { cipher_version: '4.17.0' } : null;
      if (sql === 'PRAGMA cipher_status') return { cipher_status: device.active ? '1' : '0' };
      if (device.wrongKey) throw new Error('native error: ' + device.key);
      return { count: 1 };
    },
    execAsync: async (sql: string) => { device.events.push(sql); },
  })),
}));

vi.mock('expo-crypto', () => ({ getRandomBytesAsync: device.randomBytes }));
vi.mock('react-native', () => ({ Platform: device.platform }));
vi.mock('expo-file-system', () => ({
  Directory: class {
    create() {}
    list() { return device.names.map((name) => ({ name })); }
  },
}));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 42,
  isAvailableAsync: async () => device.available,
  getItemAsync: async () => device.key,
  setItemAsync: device.write,
}));
vi.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/Documents/SQLite',
  openDatabaseAsync: device.open,
}));

const encrypted = 'meetingbook.encrypted.db';
const generated = 'a5'.repeat(32);

describe('encrypted ledger bootstrap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(device, {
      names: [], events: [], key: null, available: true, version: true, active: true, wrongKey: false,
    });
    device.platform.OS = 'android';
  });

  it('stores a device-only key, verifies encryption before reading, and reuses the key', async () => {
    device.platform.OS = 'ios';
    await openEncryptedLedger();
    expect(device.randomBytes).toHaveBeenCalledWith(32);
    expect(device.write).toHaveBeenCalledWith(expect.any(String), generated,
      expect.objectContaining({ keychainAccessible: 42 }));
    expect(device.open).toHaveBeenCalledWith(encrypted, { useNewConnection: true });
    expect(device.events.slice(0, 4)).toEqual([
      'PRAGMA cipher_version',
      `PRAGMA key = "x'${generated}'"`,
      'PRAGMA cipher_status',
      'SELECT count(*) FROM sqlite_master',
    ]);
    device.names = [encrypted];
    await openEncryptedLedger();
    expect(device.write).toHaveBeenCalledTimes(1);
    expect(device.randomBytes).toHaveBeenCalledTimes(1);
  });

  it.each(['meetingbook.db', 'meetingbook.db-wal', 'meetingbook.db-shm', 'meetingbook.db-journal'])(
    'preserves %s without opening or replacing the legacy ledger', async (file) => {
      device.names = [file];
      await expect(openEncryptedLedger()).rejects.toThrow(/migration/);
      expect(device.open).not.toHaveBeenCalled();
      expect(device.write).not.toHaveBeenCalled();
    }
  );

  it.each([null, 'corrupt'])('never replaces a missing or damaged key (%s)', async (key) => {
    device.names = [encrypted];
    device.key = key;
    await expect(openEncryptedLedger()).rejects.toThrow();
    expect(device.randomBytes).not.toHaveBeenCalled();
    expect(device.open).not.toHaveBeenCalled();
  });

  it('refuses to open a ledger unless the key can be read back', async () => {
    device.write.mockResolvedValueOnce(undefined);
    await expect(openEncryptedLedger()).rejects.toThrow();
    expect(device.open).not.toHaveBeenCalled();
  });

  it.each(['version', 'active'] as const)('fails closed without cipher %s', async (flag) => {
    device[flag] = false;
    await expect(openEncryptedLedger()).rejects.toThrow();
    expect(device.close).toHaveBeenCalledOnce();
    expect(device.events.join(';')).not.toContain('sqlite_master');
    if (flag === 'version') expect(device.events).toEqual(['PRAGMA cipher_version']);
  });

  it('closes on a wrong key without leaking native exceptions or initializing tables', async () => {
    device.names = [encrypted];
    device.key = generated;
    device.wrongKey = true;
    await expect(openEncryptedLedger()).rejects.toThrow(/^Ouverture sécurisée impossible/);
    expect(device.events.at(-1)).toBe('SELECT count(*) FROM sqlite_master');
    expect(device.close).toHaveBeenCalledOnce();
    expect(device.write).not.toHaveBeenCalled();
  });

  it('never falls back to plaintext on web or without secure storage', async () => {
    device.platform.OS = 'web';
    await expect(openEncryptedLedger()).rejects.toThrow();
    device.platform.OS = 'android';
    device.available = false;
    await expect(openEncryptedLedger()).rejects.toThrow();
    expect(device.open).not.toHaveBeenCalled();
    expect(device.write).not.toHaveBeenCalled();
  });
});
