import type { BackupPayload } from './types';

// Pure-TypeScript SHA-256 + HMAC-SHA256 + PBKDF2-like KDF + SHA-256-CTR authenticated encryption.
// Zero native/WebCrypto dependencies so it runs identically on Android Hermes (Expo Go / APK) and Vitest.

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function utf8ToBytes(str: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i += 1) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
        i += 1;
      }
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

function bytesToUtf8(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      const b1 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else {
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) -
        0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function sha256(data: Uint8Array): Uint8Array {
  const len = data.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function hmacSha256(key: Uint8Array, message: Uint8Array): Uint8Array {
  const blockSize = 64;
  let k = key;
  if (k.length > blockSize) {
    k = sha256(k);
  }
  const paddedKey = new Uint8Array(blockSize);
  paddedKey.set(k);

  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i += 1) {
    oKeyPad[i] = paddedKey[i] ^ 0x5c;
    iKeyPad[i] = paddedKey[i] ^ 0x36;
  }

  const inner = new Uint8Array(blockSize + message.length);
  inner.set(iKeyPad);
  inner.set(message, blockSize);
  const innerHash = sha256(inner);

  const outer = new Uint8Array(blockSize + 32);
  outer.set(oKeyPad);
  outer.set(innerHash, blockSize);
  return sha256(outer);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function randomHex(byteCount = 16): string {
  const out = new Uint8Array(byteCount);
  const g = globalThis as unknown as {
    crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array };
  };
  if (g.crypto?.getRandomValues) {
    g.crypto.getRandomValues(out);
  } else {
    for (let i = 0; i < byteCount; i += 1) {
      out[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(out);
}

function deriveKey(secret: string, saltHex: string, iterations = 3000): Uint8Array {
  const keyBytes = utf8ToBytes(secret);
  const saltBytes = hexToBytes(saltHex) ?? utf8ToBytes(saltHex);
  let u = hmacSha256(keyBytes, concatBytes(saltBytes, new Uint8Array([0, 0, 0, 1])));
  const dk = new Uint8Array(u);
  for (let i = 1; i < iterations; i += 1) {
    u = hmacSha256(keyBytes, u);
    for (let j = 0; j < dk.length; j += 1) {
      dk[j] ^= u[j];
    }
  }
  return dk;
}

// --- Bureau Admin PIN Hashing ---

export function hashPin(pin: string, saltHex: string): string {
  return bytesToHex(deriveKey(`meetingbook-pin:${pin}`, saltHex, 3000));
}

export function verifyPin(pin: string, saltHex: string, expectedHashHex: string): boolean {
  const actual = hexToBytes(hashPin(pin, saltHex));
  const expected = hexToBytes(expectedHashHex);
  if (!actual || !expected) return false;
  return constantTimeEqual(actual, expected);
}

// --- Encrypted Backup Export / Import (SHA-256-CTR + Encrypt-then-MAC HMAC-SHA256) ---

function xorKeystream(data: Uint8Array, encKey: Uint8Array, iv: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  const counterBuf = new Uint8Array(4);
  const counterView = new DataView(counterBuf.buffer);
  let blockIndex = 0;

  for (let offset = 0; offset < data.length; offset += 32) {
    counterView.setUint32(0, blockIndex, false);
    const keystream = hmacSha256(encKey, concatBytes(iv, counterBuf));
    const chunkLen = Math.min(32, data.length - offset);
    for (let i = 0; i < chunkLen; i += 1) {
      out[offset + i] = data[offset + i] ^ keystream[i];
    }
    blockIndex += 1;
  }
  return out;
}

export interface EncryptedBackupEnvelope {
  app: 'MeetingBook';
  encrypted: true;
  version: 1;
  salt: string;
  iv: string;
  ciphertext: string;
  mac: string;
}

export function encryptBackupPayload(
  payload: BackupPayload,
  passphrase: string
): string {
  const salt = randomHex(16);
  const ivHex = randomHex(16);
  const iv = hexToBytes(ivHex)!;
  const masterKey = deriveKey(passphrase, salt, 3000);
  const encKey = hmacSha256(masterKey, utf8ToBytes('enc'));
  const macKey = hmacSha256(masterKey, utf8ToBytes('mac'));

  const plainBytes = utf8ToBytes(JSON.stringify(payload));
  const cipherBytes = xorKeystream(plainBytes, encKey, iv);
  const macBytes = hmacSha256(
    macKey,
    concatBytes(utf8ToBytes(`v1:${salt}:${ivHex}:`), cipherBytes)
  );

  const envelope: EncryptedBackupEnvelope = {
    app: 'MeetingBook',
    encrypted: true,
    version: 1,
    salt,
    iv: ivHex,
    ciphertext: bytesToHex(cipherBytes),
    mac: bytesToHex(macBytes),
  };
  return JSON.stringify(envelope, null, 2);
}

export function isEncryptedBackup(rawJson: string): boolean {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      parsed.app === 'MeetingBook' &&
      parsed.encrypted === true
    );
  } catch {
    return false;
  }
}

export function decryptBackupPayload(
  rawJson: string,
  passphrase: string
): { ok: true; json: string } | { ok: false; error: string } {
  let parsed: Partial<EncryptedBackupEnvelope>;
  try {
    parsed = JSON.parse(rawJson) as Partial<EncryptedBackupEnvelope>;
  } catch {
    return { ok: false, error: 'Invalid encrypted backup file.' };
  }

  if (
    parsed.app !== 'MeetingBook' ||
    parsed.encrypted !== true ||
    parsed.version !== 1 ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.ciphertext !== 'string' ||
    typeof parsed.mac !== 'string'
  ) {
    return { ok: false, error: 'Unrecognized encrypted backup format.' };
  }

  const iv = hexToBytes(parsed.iv);
  const cipherBytes = hexToBytes(parsed.ciphertext);
  const expectedMac = hexToBytes(parsed.mac);
  if (!iv || !cipherBytes || !expectedMac) {
    return { ok: false, error: 'Corrupted encrypted backup data.' };
  }

  const masterKey = deriveKey(passphrase, parsed.salt, 3000);
  const encKey = hmacSha256(masterKey, utf8ToBytes('enc'));
  const macKey = hmacSha256(masterKey, utf8ToBytes('mac'));

  const computedMac = hmacSha256(
    macKey,
    concatBytes(utf8ToBytes(`v1:${parsed.salt}:${parsed.iv}:`), cipherBytes)
  );

  if (!constantTimeEqual(computedMac, expectedMac)) {
    return { ok: false, error: 'Incorrect passphrase or tampered backup file.' };
  }

  const plainBytes = xorKeystream(cipherBytes, encKey, iv);
  return { ok: true, json: bytesToUtf8(plainBytes) };
}
