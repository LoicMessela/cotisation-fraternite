import { z } from 'zod';
import { calculateLoanSummary, computeLoanDueDate } from './loanMath';
import { MAX_AMOUNT_CENTS, todayIsoDate } from './money';
import type { BackupPayload, LoanRepayment } from './types';

export type ValidationResult =
  | { ok: true; payload: BackupPayload }
  | { ok: false; error: string };

export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;
// v1 and v2 both encode binary as hex. Allow for headers and the AEAD tag.
export const MAX_FILE_BYTES = MAX_BACKUP_BYTES * 2 + 1024;

// Reject excessive nesting and object counts *before* allocating the parsed tree.
// JSON.parse remains responsible for syntax; no untrusted reviver is used.
export function parseBoundedJson(raw: string, limit: number): unknown {
  if (typeof raw !== 'string' || raw.length > limit ||
      (raw.length > limit / 3 && new TextEncoder().encode(raw).length > limit)) {
    throw new Error('Backup exceeds the size limit.');
  }
  let quoted = false;
  let depth = 0;
  let separators = 0;
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i];
    if (quoted && char === '\\') i++;
    else if (char === '"') quoted = !quoted;
    else if (!quoted) {
      if (char === '{' || char === '[') depth++;
      if (char === '}' || char === ']') depth--;
      if (char === ',') separators++;
      if (depth > 10 || separators > 150_000) throw new Error('Backup is too complex.');
    }
  }
  return JSON.parse(raw);
}

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/);
const role = z.enum(['member', 'president', 'deputy_president', 'treasurer',
  'deputy_treasurer', 'secretary', 'deputy_secretary', 'auditor']);
const line = z.string().max(256).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/u);
const label = line.refine(s => s.trim().length > 0);
const note = z.string().max(4096).refine(s => !s.includes('\0'));
const date = z.iso.date().refine(d => d >= '1900-01-01' && d <= '2200-12-31');
const timestamp = z.iso.datetime({ offset: true }).max(40);
const cents = z.int().min(0).max(MAX_AMOUNT_CENTS);
const payment = cents.min(1);
const rate = z.number().min(0).max(1);
const periods = z.int().min(1).max(120);

const groupRules = z.object({
  groupName: label, language: z.enum(['en', 'fr']),
  monthlySavingsCents: cents, foodFeeCents: cents, annualSolidarityCents: cents,
  loanRatePerPeriod: rate, loanPeriodMonths: periods,
  recipientPaysSavings: z.boolean(), recipientPaysFood: z.boolean(),
  alertDaysBefore: z.int().min(0).max(365), targetMemberCount: z.int().min(2).max(1000),
  seasonName: line, seasonLaunched: z.boolean(),
});

// Read legacy metadata for compatibility, but never let it govern this device.
const settings = z.strictObject({
  ...groupRules.shape,
  staffMode: z.boolean().optional(),
  accessLevel: z.enum(['member', 'bureau_admin', 'super_admin']).optional(),
  activeBureauMemberId: id.nullish(), superAdminMemberId: id.nullish(),
  eligibleAdminRoles: z.array(role).max(8).optional(), currentMemberId: id.nullish(),
  appLockEnabled: z.boolean().optional(), cloudGroupId: line.nullish(),
  cloudInviteCode: line.nullish(), lastSyncedAt: timestamp.nullish(),
  syncRevision: z.int().nonnegative().optional(),
}).transform(value => ({
  ...groupRules.parse(value),
  accessLevel: 'member' as const, staffMode: false, appLockEnabled: true,
  activeBureauMemberId: null, superAdminMemberId: null, eligibleAdminRoles: [],
  currentMemberId: null, cloudGroupId: null, cloudInviteCode: null,
  lastSyncedAt: null, syncRevision: 0,
}));

// Bound each list before validating elements. Stop at the first invalid record
// rather than allocating a list of potentially thousands of validation errors.
function rows<T extends z.ZodType>(schema: T, max: number) {
  return z.array(z.unknown()).max(max).transform((raw, ctx) => {
    const result: z.output<T>[] = [];
    for (const row of raw) {
      const parsed = schema.safeParse(row);
      if (!parsed.success) {
        ctx.addIssue({ code: 'custom', message: 'Invalid record.' });
        return z.NEVER;
      }
      result.push(parsed.data);
    }
    return result;
  });
}

const backup = z.strictObject({
  app: z.literal('MeetingBook'), schemaVersion: z.literal(1), exportedAt: timestamp,
  data: z.strictObject({
    settings,
    members: rows(z.strictObject({
      id, fullName: label, phone: line.max(48),
      role, rotationOrder: z.int().min(1).max(10000), isActive: z.boolean(),
      contributionType: z.enum(['full', 'split']), shareAmountCents: cents.nullable(),
      shareGroup: line, createdAt: timestamp,
    }), 1000),
    meetings: rows(z.strictObject({
      id, meetingDate: date, title: label, recipientMemberId: id.nullable(),
      expectedSavingsPerMemberCents: cents, expectedFoodPerMemberCents: cents,
      recipientPaysSavings: z.boolean(), recipientPaysFood: z.boolean(),
      potPaidOut: z.boolean(), potPaidOutAt: date.nullable(), notes: note, createdAt: timestamp,
    }), 2400),
    meetingContributions: rows(z.strictObject({
      id, meetingId: id, memberId: id, savingsPaidCents: cents, foodPaidCents: cents,
      paidAt: date.nullable(), note,
      splitDetails: rows(z.strictObject({ name: label, amountCents: cents }), 64),
    }), 15000),
    solidarityContributions: rows(z.strictObject({
      id, year: z.int().min(1900).max(2200), memberId: id, amountCents: payment,
      paidAt: date, note,
    }), 10000),
    solidarityPayouts: rows(z.strictObject({
      id, memberId: id, amountCents: payment, payoutDate: date, reason: note, createdAt: timestamp,
    }), 5000),
    loans: rows(z.strictObject({
      id, memberId: id, principalCents: payment, ratePerPeriod: rate, periodMonths: periods,
      startDate: date, plannedPeriods: periods, dueDate: date, status: z.enum(['active', 'repaid']),
      notificationIds: rows(line, 64).optional().transform((): string[] => []),
      notes: note, createdAt: timestamp,
    }), 500),
    loanRepayments: rows(z.strictObject({
      id, loanId: id, amountCents: payment, paidAt: date, note,
    }), 10000),
  }),
});

function checkRelations(d: BackupPayload['data']): boolean {
  const members = new Set(d.members.map(m => m.id));
  const meetings = new Set(d.meetings.map(m => m.id));
  const loans = new Map(d.loans.map(l => [l.id, l]));
  const payments = new Map<string, LoanRepayment[]>();
  const pairs = new Set<string>();
  const today = todayIsoDate();
  for (const list of [d.members, d.meetings, d.meetingContributions, d.solidarityContributions,
    d.solidarityPayouts, d.loans, d.loanRepayments]) {
    if (new Set(list.map(r => r.id)).size !== list.length) return false;
  }
  for (const m of d.meetings) {
    if (m.recipientMemberId !== null && !members.has(m.recipientMemberId)) return false;
  }
  for (const row of [...d.solidarityContributions, ...d.solidarityPayouts, ...d.loans]) {
    if (!members.has(row.memberId)) return false;
  }
  for (const row of d.meetingContributions) {
    const pair = row.meetingId + ':' + row.memberId;
    if (!members.has(row.memberId) || !meetings.has(row.meetingId) || pairs.has(pair)) return false;
    pairs.add(pair);
    if (row.splitDetails.length &&
        row.splitDetails.reduce((sum, item) => sum + item.amountCents, 0) !== row.savingsPaidCents) return false;
  }
  for (const r of d.loanRepayments) {
    const loan = loans.get(r.loanId);
    if (!loan || r.paidAt < loan.startDate || r.paidAt > today) return false;
    const history = payments.get(r.loanId) ?? [];
    history.push(r);
    payments.set(r.loanId, history);
  }
  for (const l of d.loans) {
    if (computeLoanDueDate(l.startDate, l.plannedPeriods, l.periodMonths) !== l.dueDate) return false;
    const summary = calculateLoanSummary(l, payments.get(l.id) ?? [], today);
    l.status = summary.isFullyRepaid ? 'repaid' : 'active';
  }
  return true;
}

export function validateBackupJson(rawJson: string): ValidationResult {
  try {
    const parsed = backup.safeParse(parseBoundedJson(rawJson, MAX_BACKUP_BYTES));
    if (parsed.success && checkRelations(parsed.data.data)) return { ok: true, payload: parsed.data };
  } catch {
    // Never echo user-controlled input, sensitive names or validation internals.
  }
  return { ok: false, error: 'Invalid, inconsistent or oversized MeetingBook backup.' };
}

export function portableBackup(payload: BackupPayload): BackupPayload {
  const checked = validateBackupJson(JSON.stringify(payload));
  if (!checked.ok) throw new Error(checked.error);
  return checked.payload;
}

// Do not even write placeholder device/authorization fields into new archives.
export function serializeBackup(payload: BackupPayload): string {
  const clean = portableBackup(payload);
  const { settings, loans } = clean.data;
  return JSON.stringify({ ...clean, data: { ...clean.data, settings: groupRules.parse(settings),
    loans: loans.map(l => ({ ...l, notificationIds: undefined })) } });
}
