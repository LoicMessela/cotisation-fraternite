import { calculateLoanSummary } from './loanMath';
import { calculateMeetingSummary } from './meetingMath';
import { todayIsoDate } from './money';
import type {
  Loan,
  LoanRepayment,
  Meeting,
  MeetingContribution,
  Member,
  SolidarityContribution,
  SolidarityPayout,
} from './types';

export interface SessionPocketContributor {
  id: string;
  memberName: string;
  amountCents: number;
  paidAt: string;
}

export interface PendingSessionMember {
  memberId: string;
  memberName: string;
  paidCents: number;
  expectedCents: number;
  missingCents: number;
  status: 'unpaid' | 'partial';
}

export interface UrgentLoanItem {
  loanId: string;
  memberId: string;
  memberName: string;
  remainingBalanceCents: number;
  dueDate: string;
  daysUntilDue: number;
  badge: 'overdue' | 'due_soon';
}

export interface SessionLoanIssuedItem {
  loanId: string;
  memberId: string;
  memberName: string;
  principalCents: number;
  startDate: string;
}

export interface SessionLoanRepaymentItem {
  id: string;
  loanId: string;
  memberId: string;
  memberName: string;
  amountCents: number;
  paidAt: string;
}

export interface SessionRecap {
  contributedCount: number;
  expectedCount: number;
  fullCount: number;
  splitCount: number;
  completionRatio: number;

  recipientName: string | null;
  collectedPotCents: number;
  expectedPotCents: number;
  potPaidOut: boolean;
  potPaidOutAt: string | null;

  collectedFoodCents: number;
  expectedFoodCents: number;
  foodPaidCount: number;
  foodExpectedCount: number;

  pocketBalanceCents: number;
  sessionPocketContributors: SessionPocketContributor[];
  hasSessionPocketContributors: boolean;

  pendingMembers: PendingSessionMember[];

  activeLoansCount: number;
  activeLoansRemainingCents: number;
  urgentLoans: UrgentLoanItem[];
  sessionLoansIssued: SessionLoanIssuedItem[];
  sessionRepayments: SessionLoanRepaymentItem[];
}

export interface BuildSessionRecapInput {
  meeting: Meeting;
  members: Member[];
  meetingContributions: MeetingContribution[];
  solidarityContributions: SolidarityContribution[];
  solidarityPayouts: SolidarityPayout[];
  loans: Loan[];
  loanRepayments: LoanRepayment[];
  asOfDate?: string;
  alertDaysBefore?: number;
}

export function buildSessionRecap({
  meeting,
  members,
  meetingContributions,
  solidarityContributions,
  solidarityPayouts,
  loans,
  loanRepayments,
  asOfDate = todayIsoDate(),
  alertDaysBefore = 7,
}: BuildSessionRecapInput): SessionRecap {
  const memberById = new Map<string, Member>();
  for (const m of members) {
    memberById.set(m.id, m);
  }

  const meetingSummary = calculateMeetingSummary(
    meeting,
    members,
    meetingContributions
  );

  let fullCount = 0;
  let splitCount = 0;
  const pendingMembers: PendingSessionMember[] = [];

  for (const ms of meetingSummary.memberStatuses) {
    if (ms.savingsStatus === 'paid') {
      if (ms.isSplitContribution) {
        splitCount += 1;
      } else {
        fullCount += 1;
      }
    } else if (ms.savingsStatus === 'unpaid' || ms.savingsStatus === 'partial') {
      pendingMembers.push({
        memberId: ms.member.id,
        memberName: ms.member.fullName,
        paidCents: ms.paidSavingsCents,
        expectedCents: ms.expectedSavingsCents,
        missingCents: Math.max(0, ms.expectedSavingsCents - ms.paidSavingsCents),
        status: ms.savingsStatus,
      });
    }
  }

  pendingMembers.sort(
    (a, b) =>
      b.missingCents - a.missingCents ||
      a.memberName.localeCompare(b.memberName)
  );

  const contributedCount = meetingSummary.savingsPaidCount;
  const expectedCount = meetingSummary.savingsExpectedCount;
  const completionRatio =
    meetingSummary.expectedPotCents > 0
      ? Math.min(
          1,
          Math.max(
            0,
            meetingSummary.collectedPotCents / meetingSummary.expectedPotCents
          )
        )
      : expectedCount > 0
        ? Math.min(1, contributedCount / expectedCount)
        : 0;

  const recipientName = meeting.recipientMemberId
    ? (memberById.get(meeting.recipientMemberId)?.fullName ?? null)
    : null;

  const sessionMonth = meeting.meetingDate.slice(0, 7); // YYYY-MM

  let allTimePocketCollected = 0;
  const sessionPocketContributors: SessionPocketContributor[] = [];

  for (const sc of solidarityContributions) {
    allTimePocketCollected += sc.amountCents;
    if (sc.paidAt.startsWith(sessionMonth)) {
      sessionPocketContributors.push({
        id: sc.id,
        memberName: memberById.get(sc.memberId)?.fullName ?? '—',
        amountCents: sc.amountCents,
        paidAt: sc.paidAt,
      });
    }
  }

  sessionPocketContributors.sort(
    (a, b) =>
      b.paidAt.localeCompare(a.paidAt) ||
      a.memberName.localeCompare(b.memberName)
  );

  const allTimePocketPayouts = solidarityPayouts.reduce(
    (sum, p) => sum + p.amountCents,
    0
  );
  const pocketBalanceCents = allTimePocketCollected - allTimePocketPayouts;

  const repaymentsByLoan = new Map<string, LoanRepayment[]>();
  for (const r of loanRepayments) {
    const list = repaymentsByLoan.get(r.loanId) ?? [];
    list.push(r);
    repaymentsByLoan.set(r.loanId, list);
  }

  const loanById = new Map<string, Loan>();
  for (const l of loans) {
    loanById.set(l.id, l);
  }

  let activeLoansCount = 0;
  let activeLoansRemainingCents = 0;
  const urgentLoans: UrgentLoanItem[] = [];
  const sessionLoansIssued: SessionLoanIssuedItem[] = [];

  for (const loan of loans) {
    const memberName = memberById.get(loan.memberId)?.fullName ?? '—';
    const summary = calculateLoanSummary(
      loan,
      repaymentsByLoan.get(loan.id) ?? [],
      asOfDate,
      alertDaysBefore
    );

    if (!summary.isFullyRepaid) {
      activeLoansCount += 1;
      activeLoansRemainingCents += summary.remainingBalanceCents;

      if (summary.badge === 'overdue' || summary.badge === 'due_soon') {
        urgentLoans.push({
          loanId: loan.id,
          memberId: loan.memberId,
          memberName,
          remainingBalanceCents: summary.remainingBalanceCents,
          dueDate: loan.dueDate,
          daysUntilDue: summary.daysUntilDue,
          badge: summary.badge,
        });
      }
    }

    if (loan.startDate.startsWith(sessionMonth)) {
      sessionLoansIssued.push({
        loanId: loan.id,
        memberId: loan.memberId,
        memberName,
        principalCents: loan.principalCents,
        startDate: loan.startDate,
      });
    }
  }

  urgentLoans.sort(
    (a, b) =>
      a.daysUntilDue - b.daysUntilDue ||
      b.remainingBalanceCents - a.remainingBalanceCents
  );

  sessionLoansIssued.sort(
    (a, b) =>
      b.startDate.localeCompare(a.startDate) ||
      a.memberName.localeCompare(b.memberName)
  );

  const sessionRepayments: SessionLoanRepaymentItem[] = loanRepayments
    .filter((r) => r.paidAt.startsWith(sessionMonth))
    .map((r) => {
      const loan = loanById.get(r.loanId);
      const memberId = loan?.memberId ?? '';
      return {
        id: r.id,
        loanId: r.loanId,
        memberId,
        memberName: memberById.get(memberId)?.fullName ?? '—',
        amountCents: r.amountCents,
        paidAt: r.paidAt,
      };
    })
    .sort(
      (a, b) =>
        b.paidAt.localeCompare(a.paidAt) ||
        a.memberName.localeCompare(b.memberName)
    );

  return {
    contributedCount,
    expectedCount,
    fullCount,
    splitCount,
    completionRatio,

    recipientName,
    collectedPotCents: meetingSummary.collectedPotCents,
    expectedPotCents: meetingSummary.expectedPotCents,
    potPaidOut: meeting.potPaidOut,
    potPaidOutAt: meeting.potPaidOutAt,

    collectedFoodCents: meetingSummary.collectedFoodCents,
    expectedFoodCents: meetingSummary.expectedFoodCents,
    foodPaidCount: meetingSummary.foodPaidCount,
    foodExpectedCount: meetingSummary.foodExpectedCount,

    pocketBalanceCents,
    sessionPocketContributors,
    hasSessionPocketContributors: sessionPocketContributors.length > 0,

    pendingMembers,

    activeLoansCount,
    activeLoansRemainingCents,
    urgentLoans,
    sessionLoansIssued,
    sessionRepayments,
  };
}
