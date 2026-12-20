import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { createId } from '../data/id';
import * as repo from '../data/repositories';
import { buildSampleBackupPayload } from '../data/sampleData';
import { calculateLoanSummary, computeLoanDueDate } from '../domain/loanMath';
import { todayIsoDate } from '../domain/money';
import { ledgerInput, requireValidInput } from '../domain/ledgerInput';
import {
  getPermissions,
  type Permissions,
} from '../domain/permissions';
import {
  DEFAULT_SETTINGS,
  type AccessLevel,
  type AppSettings,
  type BackupPayload,
  type Loan,
  type LoanRepayment,
  type Meeting,
  type MeetingContribution,
  type Member,
  type MemberRole,
  type SolidarityContribution,
  type SolidarityPayout,
  type SplitContributor,
} from '../domain/types';
import { translations, type TranslationDict } from '../i18n/translations';
import {
  cancelLoanReminders,
  clearLegacyLoanReminders,
  rescheduleAllActiveLoans,
  scheduleLoanReminders,
} from '../services/notifications';
import * as security from '../services/security';
import { validateBackupJson } from '../domain/backupValidation';
import { pickAndValidateBackupFile } from '../services/exportImport';

interface BookContextValue {
  ready: boolean;
  appUnlocked: boolean;
  hasPin: boolean;
  hasSuperPin: boolean;
  ownerEnrollmentAllowed: boolean;
  bookVersion: number;
  pendingEncryptedBackup: string | null;
  selectEncryptedBackup: () => Promise<void>;
  clearPendingBackup: () => void;
  startupError: boolean;
  settings: AppSettings;
  permissions: Permissions;
  t: TranslationDict;
  members: Member[];
  meetings: Meeting[];
  meetingContributions: MeetingContribution[];
  solidarityContributions: SolidarityContribution[];
  solidarityPayouts: SolidarityPayout[];
  loans: Loan[];
  loanRepayments: LoanRepayment[];
  refresh: () => Promise<void>;
  unlockApp: () => Promise<boolean>;
  setupSuperAdminPin: (pin: string) => Promise<void>;
  setupBureauPin: (pin: string) => Promise<void>;
  unlockSuperAdminWithPin: (pin: string) => Promise<boolean>;
  unlockBureauAdminWithPin: (pin: string) => Promise<boolean>;
  lockAdminMode: () => Promise<void>;
  toggleEligibleAdminRole: (role: MemberRole) => Promise<void>;
  assignRoleToMember: (memberId: string, role: MemberRole) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  saveMember: (member: Omit<Member, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => Promise<void>;
  removeMember: (id: string) => Promise<void>;
  anonymizeMember: (id: string) => Promise<void>;
  createMeeting: (input: {
    title: string;
    meetingDate: string;
    recipientMemberId: string | null;
    notes: string;
  }) => Promise<Meeting>;
  updateMeeting: (meeting: Meeting) => Promise<void>;
  removeMeeting: (id: string) => Promise<void>;
  saveMeetingContribution: (input: {
    meetingId: string;
    memberId: string;
    savingsPaidCents: number;
    foodPaidCents: number;
    paidAt?: string | null;
    note?: string;
    splitDetails?: SplitContributor[];
  }) => Promise<void>;
  addSolidarityPayment: (input: {
    year: number;
    memberId: string;
    amountCents: number;
    paidAt: string;
    note: string;
  }) => Promise<void>;
  removeSolidarityPayment: (id: string) => Promise<void>;
  addSolidarityPayout: (input: {
    memberId: string;
    amountCents: number;
    payoutDate: string;
    reason: string;
  }) => Promise<void>;
  removeSolidarityPayout: (id: string) => Promise<void>;
  createLoan: (input: {
    memberId: string;
    principalCents: number;
    startDate: string;
    plannedPeriods: number;
    notes: string;
  }) => Promise<Loan>;
  addLoanRepayment: (input: {
    loanId: string;
    amountCents: number;
    paidAt: string;
    note: string;
  }) => Promise<void>;
  removeLoanRepayment: (id: string, loanId: string) => Promise<void>;
  removeLoan: (loan: Loan) => Promise<void>;
  exportBackup: () => Promise<BackupPayload>;
  importBackup: (payload: BackupPayload) => Promise<void>;
  loadSampleData: () => Promise<void>;
  resetAllData: () => Promise<void>;
}

const BookContext = createContext<BookContextValue | null>(null);

export function BookProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [appUnlocked, setAppUnlocked] = useState(true);
  const [startupError, setStartupError] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [hasSuperPin, setHasSuperPin] = useState(false);
  const [ownerEnrollmentAllowed, setOwnerEnrollmentAllowed] = useState(false);
  const [bookVersion, setBookVersion] = useState(0);
  const [pendingEncryptedBackup, setPendingEncryptedBackup] = useState<string | null>(null);
  const backupPickerBusy = useRef(false);
  const [sessionRole, setSessionRole] = useState<AccessLevel>('member');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [members, setMembers] = useState<Member[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [meetingContributions, setMeetingContributions] = useState<MeetingContribution[]>([]);
  const [solidarityContributions, setSolidarityContributions] = useState<SolidarityContribution[]>([]);
  const [solidarityPayouts, setSolidarityPayouts] = useState<SolidarityPayout[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loanRepayments, setLoanRepayments] = useState<LoanRepayment[]>([]);

  const session = useRef({ unlocked: true, role: 'member' as AccessLevel, expiresAt: 0, epoch: 0 });
  const appLockEnabledRef = useRef(settings.appLockEnabled);
  appLockEnabledRef.current = settings.appLockEnabled;
  const authBusy = useRef(false);
  const enrollmentBusy = useRef(false);
  const background = useRef(false);
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const operations = useRef<Promise<unknown>>(Promise.resolve());
  const serial = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    (...args: A): Promise<R> => {
      const epoch = session.current.epoch;
      const task = operations.current.then(() => {
        if (session.current.epoch !== epoch) throw new Error('Local session changed. Unlock and try again.');
        return fn(...args);
      });
      operations.current = task.catch(() => undefined);
      return task;
    };
  const legacyCleared = useRef(false);
  const credentialsRetired = useRef(false);

  const lockAdminModeAction = useCallback(async () => {
    Object.assign(session.current, { role: 'member', expiresAt: 0, epoch: session.current.epoch + 1 });
    if (expiryTimer.current) clearTimeout(expiryTimer.current);
    setSessionRole('member');
  }, []);

  useEffect(() => {
    void clearLegacyLoanReminders().then(cleared => { legacyCleared.current = cleared; });
    const listener = AppState.addEventListener('change', (state) => {
      background.current = state === 'background';
      if (state === 'background') {
        if (appLockEnabledRef.current) {
          session.current.unlocked = false;
          setAppUnlocked(false);
        }
        void lockAdminModeAction();
      }
    });
    return () => {
      listener.remove();
      if (expiryTimer.current) clearTimeout(expiryTimer.current);
    };
  }, [lockAdminModeAction]);

  const requireAccess = useCallback((ownerOnly = false) => {
    const current = session.current;
    if (!current.unlocked || background.current || current.role === 'member' ||
        Date.now() >= current.expiresAt || (ownerOnly && current.role !== 'super_admin')) {
      throw new Error('Unlock the required local administrator role to continue.');
    }
  }, []);

  const setRole = useCallback((role: AccessLevel) => {
    const limit = 10 * 60 * 1000;
    Object.assign(session.current, { role, expiresAt: Date.now() + limit });
    setSessionRole(role);
    if (expiryTimer.current) clearTimeout(expiryTimer.current);
    expiryTimer.current = setTimeout(() => void lockAdminModeAction(), limit);
  }, [lockAdminModeAction]);

  const refresh = useCallback(async () => {
    if (!session.current.unlocked) return;
    const [s, mem, mtg, mc, sc, sp, ln, lr, pinSet, ownerSet] = await Promise.all([
      repo.getSettings(), repo.listMembers(), repo.listMeetings(),
      repo.listMeetingContributions(), repo.listSolidarityContributions(),
      repo.listSolidarityPayouts(), repo.listLoans(), repo.listLoanRepayments(),
      security.hasBureauPin(), security.hasSuperAdminPin(),
    ]);
    const canEnroll = !ownerSet && !pinSet && await repo.canEnrollLocalOwner();
    if (!session.current.unlocked) return;
    setOwnerEnrollmentAllowed(canEnroll);
    setSettings({
      ...s, currentMemberId: null, activeBureauMemberId: null, superAdminMemberId: null,
      cloudGroupId: null, cloudInviteCode: null, lastSyncedAt: null, syncRevision: 0,
    });
    setMembers(mem);
    setMeetings(mtg);
    setMeetingContributions(mc);
    setSolidarityContributions(sc);
    setSolidarityPayouts(sp);
    setLoans(ln.map(loan => ({
      ...loan,
      status: calculateLoanSummary(loan, lr.filter(r => r.loanId === loan.id)).isFullyRepaid
        ? 'repaid' : 'active',
    })));
    setLoanRepayments(lr);
    setHasPin(pinSet);
    setHasSuperPin(ownerSet);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await repo.getSettings();
        if (cancelled) return;
        if (s.appLockEnabled) {
          session.current.unlocked = false;
          setAppUnlocked(false);
          setSettings((prev) => ({ ...prev, language: s.language, appLockEnabled: true }));
          setReady(true);
          return;
        }
        session.current.unlocked = true;
        await refresh();
        if (!credentialsRetired.current) {
          await security.retireLegacyCredentials();
          credentialsRetired.current = true;
        }
        if (!legacyCleared.current) legacyCleared.current = await clearLegacyLoanReminders();
        if (!cancelled) {
          setAppUnlocked(true);
          setReady(true);
        }
      } catch {
        if (!cancelled) {
          session.current.unlocked = false;
          setStartupError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  const unlockAppAction = useCallback(async (): Promise<boolean> => {
    if (authBusy.current || background.current) return false;
    authBusy.current = true;
    try {
      const ok = await security.authenticateDevice(translations[settings.language].settings.unlockAppTitle);
      if (!ok || background.current) return false;
      const epoch = session.current.epoch;
      session.current.unlocked = true;
      await operations.current;
      await refresh();
      if (!credentialsRetired.current) {
        await security.retireLegacyCredentials();
        credentialsRetired.current = true;
      }
      if (!legacyCleared.current) legacyCleared.current = await clearLegacyLoanReminders();
      if (!session.current.unlocked || session.current.epoch !== epoch) return false;
      setReady(true);
      setAppUnlocked(true);
      return true;
    } catch {
      session.current.unlocked = false;
      setStartupError(true);
      return false;
    } finally {
      authBusy.current = false;
    }
  }, [refresh, settings.language]);

  const setupSuperAdminPinAction = useCallback(async (pin: string) => {
    if (!session.current.unlocked || enrollmentBusy.current || !security.isValidNewPin(pin)) {
      throw new Error('Unlock the device and choose an 8–12 digit PIN.');
    }
    enrollmentBusy.current = true;
    try {
      const epoch = session.current.epoch;
      if (await security.hasSuperAdminPin()) requireAccess(true);
      else if (await security.hasBureauPin() || !(await repo.canEnrollLocalOwner())) {
        throw new Error('Owner enrollment is unavailable for an existing ledger.');
      }
      if (!session.current.unlocked || session.current.epoch !== epoch) {
        throw new Error('Local session changed. Unlock and try again.');
      }
      // Initial enrollment is a deliberate action on the OS-authenticated steward device.
      // No legacy cloud PIN or locally selected identity is trusted.
      await security.setSuperAdminPin(pin);
      await repo.markLocalOwnerEnrolled();
      setOwnerEnrollmentAllowed(false);
      setHasSuperPin(true);
      if (session.current.unlocked && session.current.epoch === epoch) setRole('super_admin');
    } finally {
      enrollmentBusy.current = false;
    }
  }, [requireAccess, setRole]);

  const setupBureauPinAction = useCallback(async (pin: string) => {
    requireAccess(true);
    await security.setBureauPin(pin);
    setHasPin(true);
  }, [requireAccess]);

  const unlockAs = useCallback(async (role: 'super_admin' | 'bureau_admin', pin: string) => {
    const epoch = session.current.epoch;
    if (!session.current.unlocked) return false;
    const ok = role === 'super_admin'
      ? await security.verifySuperAdminPin(pin)
      : await security.verifyBureauPin(pin);
    if (!ok || !session.current.unlocked || session.current.epoch !== epoch ||
        background.current) return false;
    setRole(role);
    return true;
  }, [setRole]);

  const unlockSuperAdminWithPinAction = useCallback(
    (pin: string) => unlockAs('super_admin', pin), [unlockAs]);
  const unlockBureauAdminWithPinAction = useCallback(
    (pin: string) => unlockAs('bureau_admin', pin), [unlockAs]);

  const toggleEligibleAdminRoleAction = useCallback(
    async (role: MemberRole) => {
      requireAccess(true);
      const currentRoles = settings.eligibleAdminRoles;
      const exists = currentRoles.includes(role);
      const nextRoles = exists
        ? currentRoles.filter((r) => r !== role)
        : [...currentRoles, role];
      const next = await repo.updateSettings({ eligibleAdminRoles: nextRoles });
      setSettings(next);
    },
    [requireAccess, settings.eligibleAdminRoles]
  );

  const assignRoleToMemberAction = useCallback(
    async (memberId: string, role: MemberRole) => {
      requireAccess(true);
      const target = members.find((m) => m.id === memberId);
      if (!target) return;
      await repo.upsertMember({ ...target, role });
      await refresh();
    },
    [requireAccess, members, refresh]
  );

  const updateSettingsAction = useCallback(
    async (patch: Partial<AppSettings>) => {
      const localKeys = new Set(['language', 'appLockEnabled']);
      const governanceKeys = new Set([
        'groupName', 'monthlySavingsCents', 'foodFeeCents', 'annualSolidarityCents',
        'loanRatePerPeriod', 'loanPeriodMonths', 'recipientPaysSavings', 'recipientPaysFood',
        'alertDaysBefore', 'targetMemberCount', 'seasonName', 'seasonLaunched',
      ]);
      for (const k of Object.keys(patch)) {
        if (governanceKeys.has(k)) requireAccess(true);
        else if (!localKeys.has(k) || !session.current.unlocked) throw new Error('Settings change unavailable.');
      }
      if (patch.language !== undefined && patch.language !== 'fr' && patch.language !== 'en') {
        throw new Error('Unsupported language.');
      }
      requireValidInput(ledgerInput.governance, patch);
      await repo.updateSettings(patch);
      await refresh();
    },
    [refresh, requireAccess]
  );

  const saveMemberAction = useCallback(
    async (input: Omit<Member, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => {
      requireAccess(true);
      requireValidInput(ledgerInput.member, input);
      const member: Member = {
        id: input.id ?? createId('m'),
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        rotationOrder: input.rotationOrder,
        isActive: input.isActive,
        contributionType: input.contributionType ?? 'full',
        shareAmountCents: input.shareAmountCents ?? null,
        shareGroup: input.shareGroup ?? '',
        createdAt: input.createdAt ?? new Date().toISOString(),
      };
      await repo.upsertMember(member);
      await refresh();
    },
    [requireAccess, refresh]
  );

  const removeMemberAction = useCallback(
    async (id: string) => {
      requireAccess(true);
      await repo.deleteMember(id);
      if (settings.currentMemberId === id) {
        await repo.updateSettings({ currentMemberId: null });
      }
      await refresh();
    },
    [requireAccess, settings.currentMemberId, refresh]
  );

  const anonymizeMemberAction = useCallback(
    async (id: string) => {
      requireAccess(true);
      const target = members.find((m) => m.id === id);
      const label = `${translations[settings.language].common.formerMember} #${
        target?.rotationOrder ?? ''
      }`.trim();
      await repo.anonymizeMember(id, label);
      if (settings.currentMemberId === id) {
        await repo.updateSettings({ currentMemberId: null });
      }
      await refresh();
    },
    [requireAccess, members, settings.language, settings.currentMemberId, refresh]
  );

  const createMeetingAction = useCallback(
    async (input: {
      title: string;
      meetingDate: string;
      recipientMemberId: string | null;
      notes: string;
    }): Promise<Meeting> => {
      requireAccess();
      requireValidInput(ledgerInput.meeting, input);
      const meeting: Meeting = {
        id: createId('mtg'),
        title: input.title,
        meetingDate: input.meetingDate,
        recipientMemberId: input.recipientMemberId,
        expectedSavingsPerMemberCents: settings.monthlySavingsCents,
        expectedFoodPerMemberCents: settings.foodFeeCents,
        recipientPaysSavings: settings.recipientPaysSavings,
        recipientPaysFood: settings.recipientPaysFood,
        potPaidOut: false,
        potPaidOutAt: null,
        notes: input.notes,
        createdAt: new Date().toISOString(),
      };
      await repo.upsertMeeting(meeting);
      await refresh();
        return meeting;
    },
    [requireAccess, settings, refresh]
  );

  const updateMeetingAction = useCallback(
    async (meeting: Meeting) => {
      requireAccess();
      const prior = meetings.find(m => m.id === meeting.id);
      if (!prior) throw new Error('Meeting not found.');
      requireValidInput(ledgerInput.potDate, meeting.potPaidOutAt);
      await repo.upsertMeeting({
        ...prior, potPaidOut: meeting.potPaidOut, potPaidOutAt: meeting.potPaidOutAt,
      });
      await refresh();
    },
    [requireAccess, refresh, meetings]
  );

  const removeMeetingAction = useCallback(
    async (id: string) => {
      requireAccess(true);
      await repo.deleteMeeting(id);
      await refresh();
    },
    [requireAccess, refresh]
  );

  const saveMeetingContributionAction = useCallback(
    async (input: {
      meetingId: string;
      memberId: string;
      savingsPaidCents: number;
      foodPaidCents: number;
      paidAt?: string | null;
      note?: string;
      splitDetails?: SplitContributor[];
    }) => {
      requireAccess();
      requireValidInput(ledgerInput.contribution, input);
      const existing = meetingContributions.find(
        (c) => c.meetingId === input.meetingId && c.memberId === input.memberId
      );
      const hasPayment = input.savingsPaidCents > 0 || input.foodPaidCents > 0;
      const resolvedPaidAt =
        input.paidAt !== undefined
          ? input.paidAt
          : hasPayment
          ? existing?.paidAt ?? todayIsoDate()
          : null;

      await repo.upsertMeetingContribution({
        id: existing?.id ?? createId('mc'),
        meetingId: input.meetingId,
        memberId: input.memberId,
        savingsPaidCents: input.savingsPaidCents,
        foodPaidCents: input.foodPaidCents,
        paidAt: hasPayment ? resolvedPaidAt : null,
        note: input.note ?? existing?.note ?? '',
        splitDetails: input.splitDetails ?? (existing?.savingsPaidCents === input.savingsPaidCents ? existing.splitDetails : []),
      });
      await refresh();
    },
    [requireAccess, meetingContributions, refresh]
  );

  const addSolidarityPaymentAction = useCallback(
    async (input: {
      year: number;
      memberId: string;
      amountCents: number;
      paidAt: string;
      note: string;
    }) => {
      requireAccess();
      requireValidInput(ledgerInput.solidarityPayment, input);
      await repo.addSolidarityContribution({
        id: createId('sc'),
        year: input.year,
        memberId: input.memberId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note,
      });
      await refresh();
    },
    [requireAccess, refresh]
  );

  const removeSolidarityPaymentAction = useCallback(
    async (id: string) => {
      requireAccess(true);
      await repo.deleteSolidarityContribution(id);
      await refresh();
    },
    [requireAccess, refresh]
  );

  const addSolidarityPayoutAction = useCallback(
    async (input: {
      memberId: string;
      amountCents: number;
      payoutDate: string;
      reason: string;
    }) => {
      requireAccess();
      requireValidInput(ledgerInput.solidarityPayout, input);
      await repo.addSolidarityPayout({
        id: createId('sp'),
        memberId: input.memberId,
        amountCents: input.amountCents,
        payoutDate: input.payoutDate,
        reason: input.reason,
        createdAt: new Date().toISOString(),
      });
      await refresh();
    },
    [requireAccess, refresh]
  );

  const removeSolidarityPayoutAction = useCallback(
    async (id: string) => {
      requireAccess(true);
      await repo.deleteSolidarityPayout(id);
      await refresh();
    },
    [requireAccess, refresh]
  );

  const createLoanAction = useCallback(
    async (input: {
      memberId: string;
      principalCents: number;
      startDate: string;
      plannedPeriods: number;
      notes: string;
    }): Promise<Loan> => {
      requireAccess();
      requireValidInput(ledgerInput.loan, input);
      const dueDate = computeLoanDueDate(
        input.startDate,
        input.plannedPeriods,
        settings.loanPeriodMonths
      );
      const loan: Loan = {
        id: createId('loan'),
        memberId: input.memberId,
        principalCents: input.principalCents,
        ratePerPeriod: settings.loanRatePerPeriod,
        periodMonths: settings.loanPeriodMonths,
        startDate: input.startDate,
        plannedPeriods: input.plannedPeriods,
        dueDate,
        status: 'active',
        notificationIds: [],
        notes: input.notes,
        createdAt: new Date().toISOString(),
      };
      loan.notificationIds = await scheduleLoanReminders(
        loan, [], settings.language, settings.alertDaysBefore, true
      );
      await repo.upsertLoan(loan);
      await refresh();
        return loan;
    },
    [requireAccess, members, settings, refresh]
  );

  const syncLoanStatusAndAlerts = useCallback(
    async (loanId: string) => {
      const loan = await repo.getLoan(loanId);
      if (!loan) return;
      const reps = await repo.listLoanRepayments(loanId);
      const summary = calculateLoanSummary(loan, reps);
      await cancelLoanReminders(loan.notificationIds);

      if (summary.isFullyRepaid) {
        await repo.upsertLoan({
          ...loan,
          status: 'repaid',
          notificationIds: [],
        });
      } else {
        const nextIds = await scheduleLoanReminders(
          { ...loan, status: 'active' }, reps, settings.language, settings.alertDaysBefore, true
        );
        await repo.upsertLoan({
          ...loan,
          status: 'active',
          notificationIds: nextIds,
        });
      }
    },
    [members, settings]
  );

  const addLoanRepaymentAction = useCallback(
    async (input: {
      loanId: string;
      amountCents: number;
      paidAt: string;
      note: string;
    }) => {
      requireAccess();
      requireValidInput(ledgerInput.repayment, input);
      const loan = loans.find(l => l.id === input.loanId);
      if (!loan || input.paidAt < loan.startDate || input.paidAt > todayIsoDate()) {
        throw new Error('Choose a valid repayment date.');
      }
      await repo.addLoanRepayment({
        id: createId('lr'),
        loanId: input.loanId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note,
      });
      await syncLoanStatusAndAlerts(input.loanId);
      await refresh();
    },
    [requireAccess, syncLoanStatusAndAlerts, refresh, loans]
  );

  const removeLoanRepaymentAction = useCallback(
    async (id: string, loanId: string) => {
      requireAccess(true);
      if (!loanRepayments.some(r => r.id === id && r.loanId === loanId)) throw new Error('Repayment not found.');
      await repo.deleteLoanRepayment(id);
      await syncLoanStatusAndAlerts(loanId);
      await refresh();
    },
    [requireAccess, syncLoanStatusAndAlerts, refresh, loanRepayments]
  );

  const removeLoanAction = useCallback(
    async (loan: Loan) => {
      requireAccess(true);
      await cancelLoanReminders(loan.notificationIds);
      await repo.deleteLoan(loan.id);
      await refresh();
    },
    [requireAccess, refresh]
  );

  const exportBackupAction = useCallback(async () => {
    requireAccess(false);
    return repo.exportBackupPayload();
  }, [requireAccess]);

  const selectEncryptedBackup = useCallback(async () => {
    if (backupPickerBusy.current) return;
    backupPickerBusy.current = true;
    try {
      const result = await pickAndValidateBackupFile();
      if (result.status === 'error') throw new Error(result.message);
      if (result.status === 'encrypted') setPendingEncryptedBackup(result.rawJson);
    } finally {
      backupPickerBusy.current = false;
    }
  }, []);

  const importBackupAction = useCallback(async (payload: BackupPayload) => {
    const checked = validateBackupJson(JSON.stringify(payload));
    if (!checked.ok) throw new Error(checked.error);
    const sanitized: BackupPayload = {
      ...checked.payload,
      data: {
        ...checked.payload.data,
        settings: {
          ...checked.payload.data.settings,
          accessLevel: 'member',
          staffMode: false,
          activeBureauMemberId: null,
        },
      },
    };
    await security.revokeBureauPin();
    setHasPin(false);
    await repo.replaceAllDataFromBackup(sanitized);
    setPendingEncryptedBackup(null);
    await rescheduleAllActiveLoans(
      sanitized.data.loans, sanitized.data.loanRepayments,
      sanitized.data.settings.language, sanitized.data.settings.alertDaysBefore,
      async (loan, ids) => { await repo.upsertLoan({ ...loan, notificationIds: ids }); }, true
    );
    await refresh();
    setBookVersion(value => value + 1);
  }, [refresh]);

  const loadSampleDataAction = useCallback(async () => {
    requireAccess(true);
    const sample = buildSampleBackupPayload();
    sample.data.settings.language = settings.language;
    sample.data.settings.accessLevel = 'member';
    sample.data.settings.staffMode = false;
    sample.data.settings.appLockEnabled = settings.appLockEnabled;
    await security.revokeBureauPin();
    setHasPin(false);
    await repo.replaceAllDataFromBackup(sample);
    await rescheduleAllActiveLoans([], [], settings.language, 7, async () => {}, false);
    await refresh();
    setBookVersion(value => value + 1);
  }, [settings.language, refresh, requireAccess]);

  const resetAllDataAction = useCallback(async () => {
    requireAccess(true);
    for (const l of loans) {
      await cancelLoanReminders(l.notificationIds);
    }
    await security.revokeBureauPin();
    setHasPin(false);
    await repo.resetAllData();
    await refresh();
    setBookVersion(value => value + 1);
  }, [loans, refresh, requireAccess]);

  const permissions = useMemo(
    () => getPermissions(sessionRole),
    [sessionRole]
  );

  const value: BookContextValue = {
    ready,
    appUnlocked,
    hasPin,
    hasSuperPin,
    ownerEnrollmentAllowed,
    bookVersion,
    pendingEncryptedBackup: permissions.isSuperAdmin ? pendingEncryptedBackup : null,
    selectEncryptedBackup,
    clearPendingBackup: () => setPendingEncryptedBackup(null),
    startupError,
    settings: { ...(permissions.isAnyAdmin ? settings : { ...DEFAULT_SETTINGS, language: settings.language }), accessLevel: sessionRole, staffMode: sessionRole !== 'member', appLockEnabled: true },
    permissions,
    t: translations[settings.language],
    members: permissions.isAnyAdmin ? members : [],
    meetings: permissions.isAnyAdmin ? meetings : [],
    meetingContributions: permissions.isAnyAdmin ? meetingContributions : [],
    solidarityContributions: permissions.isAnyAdmin ? solidarityContributions : [],
    solidarityPayouts: permissions.isAnyAdmin ? solidarityPayouts : [],
    loans: permissions.isAnyAdmin ? loans : [],
    loanRepayments: permissions.isAnyAdmin ? loanRepayments : [],
    refresh: serial(refresh),
    unlockApp: unlockAppAction,
    setupSuperAdminPin: serial(setupSuperAdminPinAction),
    setupBureauPin: serial(setupBureauPinAction),
    unlockSuperAdminWithPin: unlockSuperAdminWithPinAction,
    unlockBureauAdminWithPin: unlockBureauAdminWithPinAction,
    lockAdminMode: lockAdminModeAction,
    toggleEligibleAdminRole: serial(toggleEligibleAdminRoleAction),
    assignRoleToMember: serial(assignRoleToMemberAction),
    updateSettings: serial(updateSettingsAction),
    saveMember: serial(saveMemberAction),
    removeMember: serial(removeMemberAction),
    anonymizeMember: serial(anonymizeMemberAction),
    createMeeting: serial(createMeetingAction),
    updateMeeting: serial(updateMeetingAction),
    removeMeeting: serial(removeMeetingAction),
    saveMeetingContribution: serial(saveMeetingContributionAction),
    addSolidarityPayment: serial(addSolidarityPaymentAction),
    removeSolidarityPayment: serial(removeSolidarityPaymentAction),
    addSolidarityPayout: serial(addSolidarityPayoutAction),
    removeSolidarityPayout: serial(removeSolidarityPayoutAction),
    createLoan: serial(createLoanAction),
    addLoanRepayment: serial(addLoanRepaymentAction),
    removeLoanRepayment: serial(removeLoanRepaymentAction),
    removeLoan: serial(removeLoanAction),
    exportBackup: serial(exportBackupAction),
    importBackup: serial(importBackupAction),
    loadSampleData: serial(loadSampleDataAction),
    resetAllData: serial(resetAllDataAction),
  };

  return <BookContext.Provider value={value}>{children}</BookContext.Provider>;
}

export function useBook(): BookContextValue {
  const ctx = useContext(BookContext);
  if (!ctx) {
    throw new Error('useBook must be used inside BookProvider');
  }
  return ctx;
}
