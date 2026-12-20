import { hashPin, randomHex, verifyPin } from '../domain/crypto';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type Loan,
  type LoanRepayment,
  type Meeting,
  type MeetingContribution,
  type Member,
  type SolidarityContribution,
  type SolidarityPayout,
} from '../domain/types';

const DB_NAME = 'cotisation-fraternite-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const LEDGER_KEY = 'ledger_snapshot_v1';
const PIN_KEY = 'pin_material_v1';

export interface LedgerSnapshot {
  settings: AppSettings;
  members: Member[];
  meetings: Meeting[];
  meetingContributions: MeetingContribution[];
  solidarityContributions: SolidarityContribution[];
  solidarityPayouts: SolidarityPayout[];
  loans: Loan[];
  loanRepayments: LoanRepayment[];
}

export interface PinMaterial {
  superAdminPinSalt: string | null;
  superAdminPinHash: string | null;
  bureauAdminPinSalt: string | null;
  bureauAdminPinHash: string | null;
}

export const EMPTY_PIN_MATERIAL: PinMaterial = {
  superAdminPinSalt: null,
  superAdminPinHash: null,
  bureauAdminPinSalt: null,
  bureauAdminPinHash: null,
};

export function createEmptyLedger(): LedgerSnapshot {
  return {
    settings: {
      ...DEFAULT_SETTINGS,
      accessLevel: 'member',
      staffMode: false,
      appLockEnabled: false,
    },
    members: [],
    meetings: [],
    meetingContributions: [],
    solidarityContributions: [],
    solidarityPayouts: [],
    loans: [],
    loanRepayments: [],
  };
}

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (!idbPromise) {
    idbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onclose = () => {
            idbPromise = null;
          };
          db.onversionchange = () => {
            db.close();
            idbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          idbPromise = null;
          resolve(null);
        };
      } catch {
        idbPromise = null;
        resolve(null);
      }
    });
  }
  return idbPromise;
}

async function kvGet<T>(key: string): Promise<T | null> {
  const db = await openIdb();
  if (db) {
    try {
      const result = await new Promise<T | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => resolve(null);
      });
      if (result !== null) return result;
    } catch {
      // Fall through to localStorage
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${DB_NAME}:${key}`);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }
  return null;
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  const db = await openIdb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      idbPromise = null;
      // Fall through to localStorage fallback
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${DB_NAME}:${key}`, JSON.stringify(value));
    } catch {
      // Ignore quota errors when storage is unavailable
    }
  }
}

export async function loadLedgerSnapshot(): Promise<LedgerSnapshot | null> {
  const stored = await kvGet<Partial<LedgerSnapshot>>(LEDGER_KEY);
  if (!stored || !stored.settings) return null;
  const mergedSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...stored.settings,
    appLockEnabled: false,
    staffMode: (stored.settings.accessLevel ?? DEFAULT_SETTINGS.accessLevel) !== 'member',
  };
  return {
    settings: mergedSettings,
    members: Array.isArray(stored.members) ? stored.members : [],
    meetings: Array.isArray(stored.meetings) ? stored.meetings : [],
    meetingContributions: Array.isArray(stored.meetingContributions)
      ? stored.meetingContributions
      : [],
    solidarityContributions: Array.isArray(stored.solidarityContributions)
      ? stored.solidarityContributions
      : [],
    solidarityPayouts: Array.isArray(stored.solidarityPayouts)
      ? stored.solidarityPayouts
      : [],
    loans: Array.isArray(stored.loans) ? stored.loans : [],
    loanRepayments: Array.isArray(stored.loanRepayments)
      ? stored.loanRepayments
      : [],
  };
}

export async function saveLedgerSnapshot(snapshot: LedgerSnapshot): Promise<void> {
  await kvSet(LEDGER_KEY, snapshot);
}

// --- Salted Scrypt PIN Storage (4-12 digits, zero biometric lock) ---

export function isValidPin(pin: string): boolean {
  return /^\d{4,12}$/.test(pin.trim());
}

export async function exportPinMaterial(): Promise<PinMaterial> {
  const stored = await kvGet<Partial<PinMaterial>>(PIN_KEY);
  return {
    superAdminPinSalt: stored?.superAdminPinSalt ?? null,
    superAdminPinHash: stored?.superAdminPinHash ?? null,
    bureauAdminPinSalt: stored?.bureauAdminPinSalt ?? null,
    bureauAdminPinHash: stored?.bureauAdminPinHash ?? null,
  };
}

export async function importPinMaterial(material: PinMaterial): Promise<void> {
  const current = await exportPinMaterial();
  const next: PinMaterial = {
    superAdminPinSalt: material.superAdminPinSalt ?? current.superAdminPinSalt,
    superAdminPinHash: material.superAdminPinHash ?? current.superAdminPinHash,
    bureauAdminPinSalt: material.bureauAdminPinSalt ?? current.bureauAdminPinSalt,
    bureauAdminPinHash: material.bureauAdminPinHash ?? current.bureauAdminPinHash,
  };
  await kvSet(PIN_KEY, next);
}

export async function hasSuperAdminPin(): Promise<boolean> {
  const pins = await exportPinMaterial();
  return Boolean(pins.superAdminPinSalt && pins.superAdminPinHash);
}

export async function setSuperAdminPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (!isValidPin(clean)) {
    throw new Error('PIN must be 4 to 12 digits.');
  }
  const current = await exportPinMaterial();
  const salt = randomHex(16);
  const hash = await hashPin(clean, salt);
  await kvSet(PIN_KEY, {
    ...current,
    superAdminPinSalt: salt,
    superAdminPinHash: hash,
  });
}

export async function verifySuperAdminPin(pin: string): Promise<boolean> {
  const pins = await exportPinMaterial();
  if (!pins.superAdminPinSalt || !pins.superAdminPinHash) return false;
  return verifyPin(pin.trim(), pins.superAdminPinSalt, pins.superAdminPinHash);
}

export async function hasBureauPin(): Promise<boolean> {
  const pins = await exportPinMaterial();
  return Boolean(pins.bureauAdminPinSalt && pins.bureauAdminPinHash);
}

export async function setBureauPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (!isValidPin(clean)) {
    throw new Error('PIN must be 4 to 12 digits.');
  }
  const current = await exportPinMaterial();
  const salt = randomHex(16);
  const hash = await hashPin(clean, salt);
  await kvSet(PIN_KEY, {
    ...current,
    bureauAdminPinSalt: salt,
    bureauAdminPinHash: hash,
  });
}

export async function verifyBureauPin(pin: string): Promise<boolean> {
  const pins = await exportPinMaterial();
  if (!pins.bureauAdminPinSalt || !pins.bureauAdminPinHash) return false;
  return verifyPin(pin.trim(), pins.bureauAdminPinSalt, pins.bureauAdminPinHash);
}

export async function clearBureauPin(): Promise<void> {
  const current = await exportPinMaterial();
  await kvSet(PIN_KEY, {
    ...current,
    bureauAdminPinSalt: null,
    bureauAdminPinHash: null,
  });
}
