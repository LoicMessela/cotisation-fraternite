import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createId } from '../data/id';
import * as repo from '../data/repositories';
import { buildSampleBackupPayload } from '../data/sampleData';
import { calculateLoanSummary, computeLoanDueDate } from '../domain/loanMath';
import { todayIsoDate } from '../domain/money';
import {
  getEligibleBureauMembers,
  getPermissions,
  isBureauRole,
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
import * as cloudSync from '../services/cloudSync';
import type { CloudGroupSnapshot, SyncStatus } from '../services/cloudSync';
import {
  cancelLoanReminders,
  rescheduleAllActiveLoans,
  scheduleLoanReminders,
} from '../services/notifications';
import * as security from '../services/security';
import { isCloudConfigured } from '../services/supabase';

interface BookContextValue {
  ready: boolean;
  appUnlocked: boolean;
  hasPin: boolean;
  hasSuperPin: boolean;
  biometricsAvailable: boolean;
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
  refresh: () => Promise<void>;
  unlockApp: () => Promise<boolean>;
  setupSuperAdminPin: (pin: string) => Promise<void>;
  setupBureauPin: (pin: string) => Promise<void>;
  unlockSuperAdminWithPin: (pin: string) => Promise<boolean>;
  unlockSuperAdminWithBiometrics: () => Promise<boolean>;
  unlockBureauAdminWithPin: (memberId: string, pin: string) => Promise<boolean>;
  unlockAdminWithPin: (pin: string) => Promise<boolean>;
  unlockAdminWithBiometrics: () => Promise<boolean>;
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
  createCloudSpace: () => Promise<string>;
  joinCloudSpace: (inviteCode: string) => Promise<void>;
  syncNow: () => Promise<void>;
  disconnectCloudSpace: () => Promise<void>;
  loadSampleData: () => Promise<void>;
  resetAllData: () => Promise<void>;
}

const BookContext = createContext<BookContextValue | null>(null);

export function BookProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [appUnlocked, setAppUnlocked] = useState(true);
  const [hasPin, setHasPin] = useState(false);
  const [hasSuperPin, setHasSuperPin] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [members, setMembers] = useState<Member[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [meetingContributions, setMeetingContributions] = useState<MeetingContribution[]>([]);
  const [solidarityContributions, setSolidarityContributions] = useState<SolidarityContribution[]>([]);
  const [solidarityPayouts, setSolidarityPayouts] = useState<SolidarityPayout[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loanRepayments, setLoanRepayments] = useState<LoanRepayment[]>([]);

  const cloudConfigured = isCloudConfigured();
  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const membersRef = useRef<Member[]>(members);
  membersRef.current = members;
  const latestRevisionRef = useRef<number>(settings.syncRevision);
  latestRevisionRef.current = Math.max(latestRevisionRef.current, settings.syncRevision);
  const isApplyingRemoteRef = useRef<boolean>(false);

  const refresh = useCallback(async () => {
    const [s, mem, mtg, mc, sc, sp, ln, lr, pinSet, superPinSet, bioOk] = await Promise.all([
      repo.getSettings(),
      repo.listMembers(),
      repo.listMeetings(),
      repo.listMeetingContributions(),
      repo.listSolidarityContributions(),
      repo.listSolidarityPayouts(),
      repo.listLoans(),
      repo.listLoanRepayments(),
      security.hasBureauPin(),
      security.hasSuperAdminPin(),
      security.canUseBiometrics(),
    ]);
    setSettings(s);
    setMembers(mem);
    setMeetings(mtg);
    setMeetingContributions(mc);
    setSolidarityContributions(sc);
    setSolidarityPayouts(sp);
    setLoans(ln);
    setLoanRepayments(lr);
    setHasPin(pinSet);
    setHasSuperPin(superPinSet);
    setBiometricsAvailable(bioOk);
    if (!ready) {
      setAppUnlocked(!s.appLockEnabled);
    }
    setReady(true);
  }, [ready]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyRemoteSnapshot = useCallback(
    async (
      snapshot: CloudGroupSnapshot,
      options?: { forceMemberMode?: boolean }
    ) => {
      if (isApplyingRemoteRef.current) return;
      isApplyingRemoteRef.current = true;
      try {
        await security.importPinMaterial(snapshot.pinMaterial);
        const current = settingsRef.current;
        const nextAccessLevel = options?.forceMemberMode
          ? 'member'
          : current.accessLevel;
        const nextActiveBureauId = options?.forceMemberMode
          ? null
          : current.activeBureauMemberId;

        const mergedPayload: BackupPayload = {
          ...snapshot.payload,
          data: {
            ...snapshot.payload.data,
            settings: {
              ...DEFAULT_SETTINGS,
              ...snapshot.payload.data.settings,
              language: current.language,
              currentMemberId: current.currentMemberId,
              appLockEnabled: current.appLockEnabled,
              accessLevel: nextAccessLevel,
              staffMode: nextAccessLevel !== 'member',
              activeBureauMemberId: nextActiveBureauId,
              cloudGroupId: snapshot.id,
              cloudInviteCode: snapshot.inviteCode,
              lastSyncedAt: snapshot.updatedAt,
              syncRevision: snapshot.revision,
            },
          },
        };

        await repo.replaceAllDataFromBackup(mergedPayload);
        latestRevisionRef.current = snapshot.revision;

        await rescheduleAllActiveLoans(
          mergedPayload.data.loans,
          mergedPayload.data.loanRepayments,
          mergedPayload.data.members,
          mergedPayload.data.settings.language,
          mergedPayload.data.settings.alertDaysBefore,
          async (loan, ids) => {
            await repo.upsertLoan({ ...loan, notificationIds: ids });
          },
          {
            staffMode: mergedPayload.data.settings.staffMode,
            currentMemberId: mergedPayload.data.settings.currentMemberId,
          }
        );

        await refresh();
        setSyncStatus('synced');
      } finally {
        isApplyingRemoteRef.current = false;
      }
    },
    [refresh]
  );

  const pushLocalToCloud = useCallback(async (includePins = false) => {
    if (!cloudConfigured) return;
    const current = settingsRef.current;
    if (!current.cloudGroupId || current.accessLevel === 'member') return;

    setSyncStatus('syncing');
    try {
      const payload = await repo.exportBackupPayload();
      const pinMaterial =
        includePins && current.accessLevel === 'super_admin'
          ? await security.exportPinMaterial()
          : undefined;
      const activeMember = membersRef.current.find(
        (m) => m.id === (current.activeBureauMemberId ?? current.currentMemberId)
      );
      const updatedByLabel = activeMember?.fullName ?? current.accessLevel;

      const res = await cloudSync.pushCloudGroup({
        groupId: current.cloudGroupId,
        payload,
        updatedByLabel,
        pinMaterial,
      });

      latestRevisionRef.current = Math.max(latestRevisionRef.current, res.revision);
      const updated = await repo.updateSettings({
        lastSyncedAt: res.updatedAt,
        syncRevision: res.revision,
      });
      setSettings(updated);
      setSyncStatus('synced');
    } catch {
      setSyncStatus('offline');
    }
  }, [cloudConfigured]);

  // Realtime subscription + initial pull when connected to a cloud group
  useEffect(() => {
    if (!ready || !cloudConfigured || !settings.cloudGroupId) {
      return;
    }

    const groupId = settings.cloudGroupId;
    let cancelled = false;

    const pullIfNewer = async () => {
      try {
        setSyncStatus('syncing');
        const snapshot = await cloudSync.pullCloudGroup(groupId);
        if (cancelled) return;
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
  }, [ready, cloudConfigured, settings.cloudGroupId, applyRemoteSnapshot]);

  const unlockAppAction = useCallback(async (): Promise<boolean> => {
    const ok = await security.authenticateDevice(
      translations[settings.language].settings.unlockAppTitle
    );
    if (ok) setAppUnlocked(true);
    return ok;
  }, [settings.language]);

  const setupSuperAdminPinAction = useCallback(async (pin: string) => {
    await security.setSuperAdminPin(pin);
    setHasSuperPin(true);
    const next = await repo.updateSettings({
      accessLevel: 'super_admin',
      staffMode: true,
      activeBureauMemberId: null,
    });
    setSettings(next);
    void pushLocalToCloud(true);
  }, [pushLocalToCloud]);

  const setupBureauPinAction = useCallback(async (pin: string) => {
    await security.setBureauPin(pin);
    setHasPin(true);
    void pushLocalToCloud(true);
  }, [pushLocalToCloud]);

  const unlockSuperAdminWithPinAction = useCallback(async (pin: string): Promise<boolean> => {
    const ok = await security.verifySuperAdminPin(pin);
    if (ok) {
      const next = await repo.updateSettings({
        accessLevel: 'super_admin',
        staffMode: true,
        activeBureauMemberId: null,
      });
      setSettings(next);
      if (cloudConfigured && next.cloudGroupId) {
        const pins = await security.exportPinMaterial();
        void cloudSync
          .syncDeviceAccessLevel({
            groupId: next.cloudGroupId,
            accessLevel: 'super_admin',
            memberId: next.currentMemberId,
            pinHash: pins.superAdminPinHash,
          })
          .catch(() => {});
      }
    }
    return ok;
  }, [cloudConfigured]);

  const unlockSuperAdminWithBiometricsAction = useCallback(async (): Promise<boolean> => {
    const ok = await security.authenticateDevice(
      translations[settings.language].bureau.unlockSuperAdmin
    );
    if (ok) {
      const next = await repo.updateSettings({
        accessLevel: 'super_admin',
        staffMode: true,
        activeBureauMemberId: null,
      });
      setSettings(next);
      if (cloudConfigured && next.cloudGroupId) {
        const pins = await security.exportPinMaterial();
        void cloudSync
          .syncDeviceAccessLevel({
            groupId: next.cloudGroupId,
            accessLevel: 'super_admin',
            memberId: next.currentMemberId,
            pinHash: pins.superAdminPinHash,
          })
          .catch(() => {});
      }
    }
    return ok;
  }, [settings.language, cloudConfigured]);

  const unlockBureauAdminWithPinAction = useCallback(
    async (memberId: string, pin: string): Promise<boolean> => {
      const eligible = getEligibleBureauMembers(members, settings.eligibleAdminRoles);
      if (!eligible.some((m) => m.id === memberId)) {
        return false;
      }
      const ok = await security.verifyBureauPin(pin);
      if (ok) {
        const next = await repo.updateSettings({
          accessLevel: 'bureau_admin',
          staffMode: true,
          activeBureauMemberId: memberId,
        });
        setSettings(next);
        if (cloudConfigured && next.cloudGroupId) {
          const pins = await security.exportPinMaterial();
          void cloudSync
            .syncDeviceAccessLevel({
              groupId: next.cloudGroupId,
              accessLevel: 'bureau_admin',
              memberId,
              pinHash: pins.bureauAdminPinHash,
            })
            .catch(() => {});
        }
      }
      return ok;
    },
    [members, settings.eligibleAdminRoles, cloudConfigured]
  );

  const lockAdminModeAction = useCallback(async () => {
    const next = await repo.updateSettings({
      accessLevel: 'member',
      staffMode: false,
      activeBureauMemberId: null,
    });
    setSettings(next);
    if (cloudConfigured && next.cloudGroupId) {
      void cloudSync
        .syncDeviceAccessLevel({
          groupId: next.cloudGroupId,
          accessLevel: 'member',
          memberId: next.currentMemberId,
        })
        .catch(() => {});
    }
  }, [cloudConfigured]);

  const toggleEligibleAdminRoleAction = useCallback(
    async (role: MemberRole) => {
      const currentRoles = settings.eligibleAdminRoles;
      const exists = currentRoles.includes(role);
      const nextRoles = exists
        ? currentRoles.filter((r) => r !== role)
        : [...currentRoles, role];
      const next = await repo.updateSettings({ eligibleAdminRoles: nextRoles });
      setSettings(next);
      void pushLocalToCloud();
    },
    [settings.eligibleAdminRoles, pushLocalToCloud]
  );

  const assignRoleToMemberAction = useCallback(
    async (memberId: string, role: MemberRole) => {
      const target = members.find((m) => m.id === memberId);
      if (!target) return;
      await repo.upsertMember({ ...target, role });
      await refresh();
      void pushLocalToCloud();
    },
    [members, refresh, pushLocalToCloud]
  );

  const updateSettingsAction = useCallback(
    async (patch: Partial<AppSettings>) => {
      const prevMemberId = settings.currentMemberId;
      const next = await repo.updateSettings(patch);
      setSettings(next);
      // If the user changed "My Profile" on this phone, re-sync local borrower/staff loan alerts
      if (patch.currentMemberId !== undefined && patch.currentMemberId !== prevMemberId) {
        await rescheduleAllActiveLoans(
          loans,
          loanRepayments,
          members,
          next.language,
          next.alertDaysBefore,
          async (loan, ids) => {
            await repo.upsertLoan({ ...loan, notificationIds: ids });
          },
          { staffMode: next.staffMode, currentMemberId: next.currentMemberId }
        );
        await refresh();
      }
      // Push shared group rule changes to cloud (skip local-only preference patches)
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
      if (isSharedRulePatch) {
        void pushLocalToCloud();
      }
    },
    [settings.currentMemberId, loans, loanRepayments, members, refresh, pushLocalToCloud]
  );

  const saveMemberAction = useCallback(
    async (input: Omit<Member, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => {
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
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const removeMemberAction = useCallback(
    async (id: string) => {
      await repo.deleteMember(id);
      if (settings.currentMemberId === id) {
        await repo.updateSettings({ currentMemberId: null });
      }
      await refresh();
      void pushLocalToCloud();
    },
    [settings.currentMemberId, refresh, pushLocalToCloud]
  );

  const anonymizeMemberAction = useCallback(
    async (id: string) => {
      const target = members.find((m) => m.id === id);
      const label = `${translations[settings.language].common.formerMember} #${
        target?.rotationOrder ?? ''
      }`.trim();
      await repo.anonymizeMember(id, label);
      if (settings.currentMemberId === id) {
        await repo.updateSettings({ currentMemberId: null });
      }
      await refresh();
      void pushLocalToCloud();
    },
    [members, settings.language, settings.currentMemberId, refresh, pushLocalToCloud]
  );

  const createMeetingAction = useCallback(
    async (input: {
      title: string;
      meetingDate: string;
      recipientMemberId: string | null;
      notes: string;
    }): Promise<Meeting> => {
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
      void pushLocalToCloud();
      return meeting;
    },
    [settings, refresh, pushLocalToCloud]
  );

  const updateMeetingAction = useCallback(
    async (meeting: Meeting) => {
      await repo.upsertMeeting(meeting);
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const removeMeetingAction = useCallback(
    async (id: string) => {
      await repo.deleteMeeting(id);
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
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
        splitDetails: input.splitDetails ?? existing?.splitDetails ?? [],
      });
      await refresh();
      void pushLocalToCloud();
    },
    [meetingContributions, refresh, pushLocalToCloud]
  );

  const addSolidarityPaymentAction = useCallback(
    async (input: {
      year: number;
      memberId: string;
      amountCents: number;
      paidAt: string;
      note: string;
    }) => {
      await repo.addSolidarityContribution({
        id: createId('sc'),
        year: input.year,
        memberId: input.memberId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note,
      });
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const removeSolidarityPaymentAction = useCallback(
    async (id: string) => {
      await repo.deleteSolidarityContribution(id);
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const addSolidarityPayoutAction = useCallback(
    async (input: {
      memberId: string;
      amountCents: number;
      payoutDate: string;
      reason: string;
    }) => {
      await repo.addSolidarityPayout({
        id: createId('sp'),
        memberId: input.memberId,
        amountCents: input.amountCents,
        payoutDate: input.payoutDate,
        reason: input.reason,
        createdAt: new Date().toISOString(),
      });
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const removeSolidarityPayoutAction = useCallback(
    async (id: string) => {
      await repo.deleteSolidarityPayout(id);
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const createLoanAction = useCallback(
    async (input: {
      memberId: string;
      principalCents: number;
      startDate: string;
      plannedPeriods: number;
      notes: string;
    }): Promise<Loan> => {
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
      const memberName =
        members.find((m) => m.id === input.memberId)?.fullName ?? 'Member';
      const currentMember = members.find((m) => m.id === settings.currentMemberId);
      const isStaff = settings.staffMode || isBureauRole(currentMember?.role);
      const audience =
        settings.currentMemberId === input.memberId && !isStaff
          ? 'borrower'
          : 'staff';

      loan.notificationIds = await scheduleLoanReminders(
        loan,
        [],
        memberName,
        settings.language,
        settings.alertDaysBefore,
        audience
      );
      await repo.upsertLoan(loan);
      await refresh();
      void pushLocalToCloud();
      return loan;
    },
    [members, settings, refresh, pushLocalToCloud]
  );

  const syncLoanStatusAndAlerts = useCallback(
    async (loanId: string) => {
      const loan = await repo.getLoan(loanId);
      if (!loan) return;
      const reps = await repo.listLoanRepayments(loanId);
      const summary = calculateLoanSummary(loan, reps);
      const memberName =
        members.find((m) => m.id === loan.memberId)?.fullName ?? 'Member';

      await cancelLoanReminders(loan.notificationIds);

      if (summary.isFullyRepaid) {
        await repo.upsertLoan({
          ...loan,
          status: 'repaid',
          notificationIds: [],
        });
      } else {
        const currentMember = members.find((m) => m.id === settings.currentMemberId);
        const isStaff = settings.staffMode || isBureauRole(currentMember?.role);
        const audience =
          settings.currentMemberId === loan.memberId && !isStaff
            ? 'borrower'
            : 'staff';

        const nextIds = await scheduleLoanReminders(
          { ...loan, status: 'active' },
          reps,
          memberName,
          settings.language,
          settings.alertDaysBefore,
          audience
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
      await repo.addLoanRepayment({
        id: createId('lr'),
        loanId: input.loanId,
        amountCents: input.amountCents,
        paidAt: input.paidAt,
        note: input.note,
      });
      await syncLoanStatusAndAlerts(input.loanId);
      await refresh();
      void pushLocalToCloud();
    },
    [syncLoanStatusAndAlerts, refresh, pushLocalToCloud]
  );

  const removeLoanRepaymentAction = useCallback(
    async (id: string, loanId: string) => {
      await repo.deleteLoanRepayment(id);
      await syncLoanStatusAndAlerts(loanId);
      await refresh();
      void pushLocalToCloud();
    },
    [syncLoanStatusAndAlerts, refresh, pushLocalToCloud]
  );

  const removeLoanAction = useCallback(
    async (loan: Loan) => {
      await cancelLoanReminders(loan.notificationIds);
      await repo.deleteLoan(loan.id);
      await refresh();
      void pushLocalToCloud();
    },
    [refresh, pushLocalToCloud]
  );

  const exportBackupAction = useCallback(async () => {
    return repo.exportBackupPayload();
  }, []);

  const importBackupAction = useCallback(
    async (payload: BackupPayload) => {
      // Preserve local phone identity & app lock, and default imported books to Member Mode (read-only)
      const sanitizedPayload: BackupPayload = {
        ...payload,
        data: {
          ...payload.data,
          settings: {
            ...payload.data.settings,
            accessLevel: 'member',
            staffMode: false,
            activeBureauMemberId: null,
            currentMemberId: settings.currentMemberId,
            appLockEnabled: settings.appLockEnabled,
          },
        },
      };
      await repo.replaceAllDataFromBackup(sanitizedPayload);
      await rescheduleAllActiveLoans(
        sanitizedPayload.data.loans,
        sanitizedPayload.data.loanRepayments,
        sanitizedPayload.data.members,
        sanitizedPayload.data.settings.language,
        sanitizedPayload.data.settings.alertDaysBefore,
        async (loan, ids) => {
          await repo.upsertLoan({ ...loan, notificationIds: ids });
        },
        {
          staffMode: false,
          currentMemberId: settings.currentMemberId,
        }
      );
      await refresh();
    },
    [settings.currentMemberId, settings.appLockEnabled, refresh]
  );

  const createCloudSpaceAction = useCallback(async (): Promise<string> => {
    setSyncStatus('syncing');
    try {
      const [payload, pinMaterial] = await Promise.all([
        repo.exportBackupPayload(),
        security.exportPinMaterial(),
      ]);
      const current = settingsRef.current;
      const activeMember = membersRef.current.find(
        (m) => m.id === (current.activeBureauMemberId ?? current.currentMemberId)
      );
      const snapshot = await cloudSync.createCloudGroup({
        groupName: current.groupName,
        payload,
        pinMaterial,
        updatedByLabel: activeMember?.fullName ?? 'Super Admin',
      });
      latestRevisionRef.current = snapshot.revision;
      const updated = await repo.updateSettings({
        cloudGroupId: snapshot.id,
        cloudInviteCode: snapshot.inviteCode,
        lastSyncedAt: snapshot.updatedAt,
        syncRevision: snapshot.revision,
      });
      setSettings(updated);
      setSyncStatus('synced');
      return snapshot.inviteCode;
    } catch (err) {
      setSyncStatus('error');
      throw err;
    }
  }, []);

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
    const current = settingsRef.current;
    if (!cloudConfigured || !current.cloudGroupId) return;

    setSyncStatus('syncing');
    try {
      const snapshot = await cloudSync.pullCloudGroup(current.cloudGroupId);
      if (snapshot.revision > latestRevisionRef.current) {
        await applyRemoteSnapshot(snapshot);
      } else if (current.accessLevel !== 'member') {
        await pushLocalToCloud(current.accessLevel === 'super_admin');
      } else {
        const updated = await repo.updateSettings({
          lastSyncedAt: new Date().toISOString(),
        });
        setSettings(updated);
        setSyncStatus('synced');
      }
    } catch (err) {
      setSyncStatus('offline');
      throw err;
    }
  }, [cloudConfigured, applyRemoteSnapshot, pushLocalToCloud]);

  const disconnectCloudSpaceAction = useCallback(async (): Promise<void> => {
    const updated = await repo.updateSettings({
      cloudGroupId: null,
      cloudInviteCode: null,
      lastSyncedAt: null,
      syncRevision: 0,
    });
    latestRevisionRef.current = 0;
    setSettings(updated);
    setSyncStatus('idle');
  }, []);

  const loadSampleDataAction = useCallback(async () => {
    const sample = buildSampleBackupPayload();
    sample.data.settings.language = settings.language;
    sample.data.settings.accessLevel = settings.accessLevel;
    sample.data.settings.staffMode = settings.accessLevel !== 'member';
    sample.data.settings.activeBureauMemberId = settings.activeBureauMemberId;
    sample.data.settings.superAdminMemberId = settings.superAdminMemberId;
    sample.data.settings.eligibleAdminRoles = settings.eligibleAdminRoles;
    sample.data.settings.cloudGroupId = settings.cloudGroupId;
    sample.data.settings.cloudInviteCode = settings.cloudInviteCode;
    sample.data.settings.lastSyncedAt = settings.lastSyncedAt;
    sample.data.settings.syncRevision = settings.syncRevision;
    await repo.replaceAllDataFromBackup(sample);
    await rescheduleAllActiveLoans(
      sample.data.loans,
      sample.data.loanRepayments,
      sample.data.members,
      sample.data.settings.language,
      sample.data.settings.alertDaysBefore,
      async (loan, ids) => {
        await repo.upsertLoan({ ...loan, notificationIds: ids });
      },
      {
        staffMode: settings.staffMode,
        currentMemberId: settings.currentMemberId,
      }
    );
    await refresh();
    void pushLocalToCloud();
  }, [
    settings.language,
    settings.accessLevel,
    settings.staffMode,
    settings.activeBureauMemberId,
    settings.superAdminMemberId,
    settings.eligibleAdminRoles,
    settings.cloudGroupId,
    settings.cloudInviteCode,
    settings.lastSyncedAt,
    settings.syncRevision,
    settings.currentMemberId,
    refresh,
    pushLocalToCloud,
  ]);

  const resetAllDataAction = useCallback(async () => {
    for (const l of loans) {
      await cancelLoanReminders(l.notificationIds);
    }
    await repo.resetAllData();
    await refresh();
    void pushLocalToCloud();
  }, [loans, refresh, pushLocalToCloud]);

  const permissions = useMemo(
    () => getPermissions(settings.accessLevel),
    [settings.accessLevel]
  );

  const value: BookContextValue = {
    ready,
    appUnlocked,
    hasPin,
    hasSuperPin,
    biometricsAvailable,
    cloudConfigured,
    syncStatus,
    settings,
    permissions,
    t: translations[settings.language],
    members,
    meetings,
    meetingContributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
    refresh,
    unlockApp: unlockAppAction,
    setupSuperAdminPin: setupSuperAdminPinAction,
    setupBureauPin: setupBureauPinAction,
    unlockSuperAdminWithPin: unlockSuperAdminWithPinAction,
    unlockSuperAdminWithBiometrics: unlockSuperAdminWithBiometricsAction,
    unlockBureauAdminWithPin: unlockBureauAdminWithPinAction,
    unlockAdminWithPin: unlockSuperAdminWithPinAction,
    unlockAdminWithBiometrics: unlockSuperAdminWithBiometricsAction,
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
    createCloudSpace: createCloudSpaceAction,
    joinCloudSpace: joinCloudSpaceAction,
    syncNow: syncNowAction,
    disconnectCloudSpace: disconnectCloudSpaceAction,
    loadSampleData: loadSampleDataAction,
    resetAllData: resetAllDataAction,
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
