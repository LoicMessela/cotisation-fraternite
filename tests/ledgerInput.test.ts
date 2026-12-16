import { describe, expect, it } from 'vitest';
import { ledgerInput, requireValidInput } from '../src/domain/ledgerInput';

describe('ledger entry validation', () => {
  it('accepts a calendar date and a contribution with consistent splits', () => {
    expect(() => requireValidInput(ledgerInput.contribution, {
      savingsPaidCents: 50000, foodPaidCents: 1000, paidAt: '2028-02-29',
      splitDetails: [{ name: 'Part A', amountCents: 25000 }, { name: 'Part B', amountCents: 25000 }],
    })).not.toThrow();
  });
  it('rejects invalid dates, inconsistent totals, and out-of-range settings', () => {
    expect(() => requireValidInput(ledgerInput.meeting, {
      title: 'Meeting', meetingDate: '2027-02-29', notes: '',
    })).toThrow();
    expect(() => requireValidInput(ledgerInput.contribution, {
      savingsPaidCents: 3, foodPaidCents: 0, splitDetails: [{ name: 'Part', amountCents: 2 }],
    })).toThrow();
    expect(() => requireValidInput(ledgerInput.governance, { loanRatePerPeriod: 2 })).toThrow();
  });
});
