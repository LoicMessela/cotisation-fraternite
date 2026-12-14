import type { Member, SolidarityContribution, SolidarityPayout } from './types';

export interface MemberSolidarityStatus {
  member: Member;
  paidCents: number;
  expectedCents: number;
  remainingCents: number;
  status: 'paid' | 'partial' | 'unpaid';
  payments: SolidarityContribution[];
}

export interface SolidaritySummary {
  year: number;
  memberStatuses: MemberSolidarityStatus[];
  yearExpectedCents: number;
  yearCollectedCents: number;
  yearMissingCents: number;
  paidMembersCount: number;
  totalMembersCount: number;
  allTimeCollectedCents: number;
  allTimePayoutsCents: number;
  pocketBalanceCents: number;
}

export function calculateSolidaritySummary(
  year: number,
  annualFeeCents: number,
  members: Member[],
  allContributions: SolidarityContribution[],
  allPayouts: SolidarityPayout[]
): SolidaritySummary {
  const yearContribsByMember = new Map<string, SolidarityContribution[]>();
  let allTimeCollectedCents = 0;

  for (const c of allContributions) {
    allTimeCollectedCents += c.amountCents;
    if (c.year === year) {
      const list = yearContribsByMember.get(c.memberId) ?? [];
      list.push(c);
      yearContribsByMember.set(c.memberId, list);
    }
  }

  const allTimePayoutsCents = allPayouts.reduce((sum, p) => sum + p.amountCents, 0);

  const relevantMembers = members
    .filter((m) => m.isActive || yearContribsByMember.has(m.id))
    .sort((a, b) => a.rotationOrder - b.rotationOrder || a.fullName.localeCompare(b.fullName));

  let yearExpectedCents = 0;
  let yearCollectedCents = 0;
  let paidMembersCount = 0;

  const memberStatuses: MemberSolidarityStatus[] = relevantMembers.map((member) => {
    const payments = (yearContribsByMember.get(member.id) ?? []).sort((a, b) =>
      b.paidAt.localeCompare(a.paidAt)
    );
    const paidCents = payments.reduce((sum, p) => sum + p.amountCents, 0);
    const expectedCents = annualFeeCents;
    const remainingCents = Math.max(0, expectedCents - paidCents);

    yearExpectedCents += expectedCents;
    yearCollectedCents += paidCents;

    let status: MemberSolidarityStatus['status'];
    if (paidCents >= expectedCents) {
      status = 'paid';
      paidMembersCount += 1;
    } else if (paidCents > 0) {
      status = 'partial';
    } else {
      status = 'unpaid';
    }

    return {
      member,
      paidCents,
      expectedCents,
      remainingCents,
      status,
      payments,
    };
  });

  return {
    year,
    memberStatuses,
    yearExpectedCents,
    yearCollectedCents,
    yearMissingCents: Math.max(0, yearExpectedCents - yearCollectedCents),
    paidMembersCount,
    totalMembersCount: relevantMembers.length,
    allTimeCollectedCents,
    allTimePayoutsCents,
    pocketBalanceCents: allTimeCollectedCents - allTimePayoutsCents,
  };
}
