import { DEFAULT_SETTINGS, type BackupPayload } from './types';

export type ValidationResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates an imported JSON backup string before touching the local SQLite database.
 */
export function validateBackupJson(rawJson: string): ValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON file.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup file root must be a JSON object.' };
  }

  if (parsed.app !== 'MeetingBook') {
    return { ok: false, error: 'This file is not a MeetingBook backup.' };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Unsupported backup version: ${String(parsed.schemaVersion)}.`,
    };
  }

  if (!isRecord(parsed.data)) {
    return { ok: false, error: 'Backup file is missing data section.' };
  }

  const d = parsed.data;
  const requiredArrays = [
    'members',
    'meetings',
    'meetingContributions',
    'solidarityContributions',
    'solidarityPayouts',
    'loans',
    'loanRepayments',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(d[key])) {
      return { ok: false, error: `Backup data.${key} must be an array.` };
    }
  }

  const incomingSettings = isRecord(d.settings) ? d.settings : {};
  const mergedSettings = {
    ...DEFAULT_SETTINGS,
    ...incomingSettings,
  };

  return {
    ok: true,
    payload: {
      schemaVersion: 1,
      app: 'MeetingBook',
      exportedAt:
        typeof parsed.exportedAt === 'string'
          ? parsed.exportedAt
          : new Date().toISOString(),
      data: {
        settings: mergedSettings,
        members: d.members as BackupPayload['data']['members'],
        meetings: d.meetings as BackupPayload['data']['meetings'],
        meetingContributions:
          d.meetingContributions as BackupPayload['data']['meetingContributions'],
        solidarityContributions:
          d.solidarityContributions as BackupPayload['data']['solidarityContributions'],
        solidarityPayouts:
          d.solidarityPayouts as BackupPayload['data']['solidarityPayouts'],
        loans: d.loans as BackupPayload['data']['loans'],
        loanRepayments: d.loanRepayments as BackupPayload['data']['loanRepayments'],
      },
    },
  };
}
