import { describe, expect, it } from 'vitest';
import { buildSampleBackupPayload } from '../src/data/sampleData';
import { validateBackupJson } from '../src/domain/backupValidation';

describe('backupValidation', () => {
  it('accepts a valid MeetingBook backup payload', () => {
    const sample = buildSampleBackupPayload();
    const res = validateBackupJson(JSON.stringify(sample));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.data.members).toHaveLength(14);
      expect(res.payload.data.loans).toHaveLength(2);
    }
  });

  it('rejects malformed JSON and non-MeetingBook files', () => {
    expect(validateBackupJson('not json').ok).toBe(false);
    expect(
      validateBackupJson(JSON.stringify({ app: 'OtherApp', schemaVersion: 1 })).ok
    ).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({ app: 'MeetingBook', schemaVersion: 99, data: {} })
      ).ok
    ).toBe(false);
  });
});
