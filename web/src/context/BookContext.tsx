'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { buildSampleBackupPayload } from '../data/sampleData';
import * as storage from '../data/webStorage';
import type { LedgerSnapshot } from '../data/webStorage';
import { validateBackupJson } from '../domain/backupValidation';
import { randomHex } from '../domain/crypto';
import { calculateLoanSummary, computeLoanDueDate } from '../domain/loanMath';
import { todayIsoDate } from '../domain/money';
import {
  getEligibleBureauMembers,
  getPermissions,
  type Permissions,
} from '../domain/permissions';
import {
  DEFAULT_SETTINGS,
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
import * as cloudSync from '../services/webCloudSync';
import type {
  AccessLevelSyncResult,
  CloudGroupSnapshot,
  SyncStatus,
} from '../services/webCloudSync';

export type UnlockResult = AccessLevelSyncResult;

function createId(prefix: string): string {
  return `${prefix}_${randomHex(8)}`;
}

function normalizeLoans(loans: Loan[], repayments: LoanRepayment[]): Loan[] {
  const repaymentsByLoan = new Map<string, LoanRepayment[]>();
  for (const r of repayments) {
    const list = repaymentsByLoan.get(r.loanId);
    if (list) list.push(r);
    else repaymentsByLoan.set(r.loanId, [r]);
  }
  return loans.map((loan) => ({
    ...loan,
    status: calculateLoanSummary(loan, repaymentsByLoan.get(loan.id) ?? [])
      .isFullyRepaid
      ? 'repaid'
      : 'active',
  }));
}

export interface BookContextValue {
  ready: boolean;
  hasPin: boolean;
  hasSuperPin: boolean;
  cloudConfigured: boolean;
  syncStatus: SyncStatus;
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
  setupSuperAdminPin: (pin: string) => Promise<void>;
  setupBureauPin: (pin: string) => Promise<void>;
  unlockSuperAdminWithPin: (pin: string) => Promise<UnlockResult>;
  unlockBureauAdminWithPin: (
    memberId: string,
    pin: string
  ) => Promise<UnlockResult>;
  lockAdminMode: () => Promise<void>;
  toggleEligibleAdminRole: (role: MemberRole) => Promise<void>;
  assignRoleToMember: (memberId: string, role: MemberRole) => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  saveMember: (
    member: Omit<Member, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ) => Promise<void>;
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
  createCloudSpace: (input: {
    superPin: string;
    bureauPin?: string;
  }) => Promise<string>;
  joinCloudSpace: (inviteCode: string) => Promise<void>;
  rotateCloudInviteCode: () => Promise<string>;
  syncNow: () => Promise<void>;
  disconnectCloudSpace: () => Promise<void>;
}

const BookContext = createContext<BookContextValue | null>(null);

export function BookProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [hasSuperPin, setHasSuperPin] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [ledger, setLedger] = useState<LedgerSnapshot>(storage.createEmptyLedger);

  const cloudConfigured = cloudSync.isCloudConfigured();
  const ledgerRef = useRef<LedgerSnapshot>(ledger);
  ledgerRef.current = ledger;
  const latestRevisionRef = useRef<number>(ledger.settings.syncRevision);
  latestRevisionRef.current = Math.max(
    latestRevisionRef.current,
    ledger.settings.syncRevision
  );
  const isApplyingRemoteRef = useRef(false);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load immediately from IndexedDB on mount — ZERO startup fingerprint/biometric lock
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [stored, pinSet, superSet] = await Promise.all([
          storage.loadLedgerSnapshot(),
          storage.hasBureauPin(),
          storage.hasSuperAdminPin(),
        ]);
        if (cancelled) return;
        const initial = stored ?? storage.createEmptyLedger();
        if (!stored) {
          await storage.saveLedgerSnapshot(initial);
        }
        ledgerRef.current = initial;
        latestRevisionRef.current = initial.settings.syncRevision;
        setLedger(initial);
        setHasPin(pinSet);
        setHasSuperPin(superSet);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toBackupPayload = useCallback((snap: LedgerSnapshot): BackupPayload => {
    return {
      schemaVersion: 1,
      app: 'MeetingBook',
      exportedAt: new Date().toISOString(),
      data: {
        settings: snap.settings,
        members: snap.members,
        meetings: snap.meetings,
        meetingContributions: snap.meetingContributions,
        solidarityContributions: snap.solidarityContributions,
        solidarityPayouts: snap.solidarityPayouts,
        loans: snap.loans,
        loanRepayments: snap.loanRepayments,
      },
    };
  }, []);

  const pushLocalToCloud = useCallback(
    async (pinUpdate?: { newSuperPin?: string; newBureauPin?: string }) => {
      if (!cloudConfigured) return;
      const current = ledgerRef.current;
      const { cloudGroupId, accessLevel } = current.settings;
      if (!cloudGroupId || accessLevel === 'member') return;

      setSyncStatus('syncing');
      try {
        const payload = toBackupPayload(current);
        const activeMember = current.members.find(
          (m) =>
            m.id ===
            (current.settings.activeBureauMemberId ??
              current.settings.currentMemberId)
        );
        const res = await cloudSync.pushCloudGroup({
          groupId: cloudGroupId,
          payload,
          updatedByLabel: activeMember?.fullName ?? accessLevel,
          newSuperPin:
            accessLevel === 'super_admin' ? pinUpdate?.newSuperPin : undefined,
          newBureauPin:
            accessLevel === 'super_admin' ? pinUpdate?.newBureauPin : undefined,
        });
        latestRevisionRef.current = Math.max(
          latestRevisionRef.current,
          res.revision
        );
        setHasSuperPin(res.hasSuperPin);
        setHasPin(res.hasBureauPin);
        const nextSnap: LedgerSnapshot = {
          ...ledgerRef.current,
          settings: {
            ...ledgerRef.current.settings,
            lastSyncedAt: res.updatedAt,
            syncRevision: res.revision,
          },
        };
        ledgerRef.current = nextSnap;
        setLedger(nextSnap);
        await storage.saveLedgerSnapshot(nextSnap);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('offline');
      }
    },
    [cloudConfigured, toBackupPayload]
  );

  const scheduleCloudPush = useCallback(() => {
    if (!cloudConfigured) return;
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
    pushTimerRef.current = setTimeout(() => {
      pushTimerRef.current = null;
      void pushLocalToCloud();
    }, 400);
  }, [cloudConfigured, pushLocalToCloud]);

  useEffect(() => {
    return () => {
      if (pushTimerRef.current) {
        clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
    };
  }, []);

  const commitLedger = useCallback(
    async (
      updater: (prev: LedgerSnapshot) => LedgerSnapshot,
      options?: { push?: boolean }
    ) => {
      const next = updater(ledgerRef.current);
      ledgerRef.current = next;
      setLedger(next);
      await storage.saveLedgerSnapshot(next);
      if (options?.push) {
        scheduleCloudPush();
      }
      return next;
    },
    [scheduleCloudPush]
  );

  const applyRemoteSnapshot = useCallback(
    async (
      snapshot: CloudGroupSnapshot,
      options?: { forceMemberMode?: boolean }
    ) => {
      if (isApplyingRemoteRef.current) return;
      isApplyingRemoteRef.current = true;
      try {
        setHasSuperPin(snapshot.hasSuperPin);
        setHasPin(snapshot.hasBureauPin);

        const currentSettings = ledgerRef.current.settings;
        const nextAccessLevel = options?.forceMemberMode
          ? 'member'
          : currentSettings.accessLevel;
        const nextActiveBureauId = options?.forceMemberMode
          ? null
          : currentSettings.activeBureauMemberId;

        const d = snapshot.payload.data;
        const merged: LedgerSnapshot = {
          settings: {
            ...DEFAULT_SETTINGS,
            ...d.settings,
            language: currentSettings.language,
            currentMemberId: currentSettings.currentMemberId,
            appLockEnabled: false,
            accessLevel: nextAccessLevel,
            staffMode: nextAccessLevel !== 'member',
            activeBureauMemberId: nextActiveBureauId,
            cloudGroupId: snapshot.id,
            cloudInviteCode: snapshot.inviteCode,
            lastSyncedAt: snapshot.updatedAt,
            syncRevision: snapshot.revision,
          },
          members: d.members ?? [],
          meetings: d.meetings ?? [],
          meetingContributions: d.meetingContributions ?? [],
          solidarityContributions: d.solidarityContributions ?? [],
          solidarityPayouts: d.solidarityPayouts ?? [],
          loans: normalizeLoans(d.loans ?? [], d.loanRepayments ?? []),
          loanRepayments: d.loanRepayments ?? [],
        };

        latestRevisionRef.current = snapshot.revision;
        ledgerRef.current = merged;
        setLedger(merged);
        await storage.saveLedgerSnapshot(merged);
        setSyncStatus('synced');
      } finally {
        isApplyingRemoteRef.current = false;
      }
    },
    []
  );

  // Realtime cloud sync subscription when connected
  useEffect(() => {
    const groupId = ledger.settings.cloudGroupId;
    if (!ready || !cloudConfigured || !groupId) return;

    let cancelled = false;
    const pullIfNewer = async () => {
      try {
        setSyncStatus('syncing');
        const snapshot = await cloudSync.pullCloudGroup(groupId);
        if (cancelled) return;
        setHasSuperPin(snapshot.hasSuperPin);
        setHasPin(snapshot.hasBureauPin);
        if (snapshot.revision > latestRevisionRef.current) {
          await applyRemoteSnapshot(snapshot);
        } else {
          setSyncStatus('synced');
        }
      } catch {
        if (!cancelled) setSyncStatus('offline');
      }
    };

    void pullIfNewer();
    const unsubscribe = cloudSync.subscribeToCloudGroup(groupId, (remoteRev) => {
      if (cancelled) return;
      if (remoteRev > latestRevisionRef.current) {
        void pullIfNewer();
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [ready, cloudConfigured, ledger.settings.cloudGroupId, applyRemoteSnapshot]);

  // --- Auth & Bureau Governance Actions ---

  const setupSuperAdminPinAction = useCallback(
    async (pin: string) => {
      const clean = pin.trim();
      await storage.setSuperAdminPin(clean);
      setHasSuperPin(true);
      const next = await commitLedger((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          accessLevel: 'super_admin',
          staffMode: true,
          activeBureauMemberId: null,
        },
      }));
      if (cloudConfigured && next.settings.cloudGroupId) {
        if (pushTimerRef.current) {
          clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        await pushLocalToCloud({ newSuperPin: clean });
      }
    },
    [commitLedger, cloudConfigured, pushLocalToCloud]
  );

  const setupBureauPinAction = useCallback(
    async (pin: string) => {
      const clean = pin.trim();
      await storage.setBureauPin(clean);
      setHasPin(true);
      if (
        cloudConfigured &&
        ledgerRef.current.settings.cloudGroupId &&
        ledgerRef.current.settings.accessLevel === 'super_admin'
      ) {
        if (pushTimerRef.current) {
          clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }
        await pushLocalToCloud({ newBureauPin: clean });
      }
    },
    [cloudConfigured, pushLocalToCloud]
  );

  const unlockSuperAdminWithPinAction = useCallback(
    async (pin: string): Promise<UnlockResult> => {
      const clean = pin.trim();
      if (!storage.isValidPin(clean)) {
        return { ok: false, reason: 'invalid_pin' };
      }

      const current = ledgerRef.current;
      if (cloudConfigured && current.settings.cloudGroupId) {
        let res: AccessLevelSyncResult;
        try {
          res = await cloudSync.syncDeviceAccessLevel({
            groupId: current.settings.cloudGroupId,
            accessLevel: 'super_admin',
            memberId: current.settings.currentMemberId,
            pin: clean,
          });
        } catch {
          return { ok: false, reason: 'offline' };
        }
        if (!res.ok) return res;

        await storage.setSuperAdminPin(clean);
        setHasSuperPin(true);
        await commitLedger((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            accessLevel: 'super_admin',
            staffMode: true,
            activeBureauMemberId: null,
          },
        }));
        return { ok: true };
      }

      const ok = await storage.verifySuperAdminPin(clean);
      if (!ok) {
        return { ok: false, reason: 'invalid_pin' };
      }
      await commitLedger((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          accessLevel: 'super_admin',
          staffMode: true,
          activeBureauMemberId: null,
        },
      }));
      return { ok: true };
    },
    [commitLedger, cloudConfigured]
  );

  const unlockBureauAdminWithPinAction = useCallback(
    async (memberId: string, pin: string): Promise<UnlockResult> => {
      const current = ledgerRef.current;
      const eligible = getEligibleBureauMembers(
        current.members,
        current.settings.eligibleAdminRoles
      );
      if (!eligible.some((m) => m.id === memberId)) {
        return { ok: false, reason: 'not_eligible' };
      }

      const clean = pin.trim();
      if (!storage.isValidPin(clean)) {
        return { ok: false, reason: 'invalid_pin' };
      }

      if (cloudConfigured && current.settings.cloudGroupId) {
        let res: AccessLevelSyncResult;
        try {
          res = await cloudSync.syncDeviceAccessLevel({
            groupId: current.settings.cloudGroupId,
            accessLevel: 'bureau_admin',
            memberId,
            pin: clean,
          });
        } catch {
          return { ok: false, reason: 'offline' };
        }
        if (!res.ok) return res;

        await commitLedger((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            accessLevel: 'bureau_admin',
            staffMode: true,
            activeBureauMemberId: memberId,
          },
        }));
        return { ok: true };
      }

      if (!(await storage.hasBureauPin())) {
        return { ok: false, reason: 'pin_not_configured' };
      }
      const ok = await storage.verifyBureauPin(clean);
      if (!ok) {
        return { ok: false, reason: 'invalid_pin' };
      }
      await commitLedger((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          accessLevel: 'bureau_admin',
          staffMode: true,
          activeBureauMemberId: memberId,
        },
      }));
      return { ok: true };
    },
    [commitLedger, cloudConfigured]
  );

  const lockAdminModeAction = useCallback(async () => {
    const next = await commitLedger((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        accessLevel: 'member',
        staffMode: false,
        activeBureauMemberId: null,
      },
    }));
    if (cloudConfigured && next.settings.cloudGroupId) {
      void cloudSync
        .syncDeviceAccessLevel({
          groupId: next.settings.cloudGroupId,
          accessLevel: 'member',
          memberId: next.settings.currentMemberId,
        })
        .catch(() => {});
    }
  }, [commitLedger, cloudConfigured]);

  const toggleEligibleAdminRoleAction = useCallback(
    async (role: MemberRole) => {
      await commitLedger(
        (prev) => {
          const exists = prev.settings.eligibleAdminRoles.includes(role);
          const nextRoles = exists
            ? prev.settings.eligibleAdminRoles.filter((r) => r !== role)
            : [...prev.settings.eligibleAdminRoles, role];
          return {
            ...prev,
            settings: { ...prev.settings, eligibleAdminRoles: nextRoles },
          };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const assignRoleToMemberAction = useCallback(
    async (memberId: string, role: MemberRole) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === memberId ? { ...m, role } : m
          ),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  // --- Settings & CRUD Actions ---

  const updateSettingsAction = useCallback(
    async (patch: Partial<AppSettings>) => {
      const isSharedRulePatch =
        patch.groupName !== undefined ||
        patch.monthlySavingsCents !== undefined ||
        patch.foodFeeCents !== undefined ||
        patch.annualSolidarityCents !== undefined ||
        patch.loanRatePerPeriod !== undefined ||
        patch.loanPeriodMonths !== undefined ||
        patch.recipientPaysSavings !== undefined ||
        patch.recipientPaysFood !== undefined ||
        patch.alertDaysBefore !== undefined ||
        patch.targetMemberCount !== undefined ||
        patch.seasonName !== undefined ||
        patch.seasonLaunched !== undefined ||
        patch.eligibleAdminRoles !== undefined;

      await commitLedger(
        (prev) => {
          const nextAccess = patch.accessLevel ?? prev.settings.accessLevel;
          return {
            ...prev,
            settings: {
              ...prev.settings,
              ...patch,
              accessLevel: nextAccess,
              staffMode: nextAccess !== 'member',
              appLockEnabled: false,
            },
          };
        },
        { push: isSharedRulePatch }
      );
    },
    [commitLedger]
  );

  const saveMemberAction = useCallback(
    async (
      input: Omit<Member, 'id' | 'createdAt'> & {
        id?: string;
        createdAt?: string;
      }
    ) => {
      const member: Member = {
        id: input.id ?? createId('m'),
        fullName: input.fullName.trim(),
        phone: input.phone.trim(),
        role: input.role,
        rotationOrder: input.rotationOrder,
        isActive: input.isActive,
        contributionType: input.contributionType ?? 'full',
        shareAmountCents: input.shareAmountCents ?? null,
        shareGroup: (input.shareGroup ?? '').trim(),
        createdAt: input.createdAt ?? new Date().toISOString(),
      };
      await commitLedger(
        (prev) => {
          const exists = prev.members.some((m) => m.id === member.id);
          const members = exists
            ? prev.members.map((m) => (m.id === member.id ? member : m))
            : [...prev.members, member];
          members.sort(
            (a, b) =>
              a.rotationOrder - b.rotationOrder ||
              a.fullName.localeCompare(b.fullName)
          );
          return { ...prev, members };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeMemberAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          settings:
            prev.settings.currentMemberId === id
              ? { ...prev.settings, currentMemberId: null }
              : prev.settings,
          members: prev.members.filter((m) => m.id !== id),
          meetingContributions: prev.meetingContributions.filter(
            (c) => c.memberId !== id
          ),
          solidarityContributions: prev.solidarityContributions.filter(
            (c) => c.memberId !== id
          ),
          solidarityPayouts: prev.solidarityPayouts.filter(
            (p) => p.memberId !== id
          ),
          loans: prev.loans.filter((l) => l.memberId !== id),
          loanRepayments: prev.loanRepayments.filter((r) => {
            const loan = prev.loans.find((l) => l.id === r.loanId);
            return loan ? loan.memberId !== id : true;
          }),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const anonymizeMemberAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => {
          const target = prev.members.find((m) => m.id === id);
          const label = `${
            translations[prev.settings.language].common.formerMember
          } #${target?.rotationOrder ?? ''}`.trim();
          return {
            ...prev,
            settings:
              prev.settings.currentMemberId === id
                ? { ...prev.settings, currentMemberId: null }
                : prev.settings,
            members: prev.members.map((m) =>
              m.id === id
                ? { ...m, fullName: label, phone: '', role: 'member', isActive: false }
                : m
            ),
          };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const createMeetingAction = useCallback(
    async (input: {
      title: string;
      meetingDate: string;
      recipientMemberId: string | null;
      notes: string;
    }): Promise<Meeting> => {
      const s = ledgerRef.current.settings;
      if (s.accessLevel === 'member') {
        throw new Error('Admin authentication required');
      }
      const meeting: Meeting = {
        id: createId('mtg'),
        title: input.title.trim(),
        meetingDate: input.meetingDate,
        recipientMemberId: input.recipientMemberId,
        expectedSavingsPerMemberCents: s.monthlySavingsCents,
        expectedFoodPerMemberCents: s.foodFeeCents,
        recipientPaysSavings: s.recipientPaysSavings,
        recipientPaysFood: s.recipientPaysFood,
        potPaidOut: false,
        potPaidOutAt: null,
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      await commitLedger(
        (prev) => ({
          ...prev,
          meetings: [meeting, ...prev.meetings].sort((a, b) =>
            b.meetingDate.localeCompare(a.meetingDate)
          ),
        }),
        { push: true }
      );
      return meeting;
    },
    [commitLedger]
  );

  const updateMeetingAction = useCallback(
    async (meeting: Meeting) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          meetings: prev.meetings
            .map((m) => (m.id === meeting.id ? meeting : m))
            .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate)),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeMeetingAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          meetings: prev.meetings.filter((m) => m.id !== id),
          meetingContributions: prev.meetingContributions.filter(
            (c) => c.meetingId !== id
          ),
        }),
        { push: true }
      );
    },
    [commitLedger]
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
      await commitLedger(
        (prev) => {
          const existing = prev.meetingContributions.find(
            (c) =>
              c.meetingId === input.meetingId && c.memberId === input.memberId
          );
          const hasPayment =
            input.savingsPaidCents > 0 || input.foodPaidCents > 0;
          const resolvedPaidAt =
            input.paidAt !== undefined
              ? input.paidAt
              : hasPayment
                ? (existing?.paidAt ?? todayIsoDate())
                : null;

          const entry: MeetingContribution = {
            id: existing?.id ?? createId('mc'),
            meetingId: input.meetingId,
            memberId: input.memberId,
            savingsPaidCents: input.savingsPaidCents,
            foodPaidCents: input.foodPaidCents,
            paidAt: hasPayment ? resolvedPaidAt : null,
            note: (input.note ?? existing?.note ?? '').trim(),
            splitDetails: input.splitDetails ?? existing?.splitDetails ?? [],
          };

          const meetingContributions = existing
            ? prev.meetingContributions.map((c) =>
                c.id === existing.id ? entry : c
              )
            : [...prev.meetingContributions, entry];

          return { ...prev, meetingContributions };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const addSolidarityPaymentAction = useCallback(
    async (input: {
      year: number;
      memberId: string;
      amountCents: number;
      paidAt: string;
      note: string;
    }) => {
      const entry: SolidarityContribution = {
        id: createId('sc'),
        year: input.year,
        memberId: input.memberId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note.trim(),
      };
      await commitLedger(
        (prev) => ({
          ...prev,
          solidarityContributions: [entry, ...prev.solidarityContributions],
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeSolidarityPaymentAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          solidarityContributions: prev.solidarityContributions.filter(
            (c) => c.id !== id
          ),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const addSolidarityPayoutAction = useCallback(
    async (input: {
      memberId: string;
      amountCents: number;
      payoutDate: string;
      reason: string;
    }) => {
      const entry: SolidarityPayout = {
        id: createId('sp'),
        memberId: input.memberId,
        amountCents: input.amountCents,
        payoutDate: input.payoutDate,
        reason: input.reason.trim(),
        createdAt: new Date().toISOString(),
      };
      await commitLedger(
        (prev) => ({
          ...prev,
          solidarityPayouts: [entry, ...prev.solidarityPayouts],
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeSolidarityPayoutAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          solidarityPayouts: prev.solidarityPayouts.filter((p) => p.id !== id),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  const createLoanAction = useCallback(
    async (input: {
      memberId: string;
      principalCents: number;
      startDate: string;
      plannedPeriods: number;
      notes: string;
    }): Promise<Loan> => {
      const s = ledgerRef.current.settings;
      const dueDate = computeLoanDueDate(
        input.startDate,
        input.plannedPeriods,
        s.loanPeriodMonths
      );
      const loan: Loan = {
        id: createId('loan'),
        memberId: input.memberId,
        principalCents: input.principalCents,
        ratePerPeriod: s.loanRatePerPeriod,
        periodMonths: s.loanPeriodMonths,
        startDate: input.startDate,
        plannedPeriods: input.plannedPeriods,
        dueDate,
        status: 'active',
        notificationIds: [],
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
      };
      await commitLedger(
        (prev) => ({
          ...prev,
          loans: normalizeLoans([loan, ...prev.loans], prev.loanRepayments),
        }),
        { push: true }
      );
      return loan;
    },
    [commitLedger]
  );

  const addLoanRepaymentAction = useCallback(
    async (input: {
      loanId: string;
      amountCents: number;
      paidAt: string;
      note: string;
    }) => {
      const entry: LoanRepayment = {
        id: createId('lr'),
        loanId: input.loanId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note.trim(),
      };
      await commitLedger(
        (prev) => {
          const loanRepayments = [entry, ...prev.loanRepayments];
          return {
            ...prev,
            loanRepayments,
            loans: normalizeLoans(prev.loans, loanRepayments),
          };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeLoanRepaymentAction = useCallback(
    async (id: string) => {
      await commitLedger(
        (prev) => {
          const loanRepayments = prev.loanRepayments.filter((r) => r.id !== id);
          return {
            ...prev,
            loanRepayments,
            loans: normalizeLoans(prev.loans, loanRepayments),
          };
        },
        { push: true }
      );
    },
    [commitLedger]
  );

  const removeLoanAction = useCallback(
    async (loan: Loan) => {
      await commitLedger(
        (prev) => ({
          ...prev,
          loans: prev.loans.filter((l) => l.id !== loan.id),
          loanRepayments: prev.loanRepayments.filter(
            (r) => r.loanId !== loan.id
          ),
        }),
        { push: true }
      );
    },
    [commitLedger]
  );

  // --- Backup, Sample, Reset, and Cloud Sync Actions ---

  const exportBackupAction = useCallback(async (): Promise<BackupPayload> => {
    return toBackupPayload(ledgerRef.current);
  }, [toBackupPayload]);

  const importBackupAction = useCallback(
    async (payload: BackupPayload) => {
      const checked = validateBackupJson(JSON.stringify(payload));
      if (!checked.ok) throw new Error(checked.error);
      const d = checked.payload.data;
      await commitLedger((prev) => ({
        settings: {
          ...DEFAULT_SETTINGS,
          ...d.settings,
          language: prev.settings.language,
          currentMemberId: prev.settings.currentMemberId,
          appLockEnabled: false,
          accessLevel: 'member',
          staffMode: false,
          activeBureauMemberId: null,
        },
        members: d.members,
        meetings: d.meetings,
        meetingContributions: d.meetingContributions,
        solidarityContributions: d.solidarityContributions,
        solidarityPayouts: d.solidarityPayouts,
        loans: normalizeLoans(d.loans, d.loanRepayments),
        loanRepayments: d.loanRepayments,
      }));
    },
    [commitLedger]
  );

  const loadSampleDataAction = useCallback(async () => {
    const sample = buildSampleBackupPayload();
    const d = sample.data;
    await commitLedger(
      (prev) => ({
        settings: {
          ...DEFAULT_SETTINGS,
          ...d.settings,
          language: prev.settings.language,
          accessLevel: prev.settings.accessLevel,
          staffMode: prev.settings.accessLevel !== 'member',
          activeBureauMemberId: prev.settings.activeBureauMemberId,
          superAdminMemberId: prev.settings.superAdminMemberId,
          eligibleAdminRoles: prev.settings.eligibleAdminRoles,
          cloudGroupId: prev.settings.cloudGroupId,
          cloudInviteCode: prev.settings.cloudInviteCode,
          lastSyncedAt: prev.settings.lastSyncedAt,
          syncRevision: prev.settings.syncRevision,
          appLockEnabled: false,
        },
        members: d.members,
        meetings: d.meetings,
        meetingContributions: d.meetingContributions,
        solidarityContributions: d.solidarityContributions,
        solidarityPayouts: d.solidarityPayouts,
        loans: normalizeLoans(d.loans, d.loanRepayments),
        loanRepayments: d.loanRepayments,
      }),
      { push: true }
    );
  }, [commitLedger]);

  const resetAllDataAction = useCallback(async () => {
    await commitLedger(
      (prev) => ({
        settings: prev.settings,
        members: [],
        meetings: [],
        meetingContributions: [],
        solidarityContributions: [],
        solidarityPayouts: [],
        loans: [],
        loanRepayments: [],
      }),
      { push: true }
    );
  }, [commitLedger]);

  const createCloudSpaceAction = useCallback(
    async (input: {
      superPin: string;
      bureauPin?: string;
    }): Promise<string> => {
      const current = ledgerRef.current;
      if (current.settings.accessLevel !== 'super_admin') {
        throw new Error('Super Admin authentication required');
      }
      const cleanSuper = input.superPin.trim();
      if (!storage.isValidPin(cleanSuper)) {
        throw new Error('PIN must be 4 to 12 digits');
      }
      const cleanBureau = input.bureauPin?.trim() || '';
      if (cleanBureau && !storage.isValidPin(cleanBureau)) {
        throw new Error('PIN must be 4 to 12 digits');
      }

      const localHasSuper = await storage.hasSuperAdminPin();
      if (localHasSuper) {
        const matches = await storage.verifySuperAdminPin(cleanSuper);
        if (!matches) {
          throw new Error('Incorrect Super Admin PIN');
        }
      } else {
        await storage.setSuperAdminPin(cleanSuper);
        setHasSuperPin(true);
      }

      if (cleanBureau) {
        await storage.setBureauPin(cleanBureau);
        setHasPin(true);
      }

      setSyncStatus('syncing');
      try {
        const activeMember = current.members.find(
          (m) =>
            m.id ===
            (current.settings.activeBureauMemberId ??
              current.settings.currentMemberId)
        );
        const snapshot = await cloudSync.createCloudGroup({
          groupName: current.settings.groupName,
          payload: toBackupPayload(current),
          superPin: cleanSuper,
          bureauPin: cleanBureau || null,
          updatedByLabel: activeMember?.fullName ?? 'Super Admin',
        });
        latestRevisionRef.current = snapshot.revision;
        setHasSuperPin(snapshot.hasSuperPin);
        setHasPin(snapshot.hasBureauPin);
        await commitLedger((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            cloudGroupId: snapshot.id,
            cloudInviteCode: snapshot.inviteCode,
            lastSyncedAt: snapshot.updatedAt,
            syncRevision: snapshot.revision,
          },
        }));
        setSyncStatus('synced');
        return snapshot.inviteCode;
      } catch (err) {
        setSyncStatus('error');
        throw err;
      }
    },
    [commitLedger, toBackupPayload]
  );

  const rotateCloudInviteCodeAction = useCallback(async (): Promise<string> => {
    const current = ledgerRef.current.settings;
    if (
      !cloudConfigured ||
      !current.cloudGroupId ||
      current.accessLevel !== 'super_admin'
    ) {
      throw new Error('Super Admin access required to rotate invite code');
    }
    setSyncStatus('syncing');
    try {
      const res = await cloudSync.rotateCloudInviteCode(current.cloudGroupId);
      latestRevisionRef.current = Math.max(
        latestRevisionRef.current,
        res.revision
      );
      await commitLedger((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          cloudInviteCode: res.inviteCode,
          lastSyncedAt: res.updatedAt,
          syncRevision: res.revision,
        },
      }));
      setSyncStatus('synced');
      return res.inviteCode;
    } catch (err) {
      setSyncStatus('error');
      throw err;
    }
  }, [cloudConfigured, commitLedger]);

  const joinCloudSpaceAction = useCallback(
    async (inviteCode: string): Promise<void> => {
      setSyncStatus('syncing');
      try {
        const snapshot = await cloudSync.joinCloudGroup(inviteCode);
        await applyRemoteSnapshot(snapshot, { forceMemberMode: true });
      } catch (err) {
        setSyncStatus('error');
        throw err;
      }
    },
    [applyRemoteSnapshot]
  );

  const syncNowAction = useCallback(async (): Promise<void> => {
    const current = ledgerRef.current.settings;
    if (!cloudConfigured || !current.cloudGroupId) return;

    setSyncStatus('syncing');
    try {
      const snapshot = await cloudSync.pullCloudGroup(current.cloudGroupId);
      setHasSuperPin(snapshot.hasSuperPin);
      setHasPin(snapshot.hasBureauPin);
      if (snapshot.revision > latestRevisionRef.current) {
        await applyRemoteSnapshot(snapshot);
      } else if (current.accessLevel !== 'member') {
        await pushLocalToCloud();
      } else {
        await commitLedger((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            lastSyncedAt: new Date().toISOString(),
          },
        }));
        setSyncStatus('synced');
      }
    } catch (err) {
      setSyncStatus('offline');
      throw err;
    }
  }, [cloudConfigured, applyRemoteSnapshot, pushLocalToCloud, commitLedger]);

  const disconnectCloudSpaceAction = useCallback(async (): Promise<void> => {
    latestRevisionRef.current = 0;
    await commitLedger((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        cloudGroupId: null,
        cloudInviteCode: null,
        lastSyncedAt: null,
        syncRevision: 0,
      },
    }));
    setSyncStatus('idle');
  }, [commitLedger]);

  const permissions = useMemo(
    () => getPermissions(ledger.settings.accessLevel),
    [ledger.settings.accessLevel]
  );

  const value = useMemo<BookContextValue>(
    () => ({
      ready,
      hasPin,
      hasSuperPin,
      cloudConfigured,
      syncStatus,
      settings: ledger.settings,
      permissions,
      t: translations[ledger.settings.language],
      members: ledger.members,
      meetings: ledger.meetings,
      meetingContributions: ledger.meetingContributions,
      solidarityContributions: ledger.solidarityContributions,
      solidarityPayouts: ledger.solidarityPayouts,
      loans: ledger.loans,
      loanRepayments: ledger.loanRepayments,
      setupSuperAdminPin: setupSuperAdminPinAction,
      setupBureauPin: setupBureauPinAction,
      unlockSuperAdminWithPin: unlockSuperAdminWithPinAction,
      unlockBureauAdminWithPin: unlockBureauAdminWithPinAction,
      lockAdminMode: lockAdminModeAction,
      toggleEligibleAdminRole: toggleEligibleAdminRoleAction,
      assignRoleToMember: assignRoleToMemberAction,
      updateSettings: updateSettingsAction,
      saveMember: saveMemberAction,
      removeMember: removeMemberAction,
      anonymizeMember: anonymizeMemberAction,
      createMeeting: createMeetingAction,
      updateMeeting: updateMeetingAction,
      removeMeeting: removeMeetingAction,
      saveMeetingContribution: saveMeetingContributionAction,
      addSolidarityPayment: addSolidarityPaymentAction,
      removeSolidarityPayment: removeSolidarityPaymentAction,
      addSolidarityPayout: addSolidarityPayoutAction,
      removeSolidarityPayout: removeSolidarityPayoutAction,
      createLoan: createLoanAction,
      addLoanRepayment: addLoanRepaymentAction,
      removeLoanRepayment: removeLoanRepaymentAction,
      removeLoan: removeLoanAction,
      exportBackup: exportBackupAction,
      importBackup: importBackupAction,
      loadSampleData: loadSampleDataAction,
      resetAllData: resetAllDataAction,
      createCloudSpace: createCloudSpaceAction,
      joinCloudSpace: joinCloudSpaceAction,
      rotateCloudInviteCode: rotateCloudInviteCodeAction,
      syncNow: syncNowAction,
      disconnectCloudSpace: disconnectCloudSpaceAction,
    }),
    [
      ready,
      hasPin,
      hasSuperPin,
      cloudConfigured,
      syncStatus,
      ledger,
      permissions,
      setupSuperAdminPinAction,
      setupBureauPinAction,
      unlockSuperAdminWithPinAction,
      unlockBureauAdminWithPinAction,
      lockAdminModeAction,
      toggleEligibleAdminRoleAction,
      assignRoleToMemberAction,
      updateSettingsAction,
      saveMemberAction,
      removeMemberAction,
      anonymizeMemberAction,
      createMeetingAction,
      updateMeetingAction,
      removeMeetingAction,
      saveMeetingContributionAction,
      addSolidarityPaymentAction,
      removeSolidarityPaymentAction,
      addSolidarityPayoutAction,
      removeSolidarityPayoutAction,
      createLoanAction,
      addLoanRepaymentAction,
      removeLoanRepaymentAction,
      removeLoanAction,
      exportBackupAction,
      importBackupAction,
      loadSampleDataAction,
      resetAllDataAction,
      createCloudSpaceAction,
      joinCloudSpaceAction,
      rotateCloudInviteCodeAction,
      syncNowAction,
      disconnectCloudSpaceAction,
    ]
  );

  return <BookContext.Provider value={value}>{children}</BookContext.Provider>;
}

export function useBook(): BookContextValue {
  const ctx = useContext(BookContext);
  if (!ctx) {
    throw new Error('useBook must be used inside BookProvider');
  }
  return ctx;
}
