import { computeLoanDueDate } from '../domain/loanMath';
import { addMonthsIso, todayIsoDate } from '../domain/money';
import { DEFAULT_SETTINGS, type BackupPayload } from '../domain/types';

export function buildSampleBackupPayload(): BackupPayload {
  const now = new Date().toISOString();
  const today = todayIsoDate();
  const year = Number(today.slice(0, 4));
  const lastMonth = addMonthsIso(today, -1);

  const sampleNames: Array<{ name: string; role: 'member' | 'president' | 'treasurer' | 'secretary' }> = [
    { name: 'Alain Kamga', role: 'president' },
    { name: 'Beatrice Ndi', role: 'treasurer' },
    { name: 'Cedric Fotso', role: 'secretary' },
    { name: 'Diane Mbarga', role: 'member' },
    { name: 'Eric Tchoupo', role: 'member' },
    { name: 'Florence Ateba', role: 'member' },
    { name: 'Georges Nkeng', role: 'member' },
    { name: 'Helene Biya', role: 'member' },
    { name: 'Ibrahim Oumar', role: 'member' },
    { name: 'Julie Mvondo', role: 'member' },
    { name: 'Kevin Nguema', role: 'member' },
    { name: 'Laure Essomba', role: 'member' },
    { name: 'Marc Onana', role: 'member' },
    { name: 'Nadine Kouam', role: 'member' },
  ];

  const members = sampleNames.map((entry, idx) => ({
    id: `m_${idx + 1}`,
    fullName: entry.name,
    phone: `+33 6 00 00 00 ${String(idx + 10).padStart(2, '0')}`,
    role: entry.role,
    rotationOrder: idx + 1,
    isActive: true,
    contributionType: 'full' as const,
    shareAmountCents: null,
    shareGroup: '',
    createdAt: now,
  }));

  const meetings = [
    {
      id: 'mtg_1',
      meetingDate: lastMonth,
      title: 'Previous Monthly Meeting',
      recipientMemberId: 'm_1',
      expectedSavingsPerMemberCents: 50000,
      expectedFoodPerMemberCents: 1000,
      recipientPaysSavings: true,
      recipientPaysFood: false,
      potPaidOut: true,
      potPaidOutAt: lastMonth,
      notes: 'Full 7,000 € pot paid out to Alain Kamga.',
      createdAt: now,
    },
    {
      id: 'mtg_2',
      meetingDate: today,
      title: 'Current Monthly Meeting',
      recipientMemberId: 'm_2',
      expectedSavingsPerMemberCents: 50000,
      expectedFoodPerMemberCents: 1000,
      recipientPaysSavings: true,
      recipientPaysFood: false,
      potPaidOut: false,
      potPaidOutAt: null,
      notes: 'Hosted by Beatrice Ndi.',
      createdAt: now,
    },
  ];

  const meetingContributions = [
    // Meeting 1: all 14 paid 500 EUR, 13 paid 10 EUR food
    ...members.map((m) => ({
      id: `mc_1_${m.id}`,
      meetingId: 'mtg_1',
      memberId: m.id,
      savingsPaidCents: 50000,
      foodPaidCents: m.id === 'm_1' ? 0 : 1000,
      paidAt: lastMonth,
      note: '',
      splitDetails: [],
    })),
    // Meeting 2: first 10 paid full, 11th paid split between 2 people, 12th paid partial, 13th & 14th pending
    ...members.slice(0, 10).map((m) => ({
      id: `mc_2_${m.id}`,
      meetingId: 'mtg_2',
      memberId: m.id,
      savingsPaidCents: 50000,
      foodPaidCents: m.id === 'm_2' ? 0 : 1000,
      paidAt: today,
      note: '',
      splitDetails: [],
    })),
    {
      id: 'mc_2_m_11',
      meetingId: 'mtg_2',
      memberId: 'm_11',
      savingsPaidCents: 50000,
      foodPaidCents: 1000,
      paidAt: today,
      note: 'Shared 500 € contribution',
      splitDetails: [
        { name: 'Kevin Nguema', amountCents: 25000 },
        { name: 'Paul Nguema', amountCents: 25000 },
      ],
    },
    {
      id: 'mc_2_m_12',
      meetingId: 'mtg_2',
      memberId: 'm_12',
      savingsPaidCents: 25000,
      foodPaidCents: 1000,
      paidAt: today,
      note: 'Half paid, balance next week',
      splitDetails: [],
    },
  ];

  // 12 members paid full 250 EUR, 1 paid partial 100 EUR, 1 unpaid
  const solidarityContributions = [
    ...members.slice(0, 12).map((m) => ({
      id: `sc_${year}_${m.id}`,
      year,
      memberId: m.id,
      amountCents: 25000,
      paidAt: lastMonth,
      note: '',
    })),
    {
      id: `sc_${year}_m_13`,
      year,
      memberId: 'm_13',
      amountCents: 10000,
      paidAt: today,
      note: '1st installment',
    },
  ];

  const solidarityPayouts = [
    {
      id: 'sp_1',
      memberId: 'm_5',
      amountCents: 50000,
      payoutDate: lastMonth,
      reason: 'Family bereavement support',
      createdAt: now,
    },
  ];

  const loan1Start = addMonthsIso(today, -2);
  const loan1Due = computeLoanDueDate(loan1Start, 1, 2); // due today!
  const loan2Start = today;
  const loan2Due = computeLoanDueDate(loan2Start, 2, 2); // 4 months from today

  const loans = [
    {
      id: 'loan_1',
      memberId: 'm_4',
      principalCents: 100000, // 1,000 EUR
      ratePerPeriod: 0.05,
      periodMonths: 2,
      startDate: loan1Start,
      plannedPeriods: 1,
      dueDate: loan1Due,
      status: 'active' as const,
      notificationIds: [],
      notes: 'Short-term 2-month loan (5% = 50 €)',
      createdAt: now,
    },
    {
      id: 'loan_2',
      memberId: 'm_9',
      principalCents: 200000, // 2,000 EUR
      ratePerPeriod: 0.05,
      periodMonths: 2,
      startDate: loan2Start,
      plannedPeriods: 2,
      dueDate: loan2Due,
      status: 'active' as const,
      notificationIds: [],
      notes: '4-month loan (2 periods × 5% = 200 €)',
      createdAt: now,
    },
  ];

  const loanRepayments = [
    {
      id: 'lr_1',
      loanId: 'loan_1',
      amountCents: 40000, // 400 EUR partial repayment
      paidAt: lastMonth,
      note: 'Partial repayment',
    },
  ];

  return {
    schemaVersion: 1,
    app: 'MeetingBook',
    exportedAt: now,
    data: {
      settings: { ...DEFAULT_SETTINGS, groupName: 'Cotisation Fraternité' },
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
