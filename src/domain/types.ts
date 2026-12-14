export type Language = 'en' | 'fr';

export type AccessLevel = 'member' | 'bureau_admin' | 'super_admin';

export type MemberRole =
  | 'member'
  | 'president'
  | 'deputy_president'
  | 'treasurer'
  | 'deputy_treasurer'
  | 'secretary'
  | 'deputy_secretary'
  | 'auditor';

export type ContributionType = 'full' | 'split';

export interface SplitContributor {
  name: string;
  amountCents: number;
}

export interface Member {
  id: string;
  fullName: string;
  phone: string;
  role: MemberRole;
  rotationOrder: number;
  isActive: boolean;
  contributionType: ContributionType; // 'full' (500€ solo) or 'split' (shared seat)
  shareAmountCents: number | null; // optional expected share for split seat (e.g. 25000 = 250€)
  shareGroup: string; // optional shared seat label (e.g. "Seat #4")
  createdAt: string; // ISO string
}

export interface Meeting {
  id: string;
  meetingDate: string; // YYYY-MM-DD
  title: string;
  recipientMemberId: string | null;
  expectedSavingsPerMemberCents: number; // default 50000 (500 EUR)
  expectedFoodPerMemberCents: number; // default 1000 (10 EUR)
  recipientPaysSavings: boolean;
  recipientPaysFood: boolean;
  potPaidOut: boolean;
  potPaidOutAt: string | null;
  notes: string;
  createdAt: string;
}

export interface MeetingContribution {
  id: string;
  meetingId: string;
  memberId: string;
  savingsPaidCents: number;
  foodPaidCents: number;
  paidAt: string | null;
  note: string;
  splitDetails: SplitContributor[]; // non-empty when contribution is split among multiple people
}

export interface SolidarityContribution {
  id: string;
  year: number;
  memberId: string;
  amountCents: number;
  paidAt: string; // YYYY-MM-DD
  note: string;
}

export interface SolidarityPayout {
  id: string;
  memberId: string;
  amountCents: number;
  payoutDate: string; // YYYY-MM-DD
  reason: string;
  createdAt: string;
}

export type LoanStatus = 'active' | 'repaid';

export interface Loan {
  id: string;
  memberId: string;
  principalCents: number;
  ratePerPeriod: number; // 0.05 = 5%
  periodMonths: number; // 2 months
  startDate: string; // YYYY-MM-DD
  plannedPeriods: number; // e.g., 1 (=2 months), 2 (=4 months)
  dueDate: string; // YYYY-MM-DD
  status: LoanStatus;
  notificationIds: string[];
  notes: string;
  createdAt: string;
}

export interface LoanRepayment {
  id: string;
  loanId: string;
  amountCents: number;
  paidAt: string; // YYYY-MM-DD
  note: string;
}

export interface AppSettings {
  groupName: string;
  language: Language;
  staffMode: boolean;
  accessLevel: AccessLevel;
  activeBureauMemberId: string | null;
  superAdminMemberId: string | null;
  eligibleAdminRoles: MemberRole[];
  monthlySavingsCents: number; // 50000 (500 EUR)
  foodFeeCents: number; // 1000 (10 EUR)
  annualSolidarityCents: number; // 25000 (250 EUR)
  loanRatePerPeriod: number; // 0.05 (5%)
  loanPeriodMonths: number; // 2
  recipientPaysSavings: boolean; // true -> 14 * 500 = 7000 EUR
  recipientPaysFood: boolean; // false -> host doesn't pay food (configurable)
  alertDaysBefore: number; // 7
  currentMemberId: string | null; // "Who am I" on this phone (for borrower alerts & self-delete)
  appLockEnabled: boolean; // Fingerprint / device PIN lock on launch
  targetMemberCount: number; // Configured group size (e.g. 12 to 14), editable only by Bureau Admin
  seasonName: string; // e.g. "Season 2026"
  seasonLaunched: boolean; // When false, Bureau Admin can adjust contribution amounts before launching the season
  cloudGroupId: string | null; // Supabase groups.id when cloud sync is connected
  cloudInviteCode: string | null; // Shareable group invite code (e.g. FRAT-7K4M)
  lastSyncedAt: string | null; // ISO timestamp of last successful cloud sync
  syncRevision: number; // Monotonic cloud revision number
}

export const DEFAULT_SETTINGS: AppSettings = {
  groupName: 'Cotisation Fraternité',
  language: 'en',
  staffMode: true,
  accessLevel: 'super_admin',
  activeBureauMemberId: null,
  superAdminMemberId: null,
  eligibleAdminRoles: ['president', 'treasurer', 'secretary'],
  monthlySavingsCents: 50000,
  foodFeeCents: 1000,
  annualSolidarityCents: 25000,
  loanRatePerPeriod: 0.05,
  loanPeriodMonths: 2,
  recipientPaysSavings: true,
  recipientPaysFood: false,
  alertDaysBefore: 7,
  currentMemberId: null,
  appLockEnabled: false,
  targetMemberCount: 14,
  seasonName: 'Season 2026',
  seasonLaunched: false,
  cloudGroupId: null,
  cloudInviteCode: null,
  lastSyncedAt: null,
  syncRevision: 0,
};

export interface BackupPayload {
  schemaVersion: 1;
  app: 'MeetingBook';
  exportedAt: string;
  data: {
    settings: AppSettings;
    members: Member[];
    meetings: Meeting[];
    meetingContributions: MeetingContribution[];
    solidarityContributions: SolidarityContribution[];
    solidarityPayouts: SolidarityPayout[];
    loans: Loan[];
    loanRepayments: LoanRepayment[];
  };
}
