import { describe, expect, it } from 'vitest';
import { buildSampleBackupPayload } from '../src/data/sampleData';
import { validateBackupJson } from '../src/domain/backupValidation';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  hashPin,
  isEncryptedBackup,
  randomHex,
  verifyPin,
} from '../src/domain/crypto';

describe('crypto (Bureau PIN hashing & encrypted backups)', () => {
  it('verifies correct Bureau PIN and rejects incorrect PIN', () => {
    const salt = randomHex(16);
    const hash = hashPin('2580', salt);
    expect(verifyPin('2580', salt, hash)).toBe(true);
    expect(verifyPin('0000', salt, hash)).toBe(false);
    expect(verifyPin('25801', salt, hash)).toBe(false);
  });

  it('encrypts and decrypts a full MeetingBook backup round-trip', () => {
    const sample = buildSampleBackupPayload();
    const encrypted = encryptBackupPayload(sample, 'OurGroupSecret2026!');

    expect(isEncryptedBackup(encrypted)).toBe(true);
    expect(encrypted).not.toContain('Alain Kamga');

    const decrypted = decryptBackupPayload(encrypted, 'OurGroupSecret2026!');
    expect(decrypted.ok).toBe(true);
    if (decrypted.ok) {
      const validated = validateBackupJson(decrypted.json);
      expect(validated.ok).toBe(true);
      if (validated.ok) {
        expect(validated.payload.data.members).toHaveLength(14);
      }
    }
  });

  it('rejects wrong passphrase or tampered ciphertext', () => {
    const sample = buildSampleBackupPayload();
    const encrypted = encryptBackupPayload(sample, 'CorrectPass');

    const wrong = decryptBackupPayload(encrypted, 'WrongPass');
    expect(wrong.ok).toBe(false);

    const parsed = JSON.parse(encrypted);
    parsed.ciphertext =
      (parsed.ciphertext[0] === 'a' ? 'b' : 'a') + parsed.ciphertext.slice(1);
    const tampered = decryptBackupPayload(JSON.stringify(parsed), 'CorrectPass');
    expect(tampered.ok).toBe(false);
  });
});
