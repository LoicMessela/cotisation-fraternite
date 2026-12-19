import { describe, expect, it } from 'vitest';
import { calculateLoanSummary } from '../src/domain/loanMath';
import type { Loan } from '../src/domain/types';
import { generateLoanCalendarIcs } from '../src/services/webExport';

describe('generateLoanCalendarIcs', () => {
  const loan: Loan = {
    id: 'loan_42',
    memberId: 'm_4',
    principalCents: 100000,
    ratePerPeriod: 0.05,
    periodMonths: 2,
    startDate: '2026-10-15',
    plannedPeriods: 1,
    dueDate: '2026-12-15',
    status: 'active',
    notificationIds: [],
    notes: '',
    createdAt: '2026-10-15T00:00:00Z',
  };

  it('produces valid RFC 5545 VCALENDAR with 7-day and 1-day VALARM reminders in EN and FR', () => {
    const summary = calculateLoanSummary(loan, [], '2026-11-01', 7);

    const icsEn = generateLoanCalendarIcs(
      loan,
      summary,
      'Diane Mbarga',
      'Cotisation Fraternité',
      'en'
    );
    expect(icsEn).toContain('BEGIN:VCALENDAR');
    expect(icsEn).toContain('VERSION:2.0');
    expect(icsEn).toContain('BEGIN:VEVENT');
    expect(icsEn).toContain('UID:loan-loan_42@cotisation-fraternite.local');
    expect(icsEn).toContain('DTSTART;VALUE=DATE:20261215');
    expect(icsEn).toContain('DTEND;VALUE=DATE:20261216');
    expect(icsEn).toContain('TRIGGER:-P7D');
    expect(icsEn).toContain('TRIGGER:-P1D');
    expect(icsEn).toContain('Diane Mbarga');
    expect(icsEn).toContain('END:VCALENDAR');

    const icsFr = generateLoanCalendarIcs(
      loan,
      summary,
      'Diane Mbarga',
      'Cotisation Fraternité',
      'fr'
    );
    expect(icsFr).toContain('Échéance prêt');
    expect(icsFr).toContain('TRIGGER:-P7D');
    expect(icsFr).toContain('TRIGGER:-P1D');
  });
});
