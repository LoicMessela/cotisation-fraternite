import { describe, expect, it, vi } from 'vitest';
import { buildSampleBackupPayload } from '../src/data/sampleData';
import { validateBackupJson } from '../src/domain/backupValidation';
import {
  decryptBackupPayload, encryptBackupPayload, isEncryptedBackup, randomHex,
} from '../src/domain/crypto';

const password = 'OurGroupSecret2026!';

describe('encrypted backups', () => {
  it('fails closed if the random source fails', () => {
    vi.stubGlobal('crypto', { getRandomValues() { throw new Error('Unavailable'); } });
    try {
      expect(() => randomHex()).toThrow('Unavailable');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects weak or empty passwords without creating an archive', async () => {
    for (const weak of ['', '          ', 'abc', 'a'.repeat(20), 'x'.repeat(257)]) {
      await expect(encryptBackupPayload(buildSampleBackupPayload(), weak)).rejects.toThrow('passphrase');
    }
  });

  it('round-trips an authenticated v2 archive without device or authorization metadata', async () => {
    const sample = buildSampleBackupPayload();
    sample.data.settings.cloudInviteCode = 'DO-NOT-EXPORT';
    sample.data.loans[0].notificationIds = ['local-only'];
    const encrypted = await encryptBackupPayload(sample, password);
    const second = await encryptBackupPayload(sample, password);
    expect(isEncryptedBackup(encrypted)).toBe(true);
    expect(encrypted).not.toContain('Alain Kamga');
    expect(JSON.parse(encrypted).version).toBe(2);
    expect(JSON.parse(second).nonce).not.toBe(JSON.parse(encrypted).nonce);
    expect(JSON.parse(second).salt).not.toBe(JSON.parse(encrypted).salt);
    const result = await decryptBackupPayload(encrypted, password);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Unable to decrypt');
    expect(result.json).not.toMatch(/DO-NOT-EXPORT|cloudInviteCode|accessLevel|notificationIds|local-only/);
    const validated = validateBackupJson(result.json);
    expect(validated.ok && validated.payload.data.members).toEqual(sample.data.members);
    expect(validated.ok && validated.payload.data.settings.accessLevel).toBe('member');
  }, 30000);

  it('rejects incorrect keys, modified data, malformed fields and unexpected parameters', async () => {
    const encrypted = await encryptBackupPayload(buildSampleBackupPayload(), password);
    const parsed = JSON.parse(encrypted);
    expect((await decryptBackupPayload(encrypted, 'WrongPass')).ok).toBe(false);
    for (const field of ['nonce', 'ciphertext']) {
      const altered = { ...parsed, [field]: (parsed[field][0] === 'a' ? 'b' : 'a') + parsed[field].slice(1) };
      expect((await decryptBackupPayload(JSON.stringify(altered), password)).ok).toBe(false);
    }
    for (const change of [{ salt: 'ff' }, { nonce: '0' }, { ciphertext: 'abc' },
      { version: 3 }, { iterations: 3 }, { encrypted: false }]) {
      expect(isEncryptedBackup(JSON.stringify({ ...parsed, ...change }))).toBe(false);
    }
  }, 30000);

  it('reads an authenticated fixture from the old v1 writer', async () => {
    const fixture = JSON.stringify({
      app: 'MeetingBook', encrypted: true, version: 1,
      salt: '6e2608156c59b61c2d93a44ca5575552',
      iv: '4ebe8412493d91d825c83d8ed72a201f',
      ciphertext: 'b7f92cd7e4a6eafcf91d03998d3cd74bc75e5bdda23c63fe92a5b2568d2eb1ba7b1c09a3c7d88cb357c9',
      mac: '4722de595abdad3146ea7897a54adea7e814083d0a8703ca2d9d1accaf1b8a69',
    });
    expect(await decryptBackupPayload(fixture, 'old-secret')).toEqual({
      ok: true, json: '{"app":"MeetingBook","note":"Fraternité"}',
    });
    expect((await decryptBackupPayload(fixture, 'mistake')).ok).toBe(false);
  });
});
