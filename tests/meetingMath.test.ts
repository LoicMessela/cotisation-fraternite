import { describe, expect, it } from 'vitest';
import {
  calculateMeetingSummary,
  suggestNextRecipient,
} from '../src/domain/meetingMath';
import type { Meeting, MeetingContribution, Member } from '../src/domain/types';

function makeMembers(count: number): Member[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `m_${i + 1}`,
    fullName: `Member ${i + 1}`,
    phone: '',
    role: 'member',
    rotationOrder: i + 1,
    isActive: true,
    contributionType: 'full',
    shareAmountCents: null,
    shareGroup: '',
    createdAt: '2026-01-01T00:00:00Z',
  }));
}

describe('meetingMath (500 EUR savings / 7K EUR pot + 10 EUR food)', () => {
  it('targets 7,000 EUR pot and 130 EUR food for 14 members when host is exempt from food', () => {
    const members = makeMembers(14);
    const meeting: Meeting = {
      id: 'mtg_1',
      meetingDate: '2026-12-01',
      title: 'Dec 2026',
      recipientMemberId: 'm_1',
      expectedSavingsPerMemberCents: 50000,
      expectedFoodPerMemberCents: 1000,
      recipientPaysSavings: true,
      recipientPaysFood: false,
      potPaidOut: false,
      potPaidOutAt: null,
      notes: '',
      createdAt: '2026-12-01T00:00:00Z',
    };

    const contributions: MeetingContribution[] = members.map((m) => ({
      id: `c_${m.id}`,
      meetingId: 'mtg_1',
      memberId: m.id,
      savingsPaidCents: 50000,
      foodPaidCents: m.id === 'm_1' ? 0 : 1000,
      paidAt: '2026-12-01',
      note: '',
      splitDetails: [],
    }));

    const summary = calculateMeetingSummary(meeting, members, contributions);
    expect(summary.expectedPotCents).toBe(700000); // 7,000 EUR
    expect(summary.collectedPotCents).toBe(700000);
    expect(summary.missingPotCents).toBe(0);
    expect(summary.expectedFoodCents).toBe(13000); // 130 EUR (13 non-host members)
    expect(summary.collectedFoodCents).toBe(13000);
    expect(summary.savingsPaidCount).toBe(14);
    expect(summary.foodPaidCount).toBe(13);
  });

  it('suggests the next member in rotation order who has received the fewest pots', () => {
    const members = makeMembers(12);
    const meetings: Meeting[] = [
      {
        id: 'mtg_1',
        meetingDate: '2026-10-01',
        title: 'Oct',
        recipientMemberId: 'm_1',
        expectedSavingsPerMemberCents: 50000,
        expectedFoodPerMemberCents: 1000,
        recipientPaysSavings: true,
        recipientPaysFood: false,
        potPaidOut: true,
        potPaidOutAt: '2026-10-01',
        notes: '',
        createdAt: '2026-10-01T00:00:00Z',
      },
      {
        id: 'mtg_2',
        meetingDate: '2026-11-01',
        title: 'Nov',
        recipientMemberId: 'm_2',
        expectedSavingsPerMemberCents: 50000,
        expectedFoodPerMemberCents: 1000,
        recipientPaysSavings: true,
        recipientPaysFood: false,
        potPaidOut: true,
        potPaidOutAt: '2026-11-01',
        notes: '',
        createdAt: '2026-11-01T00:00:00Z',
      },
    ];

    const next = suggestNextRecipient(members, meetings);
    expect(next?.id).toBe('m_3');
  });

  it('handles split contributions (two 250 EUR co-members + per-meeting split details)', () => {
    const members: Member[] = [
      {
        id: 'm_1',
        fullName: 'Solo Member',
        phone: '',
        role: 'member',
        rotationOrder: 1,
        isActive: true,
        contributionType: 'full',
        shareAmountCents: null,
        shareGroup: '',
        createdAt: '',
      },
      {
        id: 'm_2a',
        fullName: 'Alice Share',
        phone: '',
        role: 'member',
        rotationOrder: 2,
        isActive: true,
        contributionType: 'split',
        shareAmountCents: 25000,
        shareGroup: 'Seat #2',
        createdAt: '',
      },
      {
        id: 'm_2b',
        fullName: 'Bob Share',
        phone: '',
        role: 'member',
        rotationOrder: 2,
        isActive: true,
        contributionType: 'split',
        shareAmountCents: 25000,
        shareGroup: 'Seat #2',
        createdAt: '',
      },
    ];

    const meeting: Meeting = {
      id: 'mtg_split',
      meetingDate: '2026-12-13',
      title: 'Split Test',
      recipientMemberId: 'm_1',
      expectedSavingsPerMemberCents: 50000,
      expectedFoodPerMemberCents: 1000,
      recipientPaysSavings: true,
      recipientPaysFood: false,
      potPaidOut: false,
      potPaidOutAt: null,
      notes: '',
      createdAt: '',
    };

    const contributions: MeetingContribution[] = [
      {
        id: 'c1',
        meetingId: 'mtg_split',
        memberId: 'm_1',
        savingsPaidCents: 50000,
        foodPaidCents: 0,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [
          { name: 'Solo Member', amountCents: 30000 },
          { name: 'Co-Payer', amountCents: 20000 },
        ],
      },
      {
        id: 'c2',
        meetingId: 'mtg_split',
        memberId: 'm_2a',
        savingsPaidCents: 25000,
        foodPaidCents: 1000,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [],
      },
      {
        id: 'c3',
        meetingId: 'mtg_split',
        memberId: 'm_2b',
        savingsPaidCents: 25000,
        foodPaidCents: 1000,
        paidAt: '2026-12-13',
        note: '',
        splitDetails: [],
      },
    ];

    const summary = calculateMeetingSummary(meeting, members, contributions);
    // 500 + 250 + 250 = 1,000 EUR total expected & collected
    expect(summary.expectedPotCents).toBe(100000);
    expect(summary.collectedPotCents).toBe(100000);
    expect(summary.savingsPaidCount).toBe(3);
    expect(summary.memberStatuses[0].isSplitContribution).toBe(true);
    expect(summary.memberStatuses[1].isSplitContribution).toBe(true);
    expect(summary.memberStatuses[2].isSplitContribution).toBe(true);
  });
});
