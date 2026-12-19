import { z } from 'zod';
import { MAX_AMOUNT_CENTS } from './money';

const line = z.string().max(256).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/u);
const label = line.refine(s => s.trim().length > 0);
const note = z.string().max(4096).refine(s => !s.includes('\0'));
const date = z.iso.date().refine(d => d >= '1900-01-01' && d <= '2200-12-31');
const cents = z.int().min(0).max(MAX_AMOUNT_CENTS);
const payment = cents.min(1);

export const ledgerInput = {
  meeting: z.object({ title: label, meetingDate: date, notes: note }),
  potDate: date.nullable(),
  member: z.object({
    fullName: label, phone: z.string().max(48).regex(/^[0-9+(). \-]*$/),
    rotationOrder: z.int().min(1).max(10_000),
    shareAmountCents: cents.nullish(), shareGroup: line.optional(),
  }),
  contribution: z.object({
    savingsPaidCents: cents, foodPaidCents: cents, paidAt: date.nullish(), note: note.optional(),
    splitDetails: z.array(z.object({ name: label, amountCents: cents })).max(64).optional(),
  }).refine(c => !c.splitDetails?.length ||
    c.splitDetails.reduce((sum, d) => sum + d.amountCents, 0) === c.savingsPaidCents),
  solidarityPayment: z.object({ year: z.int().min(1900).max(2200), amountCents: payment, paidAt: date, note }),
  solidarityPayout: z.object({ amountCents: payment, payoutDate: date, reason: note }),
  loan: z.object({ principalCents: payment, startDate: date, plannedPeriods: z.int().min(1).max(120), notes: note }),
  repayment: z.object({ amountCents: payment, paidAt: date, note }),
  governance: z.object({
    groupName: label, monthlySavingsCents: cents, foodFeeCents: cents, annualSolidarityCents: cents,
    loanRatePerPeriod: z.number().min(0).max(1), loanPeriodMonths: z.int().min(1).max(120),
    recipientPaysSavings: z.boolean(), recipientPaysFood: z.boolean(),
    alertDaysBefore: z.int().min(0).max(365), targetMemberCount: z.int().min(2).max(1000),
    seasonName: line, seasonLaunched: z.boolean(),
  }).partial(),
};

export function requireValidInput(schema: z.ZodType, input: unknown): void {
  if (!schema.safeParse(input).success) throw new Error('Review the amount, date or field length.');
}
