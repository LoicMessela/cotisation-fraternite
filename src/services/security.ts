import AsyncStorage from '@react-native-async-storage/async-storage';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { getRandomBytesAsync } from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

type Tier = 'owner' | 'bureau';
type Credential = { salt: string; hash: string; attempts: number; retryAt: number };

const key = (tier: Tier) => 'meetingbook.local.v2.' + tier;
const native = () => Platform.OS === 'android' || Platform.OS === 'ios';
const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const inProgress = new Set<Tier>();

async function readCredential(tier: Tier): Promise<Credential | null> {
  if (!native()) throw new Error('Ledger security requires a native build.');
  const raw = await SecureStore.getItemAsync(key(tier), storageOptions);
  if (raw === null) return null;
  const data = JSON.parse(raw) as Credential;
  if (!/^[0-9a-f]{32}$/.test(data.salt) || !/^[0-9a-f]{64}$/.test(data.hash) ||
      !Number.isSafeInteger(data.attempts) || data.attempts < 0 ||
      !Number.isSafeInteger(data.retryAt) || data.retryAt < 0) {
    throw new Error('The saved access credential could not be read.');
  }
  return data;
}

const write = (tier: Tier, value: Credential) =>
  SecureStore.setItemAsync(key(tier), JSON.stringify(value), storageOptions);

export const isValidNewPin = (pin: string) => /^\d{8,12}$/.test(pin);
export const hasSuperAdminPin = async () => Boolean(await readCredential('owner'));
export const hasBureauPin = async () => Boolean(await readCredential('bureau'));

async function derive(pin: string, salt: string): Promise<Uint8Array> {
  return scryptAsync(pin, hexToBytes(salt), {
    N: 2 ** 16, r: 8, p: 2, dkLen: 32, maxmem: 96 * 1024 * 1024,
  });
}

async function setPin(tier: Tier, pin: string): Promise<void> {
  if (!native() || !isValidNewPin(pin) || inProgress.has(tier)) {
    throw new Error('Choose an 8–12 digit PIN.');
  }
  inProgress.add(tier);
  try {
    const salt = bytesToHex(await getRandomBytesAsync(16));
    const hash = bytesToHex(await derive(pin, salt));
    await write(tier, { salt, hash, attempts: 0, retryAt: 0 });
  } finally {
    inProgress.delete(tier);
  }
}

async function verify(tier: Tier, pin: string): Promise<boolean> {
  if (!isValidNewPin(pin) || !native() || inProgress.has(tier)) return false;
  inProgress.add(tier);
  try {
    const saved = await readCredential(tier);
    if (!saved || Date.now() < saved.retryAt) return false;
    const attempts = Math.min(saved.attempts + 1, 1000);
    const delay = attempts < 3 ? 0 : Math.min(60 * 60, 5 * 2 ** Math.min(attempts - 3, 10));
    // Reserve the attempt before running the KDF, so restarting does not reset retries.
    await write(tier, { ...saved, attempts, retryAt: Date.now() + delay * 1000 });
    const derived = await derive(pin, saved.salt);
    const expected = hexToBytes(saved.hash);
    let mismatch = 0;
    for (let i = 0; i < expected.length; i++) mismatch |= expected[i] ^ derived[i];
    derived.fill(0);
    if (mismatch !== 0) return false;
    await write(tier, { ...saved, attempts: 0, retryAt: 0 });
    return true;
  } catch {
    return false;
  } finally {
    inProgress.delete(tier);
  }
}

export const setSuperAdminPin = (pin: string) => setPin('owner', pin);
export const setBureauPin = (pin: string) => setPin('bureau', pin);
export const verifySuperAdminPin = (pin: string) => verify('owner', pin);
export const verifyBureauPin = (pin: string) => verify('bureau', pin);

export async function revokeBureauPin(): Promise<void> {
  if (!native()) throw new Error('Ledger security requires a native build.');
  await SecureStore.deleteItemAsync(key('bureau'), storageOptions);
}

export async function retireLegacyCredentials(): Promise<void> {
  if (!native()) return;
  const oldKeys = ['meetingbook_bureau_pin_salt', 'meetingbook_bureau_pin_hash',
    'meetingbook_super_pin_salt', 'meetingbook_super_pin_hash'];
  await Promise.all(oldKeys.map(k => SecureStore.deleteItemAsync(k)));
  const supabaseKeys = (await AsyncStorage.getAllKeys()).filter(k =>
    /^sb-.+-auth-token(?:-user|-code-verifier)?$/.test(k) || k === 'supabase.auth.token');
  if (supabaseKeys.length > 0) await AsyncStorage.multiRemove(supabaseKeys);
}

export async function authenticateDevice(promptMessage: string): Promise<boolean> {
  if (!native()) return false;
  try {
    const level = await LocalAuthentication.getEnrolledLevelAsync();
    if (level === LocalAuthentication.SecurityLevel.NONE) return false;
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      fallbackLabel: 'Use Device PIN',
      disableDeviceFallback: false,
      biometricsSecurityLevel: 'strong',
    });
    return result.success;
  } catch {
    return false;
  }
}
