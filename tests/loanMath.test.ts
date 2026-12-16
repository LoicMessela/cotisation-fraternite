import { describe, expect, it } from 'vitest';
import {
  buildLoanSchedulePreview,
  calculateElapsedPeriods,
  calculateLoanSummary,
  computeLoanDueDate,
} from '../src/domain/loanMath';
import type { Loan, LoanRepayment } from '../src/domain/types';

function makeLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'loan_1',
    memberId: 'm_1',
    principalCents: 100000, // 1,000 EUR
    ratePerPeriod: 0.05, // 5%
    periodMonths: 2,
    startDate: '2026-01-01',
    plannedPeriods: 1,
    dueDate: '2026-03-01',
    status: 'active',
    notificationIds: [],
    notes: '',
    createdAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('loanMath (5% simple interest every 2 months)', () => {
  it('computes due date accurately for 1 and 2 periods', () => {
    expect(computeLoanDueDate('2026-01-01', 1, 2)).toBe('2026-03-01');
    expect(computeLoanDueDate('2026-01-01', 2, 2)).toBe('2026-05-01');
    // Handles end-of-month clamping cleanly (Dec 31 + 2 months -> Feb 28)
    expect(computeLoanDueDate('2026-12-31', 1, 2)).toBe('2027-02-28');
  });

  it('calculates elapsed 2-month periods correctly', () => {
    expect(calculateElapsedPeriods('2026-01-01', '2026-01-15', 2)).toBe(1);
    expect(calculateElapsedPeriods('2026-01-01', '2026-03-01', 2)).toBe(1);
    expect(calculateElapsedPeriods('2026-01-01', '2026-03-02', 2)).toBe(2);
    expect(calculateElapsedPeriods('2026-01-01', '2026-05-02', 2)).toBe(3);
  });

  it('calculates 5% simple interest and partial repayments', () => {
    const loan = makeLoan();
    const repayments: LoanRepayment[] = [
      { id: 'r1', loanId: 'loan_1', amountCents: 40000, paidAt: '2026-02-01', note: '' },
    ];
    const summary = calculateLoanSummary(loan, repayments, '2026-02-15', 7);

    expect(summary.interestPerPeriodCents).toBe(5000); // 50 EUR
    expect(summary.totalInterestCents).toBe(5000);
    expect(summary.totalOwedCents).toBe(105000); // 1,050 EUR
    expect(summary.totalRepaidCents).toBe(40000); // 400 EUR
    expect(summary.remainingBalanceCents).toBe(65000); // 650 EUR
    expect(summary.badge).toBe('active');
    expect(summary.isFullyRepaid).toBe(false);
  });

  it('flags due_soon within 7 days and overdue with extra period interest after due date', () => {
    const loan = makeLoan();
    const soon = calculateLoanSummary(loan, [], '2026-02-24', 7);
    expect(soon.badge).toBe('due_soon');
    expect(soon.daysUntilDue).toBe(5);

    const overdue = calculateLoanSummary(loan, [], '2026-03-05', 7);
    expect(overdue.badge).toBe('overdue');
    expect(overdue.billedPeriods).toBe(2); // entered 2nd 2-month period
    expect(overdue.totalInterestCents).toBe(10000); // 100 EUR (2 × 5%)
    expect(overdue.totalOwedCents).toBe(110000); // 1,100 EUR
  });

  it('marks loan fully repaid when repayments cover total owed', () => {
    const loan = makeLoan();
    const repayments: LoanRepayment[] = [
      { id: 'r1', loanId: 'loan_1', amountCents: 50000, paidAt: '2026-02-01', note: '' },
      { id: 'r2', loanId: 'loan_1', amountCents: 55000, paidAt: '2026-02-28', note: '' },
    ];
    const summary = calculateLoanSummary(loan, repayments, '2026-02-28', 7);
    expect(summary.remainingBalanceCents).toBe(0);
    expect(summary.isFullyRepaid).toBe(true);
    expect(summary.badge).toBe('repaid');
  });

  it('builds simple-interest schedule preview across 4 periods', () => {
    const rows = buildLoanSchedulePreview(200000, '2026-01-01', 0.05, 2, 4);
    expect(rows).toHaveLength(4);
    expect(rows[0].cumulativeInterestCents).toBe(10000); // 100 EUR
    expect(rows[1].cumulativeInterestCents).toBe(20000); // 200 EUR
    expect(rows[3].totalDueCents).toBe(240000); // 2,400 EUR
  });
});

describe('repayment ledger integrity', () => {
  const loan = makeLoan({ status: 'repaid' });
  const partial: LoanRepayment = {
    id: 'r1', loanId: loan.id, paidAt: '2026-02-01', amountCents: 50000, note: '',
  };
  const last = { ...partial, id: 'r2', paidAt: '2026-03-01', amountCents: 55000 };

  it('reopens a formerly repaid loan after removing its final payment', () => {
    const repaid = calculateLoanSummary(loan, [last, partial], '2026-03-02');
    expect(repaid.isFullyRepaid).toBe(true);
    expect(repaid.billedPeriods).toBe(1);

    const reopened = calculateLoanSummary(loan, [partial], '2026-03-02');
    expect(reopened.isFullyRepaid).toBe(false);
    expect(reopened.remainingBalanceCents).toBe(60000);
    expect(reopened.badge).toBe('overdue');
    expect(calculateLoanSummary(loan, [], '2026-02-28').remainingBalanceCents).toBe(105000);
  });

  it('keeps overdue interest through late settlement but stops charging after that', () => {
    const late = { ...last, paidAt: '2026-03-02' };
    const underpaid = calculateLoanSummary(loan, [partial, late], '2026-03-02');
    expect(underpaid.remainingBalanceCents).toBe(5000);
    const settled = calculateLoanSummary(
      makeLoan(), [{ ...late, amountCents: 60000 }, partial], '2026-12-01'
    );
    expect(settled.isFullyRepaid).toBe(true);
    expect(settled.totalOwedCents).toBe(110000);
    expect(settled.billedPeriods).toBe(2);
  });

  it('excludes future, unrelated and invalid entries from the balance', () => {
    const summary = calculateLoanSummary(loan, [
      partial, last, { ...last, loanId: 'other', paidAt: '2026-02-15' },
      { ...last, paidAt: '2026-02-15', amountCents: -1 },
      { ...last, paidAt: '2026-01-32' },
    ], '2026-02-28');
    expect(summary.totalRepaidCents).toBe(50000);
    expect(summary.isFullyRepaid).toBe(false);
  });
});
