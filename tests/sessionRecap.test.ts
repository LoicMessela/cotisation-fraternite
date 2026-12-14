import { describe, expect, it } from 'vitest';
import { buildSessionRecap } from '../src/domain/sessionRecap';
import type {
  Loan,
  LoanRepayment,
  Meeting,
  MeetingContribution,
  Member,
  SolidarityContribution,
  SolidarityPayout,
} from '../src/domain/types';

function makeMember(
  id: string,
  fullName: string,
  order: number,
  overrides: Partial<Member> = {}
): Member {
  return {
    id,
    fullName,
    phone: '',
    role: 'member',
    rotationOrder: order,
    isActive: true,
    contributionType: 'full',
    shareAmountCents: null,
    shareGroup: '',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: 'mtg_2026_12',
    meetingDate: '2026-12-13',
    title: 'December 2026 Meeting',
    recipientMemberId: 'm_1',
    expectedSavingsPerMemberCents: 50000,
    expectedFoodPerMemberCents: 1000,
    recipientPaysSavings: true,
    recipientPaysFood: false,
    potPaidOut: false,
    potPaidOutAt: null,
    notes: '',
    createdAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('buildSessionRecap', () => {
  it('computes pot, full/split counts, food, pending members sorted by missingCents desc, pocket, and loans', () => {
    const members: Member[] = [
      makeMember('m_1', 'Alain Kamga', 1),
      makeMember('m_2', 'Beatrice Ndi', 2),
      makeMember('m_3', 'Cedric Fotso', 3, { contributionType: 'split' }),
      makeMember('m_4', 'Diane Mbarga', 4),
      makeMember('m_5', 'Eric Tchoupo', 5),
    ];

    const meeting = makeMeeting();

    const meetingContributions: MeetingContribution[] = [
      // m_1 (recipient): paid full 500, exempt from food
      {
        id: 'mc_1',
        meetingId: meeting.id,
        memberId: 'm_1',
        savingsPaidCents: 50000,
        foodPaidCents: 0,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [],
      },
      // m_2: paid full 500 + food 10
      {
        id: 'mc_2',
        meetingId: meeting.id,
        memberId: 'm_2',
        savingsPaidCents: 50000,
        foodPaidCents: 1000,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [],
      },
      // m_3: split member paid 500 + food 10
      {
        id: 'mc_3',
        meetingId: meeting.id,
        memberId: 'm_3',
        savingsPaidCents: 50000,
        foodPaidCents: 1000,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [
          { name: 'Cedric Fotso', amountCents: 25000 },
          { name: 'Paul Fotso', amountCents: 25000 },
        ],
      },
      // m_4: partial 200 + food 10
      {
        id: 'mc_4',
        meetingId: meeting.id,
        memberId: 'm_4',
        savingsPaidCents: 20000,
        foodPaidCents: 1000,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [],
      },
      // m_5: unpaid (no record)
    ];

    const solidarityContributions: SolidarityContribution[] = [
      {
        id: 'sc_old',
        year: 2026,
        memberId: 'm_1',
        amountCents: 25000,
        paidAt: '2026-11-10',
        note: '',
      },
      {
        id: 'sc_dec_1',
        year: 2026,
        memberId: 'm_2',
        amountCents: 25000,
        paidAt: '2026-12-13',
        note: '',
      },
      {
        id: 'sc_dec_2',
        year: 2026,
        memberId: 'm_4',
        amountCents: 10000,
        paidAt: '2026-12-05',
        note: '',
      },
    ];

    const solidarityPayouts: SolidarityPayout[] = [
      {
        id: 'sp_1',
        memberId: 'm_5',
        amountCents: 15000,
        payoutDate: '2026-10-01',
        reason: 'Family support',
        createdAt: '2026-10-01T00:00:00Z',
      },
    ];

    const loans: Loan[] = [
      // Overdue loan (due 2026-12-01, asOf 2026-12-13)
      {
        id: 'loan_overdue',
        memberId: 'm_4',
        principalCents: 100000,
        ratePerPeriod: 0.05,
        periodMonths: 2,
        startDate: '2026-10-01',
        plannedPeriods: 1,
        dueDate: '2026-12-01',
        status: 'active',
        notificationIds: [],
        notes: '',
        createdAt: '2026-10-01T00:00:00Z',
      },
      // Due soon loan (due 2026-12-18, 5 days away <= 7)
      {
        id: 'loan_soon',
        memberId: 'm_5',
        principalCents: 200000,
        ratePerPeriod: 0.05,
        periodMonths: 2,
        startDate: '2026-10-18',
        plannedPeriods: 1,
        dueDate: '2026-12-18',
        status: 'active',
        notificationIds: [],
        notes: '',
        createdAt: '2026-10-18T00:00:00Z',
      },
      // Issued in this session month (Dec 2026), not urgent
      {
        id: 'loan_new',
        memberId: 'm_2',
        principalCents: 50000,
        ratePerPeriod: 0.05,
        periodMonths: 2,
        startDate: '2026-12-13',
        plannedPeriods: 2,
        dueDate: '2027-04-13',
        status: 'active',
        notificationIds: [],
        notes: '',
        createdAt: '2026-12-13T00:00:00Z',
      },
      // Already repaid loan
      {
        id: 'loan_repaid',
        memberId: 'm_1',
        principalCents: 50000,
        ratePerPeriod: 0.05,
        periodMonths: 2,
        startDate: '2026-08-01',
        plannedPeriods: 1,
        dueDate: '2026-10-01',
        status: 'repaid',
        notificationIds: [],
        notes: '',
        createdAt: '2026-08-01T00:00:00Z',
      },
    ];

    const loanRepayments: LoanRepayment[] = [
      {
        id: 'lr_dec',
        loanId: 'loan_overdue',
        amountCents: 30000,
        paidAt: '2026-12-10',
        note: 'Partial',
      },
      {
        id: 'lr_nov',
        loanId: 'loan_repaid',
        amountCents: 52500,
        paidAt: '2026-09-25',
        note: 'Full',
      },
    ];

    const recap = buildSessionRecap({
      meeting,
      members,
      meetingContributions,
      solidarityContributions,
      solidarityPayouts,
      loans,
      loanRepayments,
      asOfDate: '2026-12-13',
      alertDaysBefore: 7,
    });

    // Pot & contributor counts
    expect(recap.recipientName).toBe('Alain Kamga');
    expect(recap.contributedCount).toBe(3);
    expect(recap.expectedCount).toBe(5);
    expect(recap.fullCount).toBe(2);
    expect(recap.splitCount).toBe(1);
    expect(recap.collectedPotCents).toBe(170000);
    expect(recap.expectedPotCents).toBe(250000);
    expect(recap.completionRatio).toBeCloseTo(170000 / 250000, 5);
    expect(recap.potPaidOut).toBe(false);
    expect(recap.potPaidOutAt).toBeNull();

    // Food fund (m_1 is exempt host -> 4 expected, 3 paid)
    expect(recap.collectedFoodCents).toBe(3000);
    expect(recap.expectedFoodCents).toBe(4000);
    expect(recap.foodPaidCount).toBe(3);
    expect(recap.foodExpectedCount).toBe(4);

    // Solidarity pocket
    expect(recap.pocketBalanceCents).toBe(25000 + 25000 + 10000 - 15000);
    expect(recap.hasSessionPocketContributors).toBe(true);
    expect(recap.sessionPocketContributors).toEqual([
      {
        id: 'sc_dec_1',
        memberName: 'Beatrice Ndi',
        amountCents: 25000,
        paidAt: '2026-12-13',
      },
      {
        id: 'sc_dec_2',
        memberName: 'Diane Mbarga',
        amountCents: 10000,
        paidAt: '2026-12-05',
      },
    ]);

    // Pending members sorted by missingCents desc (m_5 missing 50000, m_4 missing 30000)
    expect(recap.pendingMembers).toEqual([
      {
        memberId: 'm_5',
        memberName: 'Eric Tchoupo',
        paidCents: 0,
        expectedCents: 50000,
        missingCents: 50000,
        status: 'unpaid',
      },
      {
        memberId: 'm_4',
        memberName: 'Diane Mbarga',
        paidCents: 20000,
        expectedCents: 50000,
        missingCents: 30000,
        status: 'partial',
      },
    ]);

    // Loans
    expect(recap.activeLoansCount).toBe(3);
    // loan_overdue: 100000 + 2*5000 (overdue into 2nd period) - 30000 = 80000
    // loan_soon: 200000 + 10000 = 210000
    // loan_new: 50000 + 2*2500 = 55000
    expect(recap.activeLoansRemainingCents).toBe(80000 + 210000 + 55000);
    expect(recap.urgentLoans).toHaveLength(2);
    expect(recap.urgentLoans[0].loanId).toBe('loan_overdue');
    expect(recap.urgentLoans[0].badge).toBe('overdue');
    expect(recap.urgentLoans[1].loanId).toBe('loan_soon');
    expect(recap.urgentLoans[1].badge).toBe('due_soon');

    // Session loan activity (Dec 2026)
    expect(recap.sessionLoansIssued).toEqual([
      {
        loanId: 'loan_new',
        memberId: 'm_2',
        memberName: 'Beatrice Ndi',
        principalCents: 50000,
        startDate: '2026-12-13',
      },
    ]);
    expect(recap.sessionRepayments).toEqual([
      {
        id: 'lr_dec',
        loanId: 'loan_overdue',
        memberId: 'm_4',
        memberName: 'Diane Mbarga',
        amountCents: 30000,
        paidAt: '2026-12-10',
      },
    ]);
  });

  it('handles a fully paid session with no pocket contributions and no loans', () => {
    const members = [
      makeMember('m_1', 'Alain Kamga', 1),
      makeMember('m_2', 'Beatrice Ndi', 2),
    ];
    const meeting = makeMeeting({
      meetingDate: '2026-11-15',
      potPaidOut: true,
      potPaidOutAt: '2026-11-15',
    });
    const meetingContributions: MeetingContribution[] = [
      {
        id: 'mc_1',
        meetingId: meeting.id,
        memberId: 'm_1',
        savingsPaidCents: 50000,
        foodPaidCents: 0,
        paidAt: '2026-11-15',
        note: '',
        splitDetails: [],
      },
      {
        id: 'mc_2',
        meetingId: meeting.id,
        memberId: 'm_2',
        savingsPaidCents: 50000,
        foodPaidCents: 1000,
        paidAt: '2026-11-15',
        note: '',
        splitDetails: [],
      },
    ];

    const recap = buildSessionRecap({
      meeting,
      members,
      meetingContributions,
      solidarityContributions: [
        {
          id: 'sc_oct',
          year: 2026,
          memberId: 'm_1',
          amountCents: 25000,
          paidAt: '2026-10-01',
          note: '',
        },
      ],
      solidarityPayouts: [],
      loans: [],
      loanRepayments: [],
      asOfDate: '2026-11-15',
    });

    expect(recap.contributedCount).toBe(2);
    expect(recap.expectedCount).toBe(2);
    expect(recap.completionRatio).toBe(1);
    expect(recap.potPaidOut).toBe(true);
    expect(recap.potPaidOutAt).toBe('2026-11-15');
    expect(recap.pendingMembers).toEqual([]);
    expect(recap.hasSessionPocketContributors).toBe(false);
    expect(recap.sessionPocketContributors).toEqual([]);
    expect(recap.pocketBalanceCents).toBe(25000);
    expect(recap.activeLoansCount).toBe(0);
    expect(recap.activeLoansRemainingCents).toBe(0);
    expect(recap.urgentLoans).toEqual([]);
    expect(recap.sessionLoansIssued).toEqual([]);
    expect(recap.sessionRepayments).toEqual([]);
  });

  it('handles zero active members and unassigned recipient safely', () => {
    const meeting = makeMeeting({ recipientMemberId: null });
    const recap = buildSessionRecap({
      meeting,
      members: [],
      meetingContributions: [],
      solidarityContributions: [],
      solidarityPayouts: [],
      loans: [],
      loanRepayments: [],
      asOfDate: '2026-12-13',
    });

    expect(recap.recipientName).toBeNull();
    expect(recap.contributedCount).toBe(0);
    expect(recap.expectedCount).toBe(0);
    expect(recap.completionRatio).toBe(0);
    expect(recap.pendingMembers).toEqual([]);
    expect(recap.hasSessionPocketContributors).toBe(false);
  });
});
