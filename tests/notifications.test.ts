import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Loan, LoanRepayment } from '../src/domain/types';
import {
  clearLegacyLoanReminders,
  rescheduleAllActiveLoans,
  scheduleLoanReminders,
} from '../src/services/notifications';

const api = vi.hoisted(() => ({
  AndroidNotificationVisibility: { SECRET: 3 },
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: vi.fn(),
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  scheduleNotificationAsync: vi.fn(),
  cancelAllScheduledNotificationsAsync: vi.fn(),
  getAllScheduledNotificationsAsync: vi.fn(),
  getPresentedNotificationsAsync: vi.fn(),
  cancelScheduledNotificationAsync: vi.fn(),
  dismissNotificationAsync: vi.fn(),
}));

vi.mock('expo-notifications', () => api);
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

const loan: Loan = {
  id: 'loan-private', memberId: 'member-private', principalCents: 100000,
  startDate: '2026-01-01', dueDate: '2026-03-01', ratePerPeriod: 0.05, periodMonths: 2,
  plannedPeriods: 1, status: 'active', notificationIds: ['old-id'], notes: 'Private note',
  createdAt: '2026-01-01T00:00:00Z',
};

describe('local reminder privacy', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 1));
    api.getPermissionsAsync.mockResolvedValue({ status: 'granted' });
    api.scheduleNotificationAsync.mockResolvedValue('scheduled-id');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('neither prompts for permissions nor schedules reminders without verified staff', async () => {
    const update = vi.fn();
    expect(await scheduleLoanReminders(loan, [], 'en', 7, false)).toEqual([]);
    await rescheduleAllActiveLoans([loan], [], 'en', 7, update, false);
    expect(api.cancelAllScheduledNotificationsAsync).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledWith(loan, []);
    expect(api.getPermissionsAsync).not.toHaveBeenCalled();
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it.each([
    ['en', 'Reminder', 'Unlock the app to view details.'],
    ['fr', 'Rappel', 'Déverrouillez l’application pour voir les détails.'],
  ] as const)('uses only generic %s text, no payload and a private Android channel', async (lang, title, body) => {
    const ids = await scheduleLoanReminders(loan, [], lang, 7, true);
    expect(ids).toHaveLength(3);
    expect(api.setNotificationChannelAsync).toHaveBeenCalledWith(
      'private-reminders-v2',
      expect.objectContaining({ lockscreenVisibility: api.AndroidNotificationVisibility.SECRET })
    );
    for (const [request] of api.scheduleNotificationAsync.mock.calls) {
      expect(request.content).toStrictEqual({ title, body });
      expect(request.trigger.channelId).toBe('private-reminders-v2');
    }
  });

  it('schedules no alerts for a settled loan even if the cached status is active', async () => {
    const paid: LoanRepayment = {
      id: 'payment', loanId: loan.id, amountCents: 105000, paidAt: '2026-01-25', note: '',
    };
    const update = vi.fn();
    await rescheduleAllActiveLoans([loan], [paid], 'en', 7, update, true);
    expect(update).toHaveBeenCalledWith({ ...loan, status: 'repaid' }, []);
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('does not re-prompt a user who declined reminders', async () => {
    api.getPermissionsAsync.mockResolvedValueOnce({ status: 'denied' });
    expect(await scheduleLoanReminders(loan, [], 'fr', 7, true)).toEqual([]);
    expect(api.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('does not ask for permissions if all triggers are in the past', async () => {
    vi.setSystemTime(new Date(2026, 3, 5));
    expect(await scheduleLoanReminders(loan, [], 'fr', 7, true)).toEqual([]);
    expect(api.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('returns no reminders if OS permission checks fail', async () => {
    api.getPermissionsAsync.mockRejectedValueOnce(new Error('Unavailable'));
    expect(await scheduleLoanReminders(loan, [], 'fr', 7, true)).toEqual([]);
    expect(api.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('continues cleanup and allows a retry after OS errors', async () => {
    api.getAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('Unavailable'));
    api.getPresentedNotificationsAsync.mockResolvedValueOnce([
      { request: { identifier: 'old', content: { title: 'Legacy message' } } },
    ]);
    expect(await clearLegacyLoanReminders()).toBe(false);
    expect(api.dismissNotificationAsync).toHaveBeenCalledWith('old');
  });

  it('removes pending and delivered legacy alerts while retaining generic ones', async () => {
    const old = { identifier: 'legacy', content: { data: { loanId: loan.id } } };
    const safe = {
      identifier: 'safe',
      content: { title: 'Reminder', body: 'Unlock the app to view details.' },
    };
    api.getAllScheduledNotificationsAsync.mockResolvedValueOnce([old, safe]);
    api.getPresentedNotificationsAsync.mockResolvedValueOnce([{ request: old }, { request: safe }]);
    expect(await clearLegacyLoanReminders()).toBe(true);
    expect(api.cancelScheduledNotificationAsync.mock.calls).toEqual([['legacy']]);
    expect(api.dismissNotificationAsync.mock.calls).toEqual([['legacy']]);
  });
});
