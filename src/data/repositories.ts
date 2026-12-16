import {
  DEFAULT_SETTINGS,
  type AccessLevel,
  type AppSettings,
  type BackupPayload,
  type ContributionType,
  type Language,
  type Loan,
  type LoanRepayment,
  type LoanStatus,
  type Meeting,
  type MeetingContribution,
  type Member,
  type MemberRole,
  type SolidarityContribution,
  type SolidarityPayout,
  type SplitContributor,
} from '../domain/types';
import { getDb } from './database';

// --- Row types ---

interface SettingsRow {
  group_name: string;
  language: string;
  staff_mode: number;
  monthly_savings_cents: number;
  food_fee_cents: number;
  annual_solidarity_cents: number;
  loan_rate_per_period: number;
  loan_period_months: number;
  recipient_pays_savings: number;
  recipient_pays_food: number;
  alert_days_before: number;
  current_member_id: string | null;
  app_lock_enabled: number;
  target_member_count: number;
  season_name: string;
  season_launched: number;
  access_level?: string | null;
  active_bureau_member_id?: string | null;
  super_admin_member_id?: string | null;
  eligible_admin_roles_json?: string | null;
  cloud_group_id?: string | null;
  cloud_invite_code?: string | null;
  last_synced_at?: string | null;
  sync_revision?: number | null;
}

interface MemberRow {
  id: string;
  full_name: string;
  phone: string;
  role: string;
  rotation_order: number;
  is_active: number;
  contribution_type: string;
  share_amount_cents: number | null;
  share_group: string;
  created_at: string;
}

interface MeetingRow {
  id: string;
  meeting_date: string;
  title: string;
  recipient_member_id: string | null;
  expected_savings_per_member_cents: number;
  expected_food_per_member_cents: number;
  recipient_pays_savings: number;
  recipient_pays_food: number;
  pot_paid_out: number;
  pot_paid_out_at: string | null;
  notes: string;
  created_at: string;
}

interface MeetingContributionRow {
  id: string;
  meeting_id: string;
  member_id: string;
  savings_paid_cents: number;
  food_paid_cents: number;
  paid_at: string | null;
  note: string;
  split_details_json: string;
}

interface SolidarityContributionRow {
  id: string;
  year: number;
  member_id: string;
  amount_cents: number;
  paid_at: string;
  note: string;
}

interface SolidarityPayoutRow {
  id: string;
  member_id: string;
  amount_cents: number;
  payout_date: string;
  reason: string;
  created_at: string;
}

interface LoanRow {
  id: string;
  member_id: string;
  principal_cents: number;
  rate_per_period: number;
  period_months: number;
  start_date: string;
  planned_periods: number;
  due_date: string;
  status: string;
  notification_ids_json: string;
  notes: string;
  created_at: string;
}

interface LoanRepaymentRow {
  id: string;
  loan_id: string;
  amount_cents: number;
  paid_at: string;
  note: string;
}

// --- Mappers ---

function parseAccessLevel(raw: string | null | undefined, staffModeFlag: number): AccessLevel {
  if (raw === 'member' || raw === 'bureau_admin' || raw === 'super_admin') {
    return raw;
  }
  return staffModeFlag === 1 ? 'super_admin' : 'member';
}

function parseEligibleAdminRoles(raw: string | null | undefined): MemberRole[] {
  if (!raw) return [...DEFAULT_SETTINGS.eligibleAdminRoles];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x): x is MemberRole => typeof x === 'string');
    }
  } catch {
    // Fall back to default
  }
  return [...DEFAULT_SETTINGS.eligibleAdminRoles];
}

function mapSettings(row: SettingsRow | null): AppSettings {
  if (!row) return { ...DEFAULT_SETTINGS };
  const accessLevel = parseAccessLevel(row.access_level, row.staff_mode);
  return {
    groupName: row.group_name,
    language: row.language === 'fr' ? 'fr' : 'en',
    staffMode: accessLevel !== 'member',
    accessLevel,
    activeBureauMemberId: row.active_bureau_member_id ?? null,
    superAdminMemberId: row.super_admin_member_id ?? null,
    eligibleAdminRoles: parseEligibleAdminRoles(row.eligible_admin_roles_json),
    monthlySavingsCents: row.monthly_savings_cents,
    foodFeeCents: row.food_fee_cents,
    annualSolidarityCents: row.annual_solidarity_cents,
    loanRatePerPeriod: row.loan_rate_per_period,
    loanPeriodMonths: row.loan_period_months,
    recipientPaysSavings: row.recipient_pays_savings === 1,
    recipientPaysFood: row.recipient_pays_food === 1,
    alertDaysBefore: row.alert_days_before,
    currentMemberId: row.current_member_id ?? null,
    appLockEnabled: row.app_lock_enabled === 1,
    targetMemberCount: row.target_member_count ?? DEFAULT_SETTINGS.targetMemberCount,
    seasonName: row.season_name ?? DEFAULT_SETTINGS.seasonName,
    seasonLaunched: row.season_launched === 1,
    cloudGroupId: row.cloud_group_id ?? null,
    cloudInviteCode: row.cloud_invite_code ?? null,
    lastSyncedAt: row.last_synced_at ?? null,
    syncRevision: typeof row.sync_revision === 'number' ? row.sync_revision : 0,
  };
}

function mapMember(row: MemberRow): Member {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role as MemberRole,
    rotationOrder: row.rotation_order,
    isActive: row.is_active === 1,
    contributionType:
      row.contribution_type === 'split' ? 'split' : ('full' as ContributionType),
    shareAmountCents:
      typeof row.share_amount_cents === 'number' ? row.share_amount_cents : null,
    shareGroup: row.share_group ?? '',
    createdAt: row.created_at,
  };
}

function mapMeeting(row: MeetingRow): Meeting {
  return {
    id: row.id,
    meetingDate: row.meeting_date,
    title: row.title,
    recipientMemberId: row.recipient_member_id,
    expectedSavingsPerMemberCents: row.expected_savings_per_member_cents,
    expectedFoodPerMemberCents: row.expected_food_per_member_cents,
    recipientPaysSavings: row.recipient_pays_savings === 1,
    recipientPaysFood: row.recipient_pays_food === 1,
    potPaidOut: row.pot_paid_out === 1,
    potPaidOutAt: row.pot_paid_out_at,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapMeetingContribution(row: MeetingContributionRow): MeetingContribution {
  let splitDetails: SplitContributor[] = [];
  try {
    const parsed = JSON.parse(row.split_details_json || '[]');
    if (Array.isArray(parsed)) {
      splitDetails = parsed.filter(
        (x) => typeof x?.name === 'string' && typeof x?.amountCents === 'number'
      );
    }
  } catch {
    splitDetails = [];
  }
  return {
    id: row.id,
    meetingId: row.meeting_id,
    memberId: row.member_id,
    savingsPaidCents: row.savings_paid_cents,
    foodPaidCents: row.food_paid_cents,
    paidAt: row.paid_at,
    note: row.note,
    splitDetails,
  };
}

function mapSolidarityContribution(
  row: SolidarityContributionRow
): SolidarityContribution {
  return {
    id: row.id,
    year: row.year,
    memberId: row.member_id,
    amountCents: row.amount_cents,
    paidAt: row.paid_at,
    note: row.note,
  };
}

function mapSolidarityPayout(row: SolidarityPayoutRow): SolidarityPayout {
  return {
    id: row.id,
    memberId: row.member_id,
    amountCents: row.amount_cents,
    payoutDate: row.payout_date,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

function mapLoan(row: LoanRow): Loan {
  let notificationIds: string[] = [];
  try {
    const parsed = JSON.parse(row.notification_ids_json);
    if (Array.isArray(parsed)) notificationIds = parsed.map(String);
  } catch {
    notificationIds = [];
  }
  return {
    id: row.id,
    memberId: row.member_id,
    principalCents: row.principal_cents,
    ratePerPeriod: row.rate_per_period,
    periodMonths: row.period_months,
    startDate: row.start_date,
    plannedPeriods: row.planned_periods,
    dueDate: row.due_date,
    status: row.status === 'repaid' ? 'repaid' : ('active' as LoanStatus),
    notificationIds,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function mapLoanRepayment(row: LoanRepaymentRow): LoanRepayment {
  return {
    id: row.id,
    loanId: row.loan_id,
    amountCents: row.amount_cents,
    paidAt: row.paid_at,
    note: row.note,
  };
}

// --- Settings ---

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<SettingsRow>('SELECT * FROM settings WHERE id = 1');
  return mapSettings(row);
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const resolvedAccessLevel: AccessLevel =
    patch.accessLevel !== undefined
      ? patch.accessLevel
      : patch.staffMode !== undefined
        ? patch.staffMode
          ? current.accessLevel === 'member'
            ? 'super_admin'
            : current.accessLevel
          : 'member'
        : current.accessLevel;

  const next: AppSettings = {
    ...current,
    ...patch,
    accessLevel: resolvedAccessLevel,
    staffMode: resolvedAccessLevel !== 'member',
    language: (patch.language ?? current.language) as Language,
    eligibleAdminRoles: patch.eligibleAdminRoles ?? current.eligibleAdminRoles,
  };
  const db = await getDb();
  await db.runAsync(
    `UPDATE settings SET
      group_name = ?,
      language = ?,
      staff_mode = ?,
      monthly_savings_cents = ?,
      food_fee_cents = ?,
      annual_solidarity_cents = ?,
      loan_rate_per_period = ?,
      loan_period_months = ?,
      recipient_pays_savings = ?,
      recipient_pays_food = ?,
      alert_days_before = ?,
      current_member_id = ?,
      app_lock_enabled = ?,
      target_member_count = ?,
      season_name = ?,
      season_launched = ?,
      access_level = ?,
      active_bureau_member_id = ?,
      super_admin_member_id = ?,
      eligible_admin_roles_json = ?,
      cloud_group_id = ?,
      cloud_invite_code = ?,
      last_synced_at = ?,
      sync_revision = ?
     WHERE id = 1`,
    [
      next.groupName,
      next.language,
      next.staffMode ? 1 : 0,
      next.monthlySavingsCents,
      next.foodFeeCents,
      next.annualSolidarityCents,
      next.loanRatePerPeriod,
      next.loanPeriodMonths,
      next.recipientPaysSavings ? 1 : 0,
      next.recipientPaysFood ? 1 : 0,
      next.alertDaysBefore,
      next.currentMemberId,
      next.appLockEnabled ? 1 : 0,
      next.targetMemberCount,
      next.seasonName,
      next.seasonLaunched ? 1 : 0,
      next.accessLevel,
      next.activeBureauMemberId,
      next.superAdminMemberId,
      JSON.stringify(next.eligibleAdminRoles),
      next.cloudGroupId ?? null,
      next.cloudInviteCode ?? null,
      next.lastSyncedAt ?? null,
      next.syncRevision ?? 0,
    ]
  );
  return next;
}

// --- Members ---

export async function listMembers(): Promise<Member[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<MemberRow>(
    'SELECT * FROM members ORDER BY rotation_order ASC, full_name ASC'
  );
  return rows.map(mapMember);
}

export async function upsertMember(member: Member): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO members (
      id, full_name, phone, role, rotation_order, is_active,
      contribution_type, share_amount_cents, share_group, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       full_name = excluded.full_name,
       phone = excluded.phone,
       role = excluded.role,
       rotation_order = excluded.rotation_order,
       is_active = excluded.is_active,
       contribution_type = excluded.contribution_type,
       share_amount_cents = excluded.share_amount_cents,
       share_group = excluded.share_group`,
    [
      member.id,
      member.fullName.trim(),
      member.phone.trim(),
      member.role,
      member.rotationOrder,
      member.isActive ? 1 : 0,
      member.contributionType ?? 'full',
      member.shareAmountCents ?? null,
      (member.shareGroup ?? '').trim(),
      member.createdAt,
    ]
  );
}

export async function deleteMember(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM members WHERE id = ?', [id]);
}

/**
 * Mask direct identifiers in the current ledger while retaining financial totals.
 * Historical backups and free-text notes are not guaranteed anonymous.
 */
export async function anonymizeMember(
  id: string,
  formerLabel: string
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const member = await db.getFirstAsync<{ full_name: string }>(
      'SELECT full_name FROM members WHERE id = ?', [id]);
    if (!member) return;
    const entries = await db.getAllAsync<MeetingContributionRow>(
      'SELECT * FROM meeting_contributions WHERE member_id = ?', [id]);
    for (const entry of entries) {
      const parsed = mapMeetingContribution(entry);
      const splitDetails = parsed.splitDetails.map((part) => ({ ...part, name: formerLabel }));
      await db.runAsync(
        'UPDATE meeting_contributions SET split_details_json = ? WHERE id = ?',
        [JSON.stringify(splitDetails), parsed.id]);
    }
    await db.runAsync(
      `UPDATE members SET full_name = ?, phone = '', share_group = '', role = 'member',
       is_active = 0 WHERE id = ?`,
      [formerLabel, id]);
  });
}

// --- Meetings & Contributions ---

export async function listMeetings(): Promise<Meeting[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<MeetingRow>(
    'SELECT * FROM meetings ORDER BY meeting_date DESC, created_at DESC'
  );
  return rows.map(mapMeeting);
}

export async function getMeeting(id: string): Promise<Meeting | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<MeetingRow>('SELECT * FROM meetings WHERE id = ?', [
    id,
  ]);
  return row ? mapMeeting(row) : null;
}

export async function upsertMeeting(meeting: Meeting): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO meetings (
      id, meeting_date, title, recipient_member_id,
      expected_savings_per_member_cents, expected_food_per_member_cents,
      recipient_pays_savings, recipient_pays_food,
      pot_paid_out, pot_paid_out_at, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      meeting_date = excluded.meeting_date,
      title = excluded.title,
      recipient_member_id = excluded.recipient_member_id,
      expected_savings_per_member_cents = excluded.expected_savings_per_member_cents,
      expected_food_per_member_cents = excluded.expected_food_per_member_cents,
      recipient_pays_savings = excluded.recipient_pays_savings,
      recipient_pays_food = excluded.recipient_pays_food,
      pot_paid_out = excluded.pot_paid_out,
      pot_paid_out_at = excluded.pot_paid_out_at,
      notes = excluded.notes`,
    [
      meeting.id,
      meeting.meetingDate,
      meeting.title.trim(),
      meeting.recipientMemberId,
      meeting.expectedSavingsPerMemberCents,
      meeting.expectedFoodPerMemberCents,
      meeting.recipientPaysSavings ? 1 : 0,
      meeting.recipientPaysFood ? 1 : 0,
      meeting.potPaidOut ? 1 : 0,
      meeting.potPaidOutAt,
      meeting.notes.trim(),
      meeting.createdAt,
    ]
  );
}

export async function deleteMeeting(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM meetings WHERE id = ?', [id]);
}

export async function listMeetingContributions(
  meetingId?: string
): Promise<MeetingContribution[]> {
  const db = await getDb();
  const rows = meetingId
    ? await db.getAllAsync<MeetingContributionRow>(
        'SELECT * FROM meeting_contributions WHERE meeting_id = ?',
        [meetingId]
      )
    : await db.getAllAsync<MeetingContributionRow>(
        'SELECT * FROM meeting_contributions'
      );
  return rows.map(mapMeetingContribution);
}

export async function upsertMeetingContribution(
  c: MeetingContribution
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO meeting_contributions (
      id, meeting_id, member_id, savings_paid_cents, food_paid_cents, paid_at, note, split_details_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(meeting_id, member_id) DO UPDATE SET
      savings_paid_cents = excluded.savings_paid_cents,
      food_paid_cents = excluded.food_paid_cents,
      paid_at = excluded.paid_at,
      note = excluded.note,
      split_details_json = excluded.split_details_json`,
    [
      c.id,
      c.meetingId,
      c.memberId,
      c.savingsPaidCents,
      c.foodPaidCents,
      c.paidAt,
      c.note.trim(),
      JSON.stringify(c.splitDetails ?? []),
    ]
  );
}

// --- Solidarity Pocket ---

export async function listSolidarityContributions(): Promise<SolidarityContribution[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SolidarityContributionRow>(
    'SELECT * FROM solidarity_contributions ORDER BY paid_at DESC'
  );
  return rows.map(mapSolidarityContribution);
}

export async function addSolidarityContribution(
  c: SolidarityContribution
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO solidarity_contributions (id, year, member_id, amount_cents, paid_at, note)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [c.id, c.year, c.memberId, c.amountCents, c.paidAt, c.note.trim()]
  );
}

export async function deleteSolidarityContribution(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM solidarity_contributions WHERE id = ?', [id]);
}

export async function listSolidarityPayouts(): Promise<SolidarityPayout[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SolidarityPayoutRow>(
    'SELECT * FROM solidarity_payouts ORDER BY payout_date DESC, created_at DESC'
  );
  return rows.map(mapSolidarityPayout);
}

export async function addSolidarityPayout(p: SolidarityPayout): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO solidarity_payouts (id, member_id, amount_cents, payout_date, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [p.id, p.memberId, p.amountCents, p.payoutDate, p.reason.trim(), p.createdAt]
  );
}

export async function deleteSolidarityPayout(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM solidarity_payouts WHERE id = ?', [id]);
}

// --- Loans & Repayments ---

export async function listLoans(): Promise<Loan[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<LoanRow>(
    'SELECT * FROM loans ORDER BY status ASC, due_date ASC, created_at DESC'
  );
  return rows.map(mapLoan);
}

export async function getLoan(id: string): Promise<Loan | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<LoanRow>('SELECT * FROM loans WHERE id = ?', [id]);
  return row ? mapLoan(row) : null;
}

export async function upsertLoan(loan: Loan): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO loans (
      id, member_id, principal_cents, rate_per_period, period_months,
      start_date, planned_periods, due_date, status, notification_ids_json, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      member_id = excluded.member_id,
      principal_cents = excluded.principal_cents,
      rate_per_period = excluded.rate_per_period,
      period_months = excluded.period_months,
      start_date = excluded.start_date,
      planned_periods = excluded.planned_periods,
      due_date = excluded.due_date,
      status = excluded.status,
      notification_ids_json = excluded.notification_ids_json,
      notes = excluded.notes`,
    [
      loan.id,
      loan.memberId,
      loan.principalCents,
      loan.ratePerPeriod,
      loan.periodMonths,
      loan.startDate,
      loan.plannedPeriods,
      loan.dueDate,
      loan.status,
      JSON.stringify(loan.notificationIds),
      loan.notes.trim(),
      loan.createdAt,
    ]
  );
}

export async function deleteLoan(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM loans WHERE id = ?', [id]);
}

export async function listLoanRepayments(loanId?: string): Promise<LoanRepayment[]> {
  const db = await getDb();
  const rows = loanId
    ? await db.getAllAsync<LoanRepaymentRow>(
        'SELECT * FROM loan_repayments WHERE loan_id = ? ORDER BY paid_at DESC',
        [loanId]
      )
    : await db.getAllAsync<LoanRepaymentRow>(
        'SELECT * FROM loan_repayments ORDER BY paid_at DESC'
      );
  return rows.map(mapLoanRepayment);
}

export async function addLoanRepayment(r: LoanRepayment): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO loan_repayments (id, loan_id, amount_cents, paid_at, note)
     VALUES (?, ?, ?, ?, ?)`,
    [r.id, r.loanId, r.amountCents, r.paidAt, r.note.trim()]
  );
}

export async function deleteLoanRepayment(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM loan_repayments WHERE id = ?', [id]);
}

// --- Full Backup Export / Import / Reset ---

export async function exportBackupPayload(): Promise<BackupPayload> {
  const [
    settings,
    members,
    meetings,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
  ] = await Promise.all([
    getSettings(),
    listMembers(),
    listMeetings(),
    listMeetingContributions(),
    listSolidarityContributions(),
    listSolidarityPayouts(),
    listLoans(),
    listLoanRepayments(),
  ]);

  return {
    schemaVersion: 1,
    app: 'MeetingBook',
    exportedAt: new Date().toISOString(),
    data: {
      settings,
      members,
      meetings,
      meetingContributions,
      solidarityContributions,
      solidarityPayouts,
      loans,
      loanRepayments,
    },
  };
}

export async function replaceAllDataFromBackup(
  payload: BackupPayload
): Promise<void> {
  const db = await getDb();
  const { data } = payload;

  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM loan_repayments;
      DELETE FROM loans;
      DELETE FROM solidarity_payouts;
      DELETE FROM solidarity_contributions;
      DELETE FROM meeting_contributions;
      DELETE FROM meetings;
      DELETE FROM members;
    `);

    const s = data.settings;
    const backupAccessLevel: AccessLevel =
      s.accessLevel ?? (s.staffMode ? 'super_admin' : 'member');
    const backupEligibleRoles = Array.isArray(s.eligibleAdminRoles)
      ? s.eligibleAdminRoles
      : DEFAULT_SETTINGS.eligibleAdminRoles;

    await db.runAsync(
      `UPDATE settings SET
        group_name = ?, language = ?, staff_mode = ?,
        monthly_savings_cents = ?, food_fee_cents = ?, annual_solidarity_cents = ?,
        loan_rate_per_period = ?, loan_period_months = ?,
        recipient_pays_savings = ?, recipient_pays_food = ?, alert_days_before = ?,
        current_member_id = ?, app_lock_enabled = ?, target_member_count = ?,
        season_name = ?, season_launched = ?,
        access_level = ?, active_bureau_member_id = ?, super_admin_member_id = ?, eligible_admin_roles_json = ?,
        cloud_group_id = ?, cloud_invite_code = ?, last_synced_at = ?, sync_revision = ?
       WHERE id = 1`,
      [
        s.groupName,
        s.language,
        backupAccessLevel !== 'member' ? 1 : 0,
        s.monthlySavingsCents,
        s.foodFeeCents,
        s.annualSolidarityCents,
        s.loanRatePerPeriod,
        s.loanPeriodMonths,
        s.recipientPaysSavings ? 1 : 0,
        s.recipientPaysFood ? 1 : 0,
        s.alertDaysBefore,
        s.currentMemberId ?? null,
        s.appLockEnabled ? 1 : 0,
        s.targetMemberCount ?? DEFAULT_SETTINGS.targetMemberCount,
        s.seasonName ?? DEFAULT_SETTINGS.seasonName,
        s.seasonLaunched ? 1 : 0,
        backupAccessLevel,
        s.activeBureauMemberId ?? null,
        s.superAdminMemberId ?? null,
        JSON.stringify(backupEligibleRoles),
        s.cloudGroupId ?? null,
        s.cloudInviteCode ?? null,
        s.lastSyncedAt ?? null,
        s.syncRevision ?? 0,
      ]
    );

    for (const m of data.members) {
      await db.runAsync(
        `INSERT INTO members (
          id, full_name, phone, role, rotation_order, is_active,
          contribution_type, share_amount_cents, share_group, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          m.fullName,
          m.phone ?? '',
          m.role ?? 'member',
          m.rotationOrder ?? 1,
          m.isActive ? 1 : 0,
          m.contributionType ?? 'full',
          m.shareAmountCents ?? null,
          m.shareGroup ?? '',
          m.createdAt,
        ]
      );
    }

    for (const mtg of data.meetings) {
      await db.runAsync(
        `INSERT INTO meetings (
          id, meeting_date, title, recipient_member_id,
          expected_savings_per_member_cents, expected_food_per_member_cents,
          recipient_pays_savings, recipient_pays_food,
          pot_paid_out, pot_paid_out_at, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mtg.id,
          mtg.meetingDate,
          mtg.title,
          mtg.recipientMemberId ?? null,
          mtg.expectedSavingsPerMemberCents,
          mtg.expectedFoodPerMemberCents,
          mtg.recipientPaysSavings ? 1 : 0,
          mtg.recipientPaysFood ? 1 : 0,
          mtg.potPaidOut ? 1 : 0,
          mtg.potPaidOutAt ?? null,
          mtg.notes ?? '',
          mtg.createdAt,
        ]
      );
    }

    for (const mc of data.meetingContributions) {
      await db.runAsync(
        `INSERT INTO meeting_contributions (
          id, meeting_id, member_id, savings_paid_cents, food_paid_cents, paid_at, note, split_details_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mc.id,
          mc.meetingId,
          mc.memberId,
          mc.savingsPaidCents,
          mc.foodPaidCents,
          mc.paidAt ?? null,
          mc.note ?? '',
          JSON.stringify(mc.splitDetails ?? []),
        ]
      );
    }

    for (const sc of data.solidarityContributions) {
      await db.runAsync(
        `INSERT INTO solidarity_contributions (id, year, member_id, amount_cents, paid_at, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sc.id, sc.year, sc.memberId, sc.amountCents, sc.paidAt, sc.note ?? '']
      );
    }

    for (const sp of data.solidarityPayouts) {
      await db.runAsync(
        `INSERT INTO solidarity_payouts (id, member_id, amount_cents, payout_date, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sp.id, sp.memberId, sp.amountCents, sp.payoutDate, sp.reason ?? '', sp.createdAt]
      );
    }

    for (const l of data.loans) {
      await db.runAsync(
        `INSERT INTO loans (
          id, member_id, principal_cents, rate_per_period, period_months,
          start_date, planned_periods, due_date, status, notification_ids_json, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          l.id,
          l.memberId,
          l.principalCents,
          l.ratePerPeriod,
          l.periodMonths,
          l.startDate,
          l.plannedPeriods,
          l.dueDate,
          l.status,
          '[]',
          l.notes ?? '',
          l.createdAt,
        ]
      );
    }

    for (const r of data.loanRepayments) {
      await db.runAsync(
        `INSERT INTO loan_repayments (id, loan_id, amount_cents, paid_at, note)
         VALUES (?, ?, ?, ?, ?)`,
        [r.id, r.loanId, r.amountCents, r.paidAt, r.note ?? '']
      );
    }
  });
}

export async function resetAllData(): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM loan_repayments;
      DELETE FROM loans;
      DELETE FROM solidarity_payouts;
      DELETE FROM solidarity_contributions;
      DELETE FROM meeting_contributions;
      DELETE FROM meetings;
      DELETE FROM members;
    `);
  });
}

// Outside portable backups: an occupied ledger may never become a first-run
// enrollment simply because a device credential disappeared.
export async function canEnrollLocalOwner(): Promise<boolean> {
  const db = await getDb();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_owner_enrollment (
      id INTEGER PRIMARY KEY CHECK (id = 1)
    );
  `);
  const result = await db.getFirstAsync<{ occupied: number }>(`
    SELECT (
      EXISTS(SELECT 1 FROM local_owner_enrollment) OR
      EXISTS(SELECT 1 FROM members) OR EXISTS(SELECT 1 FROM meetings) OR
      EXISTS(SELECT 1 FROM meeting_contributions) OR EXISTS(SELECT 1 FROM loans) OR
      EXISTS(SELECT 1 FROM loan_repayments) OR EXISTS(SELECT 1 FROM solidarity_contributions) OR
      EXISTS(SELECT 1 FROM solidarity_payouts)
    ) AS occupied
  `);
  return result?.occupied === 0;
}

export async function markLocalOwnerEnrolled(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS local_owner_enrollment (
      id INTEGER PRIMARY KEY CHECK (id = 1)
    );
    INSERT OR IGNORE INTO local_owner_enrollment (id) VALUES (1);
  `);
}
