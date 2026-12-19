import { describe, expect, it } from 'vitest';
import { calculateSolidaritySummary } from '../src/domain/solidarityMath';
import type {
  Member,
  SolidarityContribution,
  SolidarityPayout,
} from '../src/domain/types';

const members: Member[] = [
  { id: 'm_1', fullName: 'Alice', phone: '', role: 'member', rotationOrder: 1, isActive: true, contributionType: 'full', shareAmountCents: null, shareGroup: '', createdAt: '' },
  { id: 'm_2', fullName: 'Bob', phone: '', role: 'member', rotationOrder: 2, isActive: true, contributionType: 'full', shareAmountCents: null, shareGroup: '', createdAt: '' },
  { id: 'm_3', fullName: 'Claire', phone: '', role: 'member', rotationOrder: 3, isActive: true, contributionType: 'full', shareAmountCents: null, shareGroup: '', createdAt: '' },
];

describe('solidarityMath (250 EUR annual bereavement pocket)', () => {
  it('tracks full, partial, and unpaid annual fees plus pocket balance after payouts', () => {
    const contributions: SolidarityContribution[] = [
      { id: 'sc1', year: 2026, memberId: 'm_1', amountCents: 25000, paidAt: '2026-01-10', note: '' },
      { id: 'sc2', year: 2026, memberId: 'm_2', amountCents: 10000, paidAt: '2026-01-10', note: 'Part 1' },
      { id: 'sc3', year: 2026, memberId: 'm_2', amountCents: 5000, paidAt: '2026-02-10', note: 'Part 2' },
    ];
    const payouts: SolidarityPayout[] = [
      { id: 'sp1', memberId: 'm_3', amountCents: 20000, payoutDate: '2026-03-01', reason: 'Bereavement', createdAt: '' },
    ];

    const sum = calculateSolidaritySummary(2026, 25000, members, contributions, payouts);

    expect(sum.yearExpectedCents).toBe(75000); // 3 × 250 EUR
    expect(sum.yearCollectedCents).toBe(40000); // 250 + 150 EUR
    expect(sum.yearMissingCents).toBe(35000);
    expect(sum.paidMembersCount).toBe(1);
    expect(sum.pocketBalanceCents).toBe(20000); // 400 collected - 200 payout = 200 EUR

    expect(sum.memberStatuses[0].status).toBe('paid');
    expect(sum.memberStatuses[1].status).toBe('partial');
    expect(sum.memberStatuses[1].remainingCents).toBe(10000);
    expect(sum.memberStatuses[2].status).toBe('unpaid');
  });
});
