import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { hashPin, randomHex, verifyPin } from '../domain/crypto';

const PIN_SALT_KEY = 'meetingbook_bureau_pin_salt';
const PIN_HASH_KEY = 'meetingbook_bureau_pin_hash';

const SUPER_PIN_SALT_KEY = 'meetingbook_super_pin_salt';
const SUPER_PIN_HASH_KEY = 'meetingbook_super_pin_hash';

// --- Level 1: Bureau Admin PIN ---

export async function hasBureauPin(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const hash = await SecureStore.getItemAsync(PIN_HASH_KEY);
    return Boolean(hash);
  } catch {
    return false;
  }
}

export async function setBureauPin(pin: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const salt = randomHex(16);
  const hash = hashPin(pin, salt);
  await SecureStore.setItemAsync(PIN_SALT_KEY, salt);
  await SecureStore.setItemAsync(PIN_HASH_KEY, hash);
}

export async function verifyBureauPin(pin: string): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const [salt, expectedHash] = await Promise.all([
      SecureStore.getItemAsync(PIN_SALT_KEY),
      SecureStore.getItemAsync(PIN_HASH_KEY),
    ]);
    if (!salt || !expectedHash) return false;
    return verifyPin(pin, salt, expectedHash);
  } catch {
    return false;
  }
}

export async function clearBureauPin(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(PIN_SALT_KEY);
    await SecureStore.deleteItemAsync(PIN_HASH_KEY);
  } catch {
    // Ignore if already absent
  }
}

// --- Level 2: Super Admin PIN ---

export async function hasSuperAdminPin(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const hash = await SecureStore.getItemAsync(SUPER_PIN_HASH_KEY);
    return Boolean(hash);
  } catch {
    return false;
  }
}

export async function setSuperAdminPin(pin: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const salt = randomHex(16);
  const hash = hashPin(pin, salt);
  await SecureStore.setItemAsync(SUPER_PIN_SALT_KEY, salt);
  await SecureStore.setItemAsync(SUPER_PIN_HASH_KEY, hash);
}

export async function verifySuperAdminPin(pin: string): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const [salt, expectedHash] = await Promise.all([
      SecureStore.getItemAsync(SUPER_PIN_SALT_KEY),
      SecureStore.getItemAsync(SUPER_PIN_HASH_KEY),
    ]);
    if (!salt || !expectedHash) return true;
    return verifyPin(pin, salt, expectedHash);
  } catch {
    return false;
  }
}

export async function clearSuperAdminPin(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(SUPER_PIN_SALT_KEY);
    await SecureStore.deleteItemAsync(SUPER_PIN_HASH_KEY);
  } catch {
    // Ignore if already absent
  }
}

export interface PinMaterial {
  superAdminPinSalt: string | null;
  superAdminPinHash: string | null;
  bureauAdminPinSalt: string | null;
  bureauAdminPinHash: string | null;
}

export async function exportPinMaterial(): Promise<PinMaterial> {
  if (Platform.OS === 'web') {
    return {
      superAdminPinSalt: null,
      superAdminPinHash: null,
      bureauAdminPinSalt: null,
      bureauAdminPinHash: null,
    };
  }
  try {
    const [superAdminPinSalt, superAdminPinHash, bureauAdminPinSalt, bureauAdminPinHash] =
      await Promise.all([
        SecureStore.getItemAsync(SUPER_PIN_SALT_KEY),
        SecureStore.getItemAsync(SUPER_PIN_HASH_KEY),
        SecureStore.getItemAsync(PIN_SALT_KEY),
        SecureStore.getItemAsync(PIN_HASH_KEY),
      ]);
    return {
      superAdminPinSalt: superAdminPinSalt ?? null,
      superAdminPinHash: superAdminPinHash ?? null,
      bureauAdminPinSalt: bureauAdminPinSalt ?? null,
      bureauAdminPinHash: bureauAdminPinHash ?? null,
    };
  } catch {
    return {
      superAdminPinSalt: null,
      superAdminPinHash: null,
      bureauAdminPinSalt: null,
      bureauAdminPinHash: null,
    };
  }
}

export async function importPinMaterial(material: PinMaterial): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (material.superAdminPinSalt && material.superAdminPinHash) {
      await Promise.all([
        SecureStore.setItemAsync(SUPER_PIN_SALT_KEY, material.superAdminPinSalt),
        SecureStore.setItemAsync(SUPER_PIN_HASH_KEY, material.superAdminPinHash),
      ]);
    }
    if (material.bureauAdminPinSalt && material.bureauAdminPinHash) {
      await Promise.all([
        SecureStore.setItemAsync(PIN_SALT_KEY, material.bureauAdminPinSalt),
        SecureStore.setItemAsync(PIN_HASH_KEY, material.bureauAdminPinHash),
      ]);
    }
  } catch {
    // Ignore storage write errors on unsupported platforms
  }
}

// --- Biometrics / Device Auth ---

export async function canUseBiometrics(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();
    return hasHardware && isEnrolled;
  } catch {
    return false;
  }
}

export async function authenticateDevice(promptMessage: string): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      fallbackLabel: 'Use Device PIN',
      disableDeviceFallback: false,
    });
    return res.success;
  } catch {
    return false;
  }
}
