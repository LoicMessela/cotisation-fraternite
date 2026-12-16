import { describe, expect, it, vi } from 'vitest';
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

describe('portable settings and ledger consistency', () => {
  it('discards local identity, privileges, sync details and scheduling state on import', () => {
    const payload = buildSampleBackupPayload();
    Object.assign(payload.data.settings, {
      accessLevel: 'super_admin', staffMode: true, appLockEnabled: false,
      activeBureauMemberId: 'm_2', currentMemberId: 'm_3', superAdminMemberId: 'm_1',
      cloudGroupId: 'group', cloudInviteCode: 'code', syncRevision: 7,
    });
    payload.data.loans[0].notificationIds = ['notification'];
    payload.data.loans[0].status = 'repaid';
    const checked = validateBackupJson(JSON.stringify(payload));
    expect(checked.ok && checked.payload.data.settings).toMatchObject({
      accessLevel: 'member', staffMode: false, appLockEnabled: true,
      activeBureauMemberId: null, currentMemberId: null, superAdminMemberId: null,
      cloudGroupId: null, cloudInviteCode: null, syncRevision: 0, eligibleAdminRoles: [],
    });
    expect(checked.ok && checked.payload.data.loans[0]).toMatchObject({ notificationIds: [], status: 'active' });
  });

  it('rejects invalid rows, duplicates, unknown fields, broken references and invalid amounts', () => {
    const { data } = buildSampleBackupPayload();
    const c = data.meetingContributions[0];
    const l = data.loans[0];
    const m = data.members[0];
    const r = data.loanRepayments[0];
    for (const change of [
      { members: [...data.members, m] },
      { members: [...data.members, null] },
      { members: [...data.members.slice(1), { ...m, role: 'unknown' }] },
      { members: [...data.members.slice(1), { ...m, fullName: ' '.repeat(300) }] },
      { meetingContributions: [c, { ...c, id: 'another' }] },
      { meetingContributions: [{ ...c, memberId: 'missing' }] },
      { meetingContributions: [{ ...c, savingsPaidCents: -1 }] },
      { meetingContributions: [{ ...c, splitDetails: [{ name: 'A', amountCents: 2 }] }] },
      { loans: [{ ...l, periodMonths: 0 }] },
      { loans: [{ ...l, dueDate: '2026-02-31' }] },
      { loanRepayments: [{ ...r, loanId: 'missing' }] },
      { loanRepayments: [{ ...r, amountCents: 1.5 }] },
      { loanRepayments: [{ ...r, paidAt: '1900-01-01' }] },
      { settings: { ...data.settings, arbitraryField: 1 } },
      { settings: { ...data.settings, loanRatePerPeriod: 2 } },
    ]) {
      const payload = { ...buildSampleBackupPayload(), data: { ...data, ...change } };
      expect(validateBackupJson(JSON.stringify(payload)).ok).toBe(false);
    }
  });

  it('enforces input bounds and handles escaped text inside legitimate fields', () => {
    expect(validateBackupJson(' '.repeat(4 * 1024 * 1024 + 1)).ok).toBe(false);
    const sample = buildSampleBackupPayload();
    sample.data.meetings[0].notes = 'Text with "quotes" and [braces] ' + '{'.repeat(40);
    expect(validateBackupJson(JSON.stringify(sample)).ok).toBe(true);
  });
});

// Exercise the service boundary without any real files, devices or recipients.
const device = vi.hoisted(() => ({
  pick: vi.fn(), read: vi.fn(), write: vi.fn(), remove: vi.fn(), share: vi.fn(),
  print: vi.fn(), send: vi.fn(), size: 200, directory: 'cache/DocumentPicker',
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: device.pick }));
vi.mock('expo-print', () => ({ printAsync: device.print }));
vi.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: device.share }));
vi.mock('react-native', () => ({ Share: { share: device.send } }));
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class {
    uri: string;
    constructor(parent: string, child: string) { this.uri = parent + '/' + child; }
  },
  File: class {
    exists = true;
    parentDirectory = { uri: device.directory };
    size = device.size;
    text = device.read;
    write = device.write;
    delete = device.remove;
  },
}));

describe('local file and sharing boundaries', () => {
  it('does not read oversized files or import plaintext; only deletes picker copies', async () => {
    const { pickAndValidateBackupFile } = await import('../src/services/exportImport');
    device.pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'mock' }] });
    device.size = 10 * 1024 * 1024;
    expect((await pickAndValidateBackupFile()).status).toBe('error');
    expect(device.read).not.toHaveBeenCalled();
    expect(device.remove).toHaveBeenCalledTimes(1);
    device.size = 100;
    device.read.mockResolvedValue(JSON.stringify(buildSampleBackupPayload()));
    expect((await pickAndValidateBackupFile()).status).toBe('error');
    expect(device.remove).toHaveBeenCalledTimes(2);
    device.directory = 'original';
    expect((await pickAndValidateBackupFile()).status).toBe('error');
    expect(device.remove).toHaveBeenCalledTimes(2);
  });

  it('only writes ciphertext, and cleans up even if sharing fails', async () => {
    const { exportBackupToFile } = await import('../src/services/exportImport');
    device.remove.mockClear();
    device.share.mockRejectedValueOnce(new Error('Cancelled'));
    const sample = buildSampleBackupPayload();
    await expect(exportBackupToFile(sample, '')).rejects.toThrow('passphrase');
    expect(device.write).not.toHaveBeenCalled();
    await expect(exportBackupToFile(sample, 'A long passphrase for tests')).rejects.toThrow('share');
    expect(JSON.parse(device.write.mock.calls[0][0]).version).toBe(2);
    expect(device.remove).toHaveBeenCalledTimes(1);
  }, 30000);

  it('omits sensitive details from native shares and printouts', async () => {
    const service = await import('../src/services/exportImport');
    const data = buildSampleBackupPayload().data;
    const params = { ...data, meeting: data.meetings[1], contributions: data.meetingContributions };
    const text = service.buildMeetingWhatsAppText(params);
    await service.exportMeetingPdf({ ...params, solidarityBalanceCents: 0 });
    const reminder = service.buildLoanReminderMessage({
      loan: data.loans[0], repayments: data.loanRepayments, borrower: data.members[3],
      staffMembers: data.members, settings: data.settings,
    });
    await service.sendWhatsAppMessage(reminder, data.members[3].phone);
    expect(device.send).toHaveBeenCalledWith({ message: reminder });
    expect(reminder).not.toContain('€');
    for (const output of [text, device.print.mock.calls[0][0].html, reminder]) {
      expect(output).not.toContain(data.settings.groupName);
      expect(output).not.toContain(params.meeting.title);
      for (const m of data.members) {
        expect(output).not.toContain(m.fullName);
        expect(output).not.toContain(m.phone);
      }
    }
  });
});
