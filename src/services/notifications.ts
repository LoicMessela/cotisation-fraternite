import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { calculateLoanSummary } from '../domain/loanMath';
import { parseIsoDate, toIsoDate } from '../domain/money';
import type { Language, Loan, LoanRepayment } from '../domain/types';

// Used only to label bureau contacts in the loan detail screen, never for authorization.
export { isBureauRole } from '../domain/permissions';

const CHANNEL_ID = 'private-reminders-v2';
const REMINDERS = {
  en: { title: 'Reminder', body: 'Unlock the app to view details.' },
  fr: { title: 'Rappel', body: 'Déverrouillez l’application pour voir les détails.' },
} as const;

// This app only schedules local reminders. Recognize the new generic messages
// even when the OS strips custom data. Prior versions could include private details.
function isPrivateReminder(request: Notifications.NotificationRequest): boolean {
  const { title, body, data } = request.content;
  if (data && Object.keys(data).length > 0) return false;
  return Object.values(REMINDERS).some((message) => message.title === title && message.body === body);
}

Notifications.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const allowed = isPrivateReminder(request);
    return {
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: allowed,
      shouldShowList: allowed,
    };
  },
});

/** Run on startup, including while locked. Repeat on the next launch after OS failures. */
export async function clearLegacyLoanReminders(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  let cleared = true;
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    for (const request of pending) {
      if (isPrivateReminder(request)) continue;
      try {
        await Notifications.cancelScheduledNotificationAsync(request.identifier);
      } catch {
        cleared = false;
      }
    }
  } catch {
    cleared = false;
  }
  try {
    const delivered = await Notifications.getPresentedNotificationsAsync();
    for (const { request } of delivered) {
      if (isPrivateReminder(request)) continue;
      try {
        await Notifications.dismissNotificationAsync(request.identifier);
      } catch {
        cleared = false;
      }
    }
  } catch {
    cleared = false;
  }
  return cleared;
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.SECRET,
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    if (existing !== 'undetermined') return false;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch {
    // An OS permission failure must not block saving a financial record.
    return false;
  }
}

export async function cancelLoanReminders(notificationIds: string[]): Promise<void> {
  if (Platform.OS === 'web') return;
  for (const id of notificationIds) {
    try {
      await Notifications.cancelScheduledNotificationAsync(id);
    } catch {
      // Ignore already fired or missing notification IDs
    }
  }
}

/**
 * Authorization comes from the unlocked staff session, never the member picker.
 * No borrower identity, financial details, dates or record IDs in notification content.
 */
export async function scheduleLoanReminders(
  loan: Loan,
  repayments: LoanRepayment[],
  lang: Language,
  alertDaysBefore: number,
  verifiedStaff: boolean
): Promise<string[]> {
  if (Platform.OS === 'web' || verifiedStaff !== true) return [];
  if (calculateLoanSummary(loan, repayments).isFullyRepaid) return [];

  const due = parseIsoDate(loan.dueDate);
  if (toIsoDate(due) !== loan.dueDate) return [];
  let permitted = false;
  const offsets = Array.from(new Set([alertDaysBefore, 1, 0])).sort((a, b) => b - a);
  const scheduledIds: string[] = [];

  for (const daysBefore of offsets) {
    if (!Number.isSafeInteger(daysBefore) || daysBefore < 0) continue;
    const triggerDate = new Date(due.getFullYear(), due.getMonth(), due.getDate() - daysBefore, 9);
    if (!Number.isFinite(triggerDate.getTime()) || triggerDate.getTime() <= Date.now() + 10_000) {
      continue;
    }

    // Never ask for notification access if every reminder is already in the past.
    if (!permitted) {
      permitted = await ensureNotificationPermissions();
      if (!permitted) return [];
    }
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: lang === 'fr' ? REMINDERS.fr : REMINDERS.en,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
      });
      scheduledIds.push(id);
    } catch {
      // Skip if trigger scheduling fails on unsupported platform
    }
  }

  return scheduledIds;
}

/** Replace local schedules; neither a directory role nor an imported device preference grants access. */
export async function rescheduleAllActiveLoans(
  loans: Loan[],
  repayments: LoanRepayment[],
  lang: Language,
  alertDaysBefore: number,
  onUpdatedIds: (loan: Loan, ids: string[]) => Promise<void>,
  verifiedStaff: boolean
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    return;
  }

  for (const loan of loans) {
    const loanRepayments = repayments.filter((r) => r.loanId === loan.id);
    const settled = calculateLoanSummary(loan, loanRepayments).isFullyRepaid;
    const status = settled ? 'repaid' : 'active';
    const ids = !settled && verifiedStaff === true
      ? await scheduleLoanReminders(loan, loanRepayments, lang, alertDaysBefore, verifiedStaff)
      : [];
    if (ids.length || loan.notificationIds.length || loan.status !== status) {
      await onUpdatedIds({ ...loan, status }, ids);
    }
  }
}
