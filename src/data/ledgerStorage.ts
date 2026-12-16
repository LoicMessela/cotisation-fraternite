import * as Crypto from 'expo-crypto';
import { Directory } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';

const LEGACY_NAME = 'meetingbook.db';
const ENCRYPTED_NAME = 'meetingbook.encrypted.db';
const KEY_NAME = 'meetingbook.ledger.key.v1';
const KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  keychainService: 'com.meetingbook.app.ledger',
};

export class LedgerStorageError extends Error {}

function inspectLedgerFiles(): boolean {
  const path = SQLite.defaultDatabaseDirectory;
  if (!path?.startsWith('/')) throw new Error();
  const directory = new Directory(`file://${path}`);
  directory.create({ intermediates: true, idempotent: true });
  const names = directory.list().map((entry) => entry.name);
  const hasSidecar = (base: string) => names.some((name) => name.startsWith(`${base}-`));

  // Never create a blank ledger in place of a legacy install. Keep its WAL and
  // journals intact for a separately verified migration before rolling out.
  if (names.includes(LEGACY_NAME) || hasSidecar(LEGACY_NAME)) {
    throw new LedgerStorageError(
      'Le registre existant nécessite une migration sécurisée. Ne désinstallez pas l’application et ne supprimez pas ses données.'
    );
  }
  if (!names.includes(ENCRYPTED_NAME) && hasSidecar(ENCRYPTED_NAME)) throw new Error();
  return names.includes(ENCRYPTED_NAME);
}

async function getLedgerKey(existing: boolean): Promise<string> {
  let key = await SecureStore.getItemAsync(KEY_NAME, KEY_OPTIONS);
  if (key === null && !existing) {
    // Use the async API: no development-mode Math.random fallback.
    const bytes = await Crypto.getRandomBytesAsync(32);
    try {
      if (bytes.length !== 32) throw new Error();
      key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    } finally {
      bytes.fill(0);
    }
    await SecureStore.setItemAsync(KEY_NAME, key, KEY_OPTIONS);
    if ((await SecureStore.getItemAsync(KEY_NAME, KEY_OPTIONS)) !== key) throw new Error();
  }
  // SQLCipher key pragmas cannot bind values. Accept only a 256-bit hex key;
  // never regenerate a missing or damaged key for an existing ledger.
  if (!key || !/^[0-9a-f]{64}$/.test(key)) throw new Error();
  return key;
}

// Called only through the single-flight getDb() in database.ts.
export async function openEncryptedLedger(): Promise<SQLite.SQLiteDatabase> {
  let db: SQLite.SQLiteDatabase | undefined;
  try {
    if (!['ios', 'android'].includes(Platform.OS) || !(await SecureStore.isAvailableAsync())) {
      throw new LedgerStorageError('Un appareil mobile avec stockage sécurisé est nécessaire.');
    }
    const key = await getLedgerKey(inspectLedgerFiles());
    db = await SQLite.openDatabaseAsync(ENCRYPTED_NAME, { useNewConnection: true });
    // Stock SQLite silently ignores unknown pragmas. Check both the extension
    // and its active codec, then prove the key can read the schema before writes.
    const version = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (!version?.cipher_version) {
      throw new LedgerStorageError('Cette version ne prend pas en charge le chiffrement SQLCipher. Une version native est nécessaire.');
    }
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    const status = await db.getFirstAsync<{ cipher_status: string | number }>('PRAGMA cipher_status');
    if (String(status?.cipher_status) !== '1') throw new Error();
    await db.getFirstAsync('SELECT count(*) FROM sqlite_master');
    await db.execAsync('PRAGMA temp_store = MEMORY; PRAGMA secure_delete = ON;');
    return db;
  } catch (error) {
    await db?.closeAsync().catch(() => undefined);
    // A native error can include the SQL statement. Never log or propagate it.
    if (error instanceof LedgerStorageError) throw error;
    throw new LedgerStorageError(
      'Ouverture sécurisée impossible. Déverrouillez votre appareil et réessayez. Ne supprimez pas les données.'
    );
  }
}
