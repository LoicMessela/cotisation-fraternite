import type * as SQLite from 'expo-sqlite';
import { DEFAULT_SETTINGS } from '../domain/types';
import { openEncryptedLedger } from './ledgerStorage';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initializeDatabase(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      group_name TEXT NOT NULL,
      language TEXT NOT NULL,
      staff_mode INTEGER NOT NULL,
      monthly_savings_cents INTEGER NOT NULL,
      food_fee_cents INTEGER NOT NULL,
      annual_solidarity_cents INTEGER NOT NULL,
      loan_rate_per_period REAL NOT NULL,
      loan_period_months INTEGER NOT NULL,
      recipient_pays_savings INTEGER NOT NULL,
      recipient_pays_food INTEGER NOT NULL,
      alert_days_before INTEGER NOT NULL,
      current_member_id TEXT,
      app_lock_enabled INTEGER NOT NULL DEFAULT 0,
      target_member_count INTEGER NOT NULL DEFAULT 14,
      season_name TEXT NOT NULL DEFAULT 'Season 2026',
      season_launched INTEGER NOT NULL DEFAULT 0,
      access_level TEXT NOT NULL DEFAULT 'super_admin',
      active_bureau_member_id TEXT,
      super_admin_member_id TEXT,
      eligible_admin_roles_json TEXT NOT NULL DEFAULT '["president","treasurer","secretary"]',
      cloud_group_id TEXT,
      cloud_invite_code TEXT,
      last_synced_at TEXT,
      sync_revision INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'member',
      rotation_order INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      contribution_type TEXT NOT NULL DEFAULT 'full',
      share_amount_cents INTEGER,
      share_group TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      meeting_date TEXT NOT NULL,
      title TEXT NOT NULL,
      recipient_member_id TEXT,
      expected_savings_per_member_cents INTEGER NOT NULL,
      expected_food_per_member_cents INTEGER NOT NULL,
      recipient_pays_savings INTEGER NOT NULL DEFAULT 1,
      recipient_pays_food INTEGER NOT NULL DEFAULT 0,
      pot_paid_out INTEGER NOT NULL DEFAULT 0,
      pot_paid_out_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (recipient_member_id) REFERENCES members(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS meeting_contributions (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      savings_paid_cents INTEGER NOT NULL DEFAULT 0,
      food_paid_cents INTEGER NOT NULL DEFAULT 0,
      paid_at TEXT,
      note TEXT NOT NULL DEFAULT '',
      split_details_json TEXT NOT NULL DEFAULT '[]',
      UNIQUE(meeting_id, member_id),
      FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS solidarity_contributions (
      id TEXT PRIMARY KEY,
      year INTEGER NOT NULL,
      member_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      paid_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS solidarity_payouts (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      payout_date TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS loans (
      id TEXT PRIMARY KEY,
      member_id TEXT NOT NULL,
      principal_cents INTEGER NOT NULL,
      rate_per_period REAL NOT NULL DEFAULT 0.05,
      period_months INTEGER NOT NULL DEFAULT 2,
      start_date TEXT NOT NULL,
      planned_periods INTEGER NOT NULL DEFAULT 1,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      notification_ids_json TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS loan_repayments (
      id TEXT PRIMARY KEY,
      loan_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      paid_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE CASCADE
    );
  `);

  // Idempotent migration for existing databases created before security columns existed
  const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(settings)');
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has('current_member_id')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN current_member_id TEXT;');
  }
  if (!colNames.has('app_lock_enabled')) {
    await db.execAsync(
      'ALTER TABLE settings ADD COLUMN app_lock_enabled INTEGER NOT NULL DEFAULT 0;'
    );
  }
  if (!colNames.has('target_member_count')) {
    await db.execAsync(
      'ALTER TABLE settings ADD COLUMN target_member_count INTEGER NOT NULL DEFAULT 14;'
    );
  }
  if (!colNames.has('season_name')) {
    await db.execAsync(
      "ALTER TABLE settings ADD COLUMN season_name TEXT NOT NULL DEFAULT 'Season 2026';"
    );
  }
  if (!colNames.has('season_launched')) {
    await db.execAsync(
      'ALTER TABLE settings ADD COLUMN season_launched INTEGER NOT NULL DEFAULT 0;'
    );
  }
  if (!colNames.has('access_level')) {
    await db.execAsync(
      "ALTER TABLE settings ADD COLUMN access_level TEXT NOT NULL DEFAULT 'super_admin';"
    );
    await db.execAsync(
      "UPDATE settings SET access_level = CASE WHEN staff_mode = 1 THEN 'super_admin' ELSE 'member' END WHERE id = 1;"
    );
  }
  if (!colNames.has('active_bureau_member_id')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN active_bureau_member_id TEXT;');
  }
  if (!colNames.has('super_admin_member_id')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN super_admin_member_id TEXT;');
  }
  if (!colNames.has('eligible_admin_roles_json')) {
    await db.execAsync(
      `ALTER TABLE settings ADD COLUMN eligible_admin_roles_json TEXT NOT NULL DEFAULT '["president","treasurer","secretary"]';`
    );
  }
  if (!colNames.has('cloud_group_id')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN cloud_group_id TEXT;');
  }
  if (!colNames.has('cloud_invite_code')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN cloud_invite_code TEXT;');
  }
  if (!colNames.has('last_synced_at')) {
    await db.execAsync('ALTER TABLE settings ADD COLUMN last_synced_at TEXT;');
  }
  if (!colNames.has('sync_revision')) {
    await db.execAsync(
      'ALTER TABLE settings ADD COLUMN sync_revision INTEGER NOT NULL DEFAULT 0;'
    );
  }

  const memberCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(members)');
  const memberColNames = new Set(memberCols.map((c) => c.name));
  if (!memberColNames.has('contribution_type')) {
    await db.execAsync(
      "ALTER TABLE members ADD COLUMN contribution_type TEXT NOT NULL DEFAULT 'full';"
    );
  }
  if (!memberColNames.has('share_amount_cents')) {
    await db.execAsync('ALTER TABLE members ADD COLUMN share_amount_cents INTEGER;');
  }
  if (!memberColNames.has('share_group')) {
    await db.execAsync(
      "ALTER TABLE members ADD COLUMN share_group TEXT NOT NULL DEFAULT '';"
    );
  }

  const mcCols = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(meeting_contributions)'
  );
  const mcColNames = new Set(mcCols.map((c) => c.name));
  if (!mcColNames.has('split_details_json')) {
    await db.execAsync(
      "ALTER TABLE meeting_contributions ADD COLUMN split_details_json TEXT NOT NULL DEFAULT '[]';"
    );
  }

  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM settings WHERE id = 1'
  );
  if (!existing) {
    await db.runAsync(
      `INSERT INTO settings (
        id, group_name, language, staff_mode,
        monthly_savings_cents, food_fee_cents, annual_solidarity_cents,
        loan_rate_per_period, loan_period_months,
        recipient_pays_savings, recipient_pays_food, alert_days_before,
        current_member_id, app_lock_enabled, target_member_count,
        season_name, season_launched,
        access_level, active_bureau_member_id, super_admin_member_id, eligible_admin_roles_json,
        cloud_group_id, cloud_invite_code, last_synced_at, sync_revision
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        DEFAULT_SETTINGS.groupName,
        DEFAULT_SETTINGS.language,
        DEFAULT_SETTINGS.staffMode ? 1 : 0,
        DEFAULT_SETTINGS.monthlySavingsCents,
        DEFAULT_SETTINGS.foodFeeCents,
        DEFAULT_SETTINGS.annualSolidarityCents,
        DEFAULT_SETTINGS.loanRatePerPeriod,
        DEFAULT_SETTINGS.loanPeriodMonths,
        DEFAULT_SETTINGS.recipientPaysSavings ? 1 : 0,
        DEFAULT_SETTINGS.recipientPaysFood ? 1 : 0,
        DEFAULT_SETTINGS.alertDaysBefore,
        DEFAULT_SETTINGS.currentMemberId,
        DEFAULT_SETTINGS.appLockEnabled ? 1 : 0,
        DEFAULT_SETTINGS.targetMemberCount,
        DEFAULT_SETTINGS.seasonName,
        DEFAULT_SETTINGS.seasonLaunched ? 1 : 0,
        DEFAULT_SETTINGS.accessLevel,
        DEFAULT_SETTINGS.activeBureauMemberId,
        DEFAULT_SETTINGS.superAdminMemberId,
        JSON.stringify(DEFAULT_SETTINGS.eligibleAdminRoles),
        DEFAULT_SETTINGS.cloudGroupId,
        DEFAULT_SETTINGS.cloudInviteCode,
        DEFAULT_SETTINGS.lastSyncedAt,
        DEFAULT_SETTINGS.syncRevision,
      ]
    );
  } else {
    await db.runAsync(
      "UPDATE settings SET group_name = ? WHERE id = 1 AND group_name = 'MeetingBook'",
      [DEFAULT_SETTINGS.groupName]
    );
  }
}

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await openEncryptedLedger();
      try {
        await initializeDatabase(db);
        return db;
      } catch {
        await db.closeAsync().catch(() => undefined);
        throw new Error('Impossible de préparer le registre sécurisé. Ne désinstallez pas l’application.');
      }
    })().catch((error: unknown) => {
      dbPromise = null; // Allow a retry after the device is unlocked.
      throw error;
    });
  }
  return dbPromise;
}
