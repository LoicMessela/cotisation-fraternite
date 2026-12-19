import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { equalBytes } from '@noble/ciphers/utils.js';
import { hmac } from '@noble/hashes/hmac.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { z } from 'zod';
import { MAX_BACKUP_BYTES, MAX_FILE_BYTES, parseBoundedJson, serializeBackup } from './backupValidation';
import type { BackupPayload } from './types';

export function randomHex(byteCount = 16): string {
  if (!Number.isInteger(byteCount) || byteCount < 1 || byteCount > 1024) {
    throw new Error('Invalid random byte count.');
  }
  const bytes = new Uint8Array(byteCount);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Web Crypto API (crypto.getRandomValues) is unavailable.');
  }
  return bytesToHex(bytes);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const key = await scryptAsync(pin, hexToBytes(salt), {
    N: 16384,
    r: 8,
    p: 1,
    dkLen: 32,
  });
  try {
    return bytesToHex(key);
  } finally {
    key.fill(0);
  }
}

export async function verifyPin(
  pin: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{64}$/.test(expectedHash)) {
    return false;
  }
  const derived = await scryptAsync(pin, hexToBytes(salt), {
    N: 16384,
    r: 8,
    p: 1,
    dkLen: 32,
  });
  try {
    return equalBytes(derived, hexToBytes(expectedHash));
  } finally {
    derived.fill(0);
  }
}

// Previous KDF work factor is only available to the authenticated v1 reader.
function legacyKey(secret: string, salt: string) {
  return pbkdf2(sha256, secret, hexToBytes(salt), { c: 3000, dkLen: 32 });
}

const hex = z.string().regex(/^[0-9a-f]+$/);
const base = {
  app: z.literal('MeetingBook'), encrypted: z.literal(true), salt: hex.length(32),
  ciphertext: hex.max(2 * (MAX_BACKUP_BYTES + 16)).refine(value => value.length % 2 === 0),
};
const envelope = z.discriminatedUnion('version', [
  z.strictObject({ ...base, version: z.literal(1), iv: hex.length(32), mac: hex.length(64),
    ciphertext: base.ciphertext.min(2).max(2 * MAX_BACKUP_BYTES) }),
  z.strictObject({ ...base, version: z.literal(2), nonce: hex.length(48),
    ciphertext: base.ciphertext.min(34) }),
]);
export type EncryptedBackupEnvelope = z.output<typeof envelope>;

function parseEnvelope(raw: string): EncryptedBackupEnvelope | null {
  try {
    const result = envelope.safeParse(parseBoundedJson(raw, MAX_FILE_BYTES));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function isEncryptedBackup(rawJson: string): boolean {
  return parseEnvelope(rawJson) !== null;
}

function readLegacy(record: Extract<EncryptedBackupEnvelope, { version: 1 }>, password: string) {
  const { salt, iv, mac, ciphertext } = record;
  const data = hexToBytes(ciphertext);
  const master = legacyKey(password.trim(), salt);
  const macKey = hmac(sha256, master, utf8ToBytes('mac'));
  const encKey = hmac(sha256, master, utf8ToBytes('enc'));
  master.fill(0);
  try {
    const authenticated = concatBytes(utf8ToBytes('v1:' + salt + ':' + iv + ':'), data);
    if (!equalBytes(hmac(sha256, macKey, authenticated), hexToBytes(mac))) {
      throw new Error('Authentication failed.');
    }
    // Only decode a legacy stream after verifying the full MAC.
    const block = concatBytes(hexToBytes(iv), new Uint8Array(4));
    const counter = new DataView(block.buffer);
    for (let offset = 0; offset < data.length; offset += 32) {
      counter.setUint32(16, offset / 32, false);
      const mask = hmac(sha256, encKey, block);
      for (let i = 0; i < 32 && i + offset < data.length; i++) data[offset + i] ^= mask[i];
      mask.fill(0);
    }
    return new TextDecoder().decode(data);
  } finally {
    data.fill(0);
    macKey.fill(0);
    encKey.fill(0);
  }
}

// v2 fixes the scrypt cost locally; no input file may choose its own resource use.
// 32 MiB workspace, with one KDF running at a time even on repeated taps.
let deriving = false;
async function withV2Cipher<T>(
  passphrase: string, salt: string, nonce: string,
  use: (cipher: ReturnType<typeof xchacha20poly1305>) => T,
): Promise<T> {
  if (deriving) throw new Error('Backup operation already in progress.');
  deriving = true;
  let key: Uint8Array | undefined;
  try {
    key = await scryptAsync(passphrase, hexToBytes(salt), {
      N: 32768, r: 8, p: 3, dkLen: 32, maxmem: 34 * 1024 * 1024,
    });
    const aad = utf8ToBytes('MeetingBook:encrypted:v2:' + salt + ':' + nonce);
    return use(xchacha20poly1305(key, hexToBytes(nonce), aad));
  } finally {
    key?.fill(0);
    deriving = false;
  }
}

export async function encryptBackupPayload(payload: BackupPayload, passphrase: string): Promise<string> {
  if (typeof passphrase !== 'string' || passphrase.length > 256 ||
      Array.from(passphrase.trim()).length < 14 || new Set(passphrase.trim()).size < 6) {
    throw new Error('Use a unique passphrase of 14–256 characters with at least 6 distinct characters.');
  }
  const salt = randomHex(16);
  const nonce = randomHex(24);
  const plain = utf8ToBytes(serializeBackup(payload));
  try {
    const ciphertext = await withV2Cipher(passphrase, salt, nonce, cipher => bytesToHex(cipher.encrypt(plain)));
    return JSON.stringify({ app: 'MeetingBook', encrypted: true, version: 2, salt, nonce, ciphertext });
  } finally {
    plain.fill(0);
  }
}

export async function decryptBackupPayload(
  rawJson: string,
  passphrase: string
): Promise<{ ok: true; json: string } | { ok: false; error: string }> {
  const record = parseEnvelope(rawJson);
  if (!record || typeof passphrase !== 'string' || !passphrase ||
      passphrase.length > (record.version === 1 ? 4096 : 256)) {
    return { ok: false, error: 'Invalid encrypted backup or passphrase.' };
  }
  try {
    if (record.version === 1) return { ok: true, json: readLegacy(record, passphrase) };
    const json = await withV2Cipher(passphrase, record.salt, record.nonce, cipher => {
      const plain = cipher.decrypt(hexToBytes(record.ciphertext));
      try {
        return new TextDecoder().decode(plain);
      } finally {
        plain.fill(0);
      }
    });
    return { ok: true, json };
  } catch {
    return { ok: false, error: 'Cannot open backup. Check the passphrase and file integrity.' };
  }
}
