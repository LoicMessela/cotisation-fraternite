import { addMonthsIso, diffDaysIso, MAX_AMOUNT_CENTS, parseIsoDate, todayIsoDate, toIsoDate } from './money';
import type { Loan, LoanRepayment } from './types';

export type LoanHealthBadge = 'repaid' | 'overdue' | 'due_soon' | 'active';

export interface LoanSummary {
  principalCents: number;
  interestPerPeriodCents: number;
  plannedPeriods: number;
  elapsedPeriods: number;
  billedPeriods: number;
  totalInterestCents: number;
  totalOwedCents: number;
  totalRepaidCents: number;
  remainingBalanceCents: number;
  effectiveDueDate: string;
  daysUntilDue: number;
  badge: LoanHealthBadge;
  isFullyRepaid: boolean;
}

export interface LoanScheduleRow {
  periodNumber: number;
  dueDate: string;
  cumulativeInterestCents: number;
  totalDueCents: number;
}

/**
 * Computes the due date for a loan given startDate, plannedPeriods, and periodMonths (default 2).
 */
export function computeLoanDueDate(
  startDate: string,
  plannedPeriods: number,
  periodMonths = 2
): string {
  const safePeriods = Math.max(1, Math.floor(plannedPeriods));
  return addMonthsIso(startDate, safePeriods * periodMonths);
}

/**
 * Calculates how many 2-month periods have been entered as of `asOfDate`.
 * - On or before the end of period 1 (startDate + 2 months) => 1 period.
 * - Day after period 1 ends, up to end of period 2 (startDate + 4 months) => 2 periods.
 */
export function calculateElapsedPeriods(
  startDate: string,
  asOfDate: string = todayIsoDate(),
  periodMonths = 2
): number {
  let periods = 1;
  while (periods < 120 && diffDaysIso(addMonthsIso(startDate, periods * periodMonths), asOfDate) > 0) {
    periods += 1;
  }
  return periods;
}

/**
 * Computes full simple-interest loan breakdown:
 * - Simple interest = ratePerPeriod (5%) * original principal * billedPeriods.
 * - While active, billedPeriods = max(plannedPeriods, elapsedPeriods) so overdue loans
 *   automatically accrue the next 2-month 5% interest charge once they pass a 2-month boundary.
 * - Partial repayments directly reduce remainingBalanceCents.
 */
export function calculateLoanSummary(
  loan: Loan,
  repayments: LoanRepayment[],
  asOfDate: string = todayIsoDate(),
  alertDaysBefore = 7
): LoanSummary {
  const interestPerPeriodCents = Math.round(loan.principalCents * loan.ratePerPeriod);
  // The persisted status is only a cache. Replay this loan's ledger in date order:
  // a deleted payment can reopen a loan, and a settled loan stops accruing at payoff.
  const payments = repayments
    .filter((r) =>
      r.loanId === loan.id &&
      Number.isSafeInteger(r.amountCents) &&
      r.amountCents > 0 && r.amountCents <= MAX_AMOUNT_CENTS &&
      r.paidAt >= loan.startDate && r.paidAt <= asOfDate &&
      toIsoDate(parseIsoDate(r.paidAt)) === r.paidAt
    )
    .sort((a, b) => a.paidAt.localeCompare(b.paidAt));
  let totalRepaidCents = 0;
  let settledPeriods: number | undefined;
  const plannedTotal = loan.principalCents + loan.plannedPeriods * interestPerPeriodCents;
  for (const payment of payments) {
    totalRepaidCents += payment.amountCents;
    if (settledPeriods !== undefined || totalRepaidCents < plannedTotal) continue;

    const periods = calculateElapsedPeriods(loan.startDate, payment.paidAt, loan.periodMonths);
    const owed = loan.principalCents + Math.max(loan.plannedPeriods, periods) * interestPerPeriodCents;
    if (totalRepaidCents >= owed) settledPeriods = periods;
  }
  const elapsedPeriods = settledPeriods ??
    calculateElapsedPeriods(loan.startDate, asOfDate, loan.periodMonths);

  const billedPeriods = Math.max(loan.plannedPeriods, elapsedPeriods);
  const totalInterestCents = interestPerPeriodCents * billedPeriods;
  const totalOwedCents = loan.principalCents + totalInterestCents;
  const remainingBalanceCents = Math.max(0, totalOwedCents - totalRepaidCents);
  const isFullyRepaid = remainingBalanceCents === 0;

  const effectiveDueDate =
    billedPeriods > loan.plannedPeriods
      ? computeLoanDueDate(loan.startDate, billedPeriods, loan.periodMonths)
      : loan.dueDate;

  const daysUntilDue = diffDaysIso(asOfDate, loan.dueDate);

  let badge: LoanHealthBadge = 'active';
  if (isFullyRepaid) {
    badge = 'repaid';
  } else if (daysUntilDue < 0) {
    badge = 'overdue';
  } else if (daysUntilDue <= alertDaysBefore) {
    badge = 'due_soon';
  }

  return {
    principalCents: loan.principalCents,
    interestPerPeriodCents,
    plannedPeriods: loan.plannedPeriods,
    elapsedPeriods,
    billedPeriods,
    totalInterestCents,
    totalOwedCents,
    totalRepaidCents,
    remainingBalanceCents,
    effectiveDueDate,
    daysUntilDue,
    badge,
    isFullyRepaid,
  };
}

/**
 * Generates a preview schedule for up to `maxPeriods` 2-month intervals
 * (useful in the "New Loan" simulator).
 */
export function buildLoanSchedulePreview(
  principalCents: number,
  startDate: string,
  ratePerPeriod = 0.05,
  periodMonths = 2,
  maxPeriods = 4
): LoanScheduleRow[] {
  const interestPerPeriodCents = Math.round(principalCents * ratePerPeriod);
  const rows: LoanScheduleRow[] = [];
  for (let p = 1; p <= maxPeriods; p += 1) {
    const cumulativeInterestCents = interestPerPeriodCents * p;
    rows.push({
      periodNumber: p,
      dueDate: computeLoanDueDate(startDate, p, periodMonths),
      cumulativeInterestCents,
      totalDueCents: principalCents + cumulativeInterestCents,
    });
  }
  return rows;
}
