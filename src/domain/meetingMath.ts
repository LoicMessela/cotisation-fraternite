import type { Meeting, MeetingContribution, Member } from './types';

export interface MemberMeetingStatus {
  member: Member;
  isRecipient: boolean;
  expectedSavingsCents: number;
  paidSavingsCents: number;
  expectedFoodCents: number;
  paidFoodCents: number;
  savingsStatus: 'exempt' | 'paid' | 'partial' | 'unpaid';
  foodStatus: 'exempt' | 'paid' | 'partial' | 'unpaid';
  isSplitContribution: boolean;
  contribution: MeetingContribution | null;
}

export interface MeetingSummary {
  memberStatuses: MemberMeetingStatus[];
  expectedPotCents: number;
  collectedPotCents: number;
  missingPotCents: number;
  expectedFoodCents: number;
  collectedFoodCents: number;
  missingFoodCents: number;
  savingsPaidCount: number;
  savingsExpectedCount: number;
  foodPaidCount: number;
  foodExpectedCount: number;
}

export function calculateMeetingSummary(
  meeting: Meeting,
  members: Member[],
  contributions: MeetingContribution[]
): MeetingSummary {
  const contribByMember = new Map<string, MeetingContribution>();
  for (const c of contributions) {
    if (c.meetingId === meeting.id) {
      contribByMember.set(c.memberId, c);
    }
  }

  // Include active members + any inactive member who has a contribution or was the recipient in this meeting
  const relevantMembers = members
    .filter(
      (m) =>
        m.isActive ||
        contribByMember.has(m.id) ||
        meeting.recipientMemberId === m.id
    )
    .sort((a, b) => a.rotationOrder - b.rotationOrder || a.fullName.localeCompare(b.fullName));

  let expectedPotCents = 0;
  let collectedPotCents = 0;
  let expectedFoodCents = 0;
  let collectedFoodCents = 0;
  let savingsPaidCount = 0;
  let savingsExpectedCount = 0;
  let foodPaidCount = 0;
  let foodExpectedCount = 0;

  const memberStatuses: MemberMeetingStatus[] = relevantMembers.map((member) => {
    const isRecipient = meeting.recipientMemberId === member.id;
    const contribution = contribByMember.get(member.id) ?? null;

    const memberTargetSavingsCents =
      member.contributionType === 'split' &&
      member.shareAmountCents !== null &&
      member.shareAmountCents > 0
        ? member.shareAmountCents
        : meeting.expectedSavingsPerMemberCents;

    const expectedSavingsCents =
      isRecipient && !meeting.recipientPaysSavings
        ? 0
        : memberTargetSavingsCents;

    const expectedFood =
      isRecipient && !meeting.recipientPaysFood
        ? 0
        : meeting.expectedFoodPerMemberCents;

    const paidSavingsCents = contribution?.savingsPaidCents ?? 0;
    const paidFoodCents = contribution?.foodPaidCents ?? 0;
    const isSplitContribution =
      member.contributionType === 'split' ||
      (contribution?.splitDetails?.length ?? 0) > 1;

    expectedPotCents += expectedSavingsCents;
    collectedPotCents += paidSavingsCents;
    expectedFoodCents += expectedFood;
    collectedFoodCents += paidFoodCents;

    let savingsStatus: MemberMeetingStatus['savingsStatus'];
    if (expectedSavingsCents === 0) {
      savingsStatus = 'exempt';
    } else {
      savingsExpectedCount += 1;
      if (paidSavingsCents >= expectedSavingsCents) {
        savingsStatus = 'paid';
        savingsPaidCount += 1;
      } else if (paidSavingsCents > 0) {
        savingsStatus = 'partial';
      } else {
        savingsStatus = 'unpaid';
      }
    }

    let foodStatus: MemberMeetingStatus['foodStatus'];
    if (expectedFood === 0) {
      foodStatus = 'exempt';
    } else {
      foodExpectedCount += 1;
      if (paidFoodCents >= expectedFood) {
        foodStatus = 'paid';
        foodPaidCount += 1;
      } else if (paidFoodCents > 0) {
        foodStatus = 'partial';
      } else {
        foodStatus = 'unpaid';
      }
    }

    return {
      member,
      isRecipient,
      expectedSavingsCents,
      paidSavingsCents,
      expectedFoodCents: expectedFood,
      paidFoodCents,
      savingsStatus,
      foodStatus,
      isSplitContribution,
      contribution,
    };
  });

  return {
    memberStatuses,
    expectedPotCents,
    collectedPotCents,
    missingPotCents: Math.max(0, expectedPotCents - collectedPotCents),
    expectedFoodCents,
    collectedFoodCents,
    missingFoodCents: Math.max(0, expectedFoodCents - collectedFoodCents),
    savingsPaidCount,
    savingsExpectedCount,
    foodPaidCount,
    foodExpectedCount,
  };
}

/**
 * Suggests the next recipient in the rotation cycle (active member with lowest count
 * of received pots, breaking ties by rotationOrder).
 */
export function suggestNextRecipient(
  members: Member[],
  meetings: Meeting[]
): Member | null {
  const active = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.rotationOrder - b.rotationOrder || a.fullName.localeCompare(b.fullName));

  if (active.length === 0) return null;

  const receivedCount = new Map<string, number>();
  for (const m of active) receivedCount.set(m.id, 0);
  for (const mtg of meetings) {
    if (mtg.recipientMemberId && receivedCount.has(mtg.recipientMemberId)) {
      receivedCount.set(
        mtg.recipientMemberId,
        (receivedCount.get(mtg.recipientMemberId) ?? 0) + 1
      );
    }
  }

  let best = active[0];
  let minCount = receivedCount.get(best.id) ?? 0;
  for (const m of active) {
    const c = receivedCount.get(m.id) ?? 0;
    if (c < minCount) {
      minCount = c;
      best = m;
    }
  }
  return best;
}
