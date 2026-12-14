import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { calculateLoanSummary } from '../domain/loanMath';
import { formatEur, parseIsoDate } from '../domain/money';
import { isBureauRole } from '../domain/permissions';
import type { Language, Loan, LoanRepayment, Member } from '../domain/types';

export { isBureauRole };

const CHANNEL_ID = 'loan-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Loan Repayment Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#14532D',
    });
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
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

export type AlertAudience = 'staff' | 'borrower';

/**
 * Schedules local on-device notifications for a loan:
 * - `alertDaysBefore` days before due date (default 7 days) at 09:00
 * - 1 day before due date at 09:00
 * - On the due date at 09:00
 *
 * Audience:
 * - 'borrower': personal reminder on the borrower's own phone
 * - 'staff': bureau follow-up reminder on a bureau/staff member's phone
 */
export async function scheduleLoanReminders(
  loan: Loan,
  repayments: LoanRepayment[],
  memberName: string,
  lang: Language,
  alertDaysBefore = 7,
  audience: AlertAudience = 'staff'
): Promise<string[]> {
  if (Platform.OS === 'web' || loan.status === 'repaid') return [];

  const granted = await ensureNotificationPermissions();
  if (!granted) return [];

  const summary = calculateLoanSummary(loan, repayments);
  if (summary.isFullyRepaid) return [];

  const amountText = formatEur(summary.remainingBalanceCents, lang);
  const due = parseIsoDate(loan.dueDate);
  const now = Date.now();

  const offsets = Array.from(new Set([alertDaysBefore, 1, 0])).sort((a, b) => b - a);
  const scheduledIds: string[] = [];

  for (const daysBefore of offsets) {
    const triggerDate = new Date(
      due.getFullYear(),
      due.getMonth(),
      due.getDate() - daysBefore,
      9,
      0,
      0,
      0
    );

    if (triggerDate.getTime() <= now + 10_000) continue;

    let title: string;
    let body: string;

    if (audience === 'borrower') {
      title =
        lang === 'fr'
          ? daysBefore === 0
            ? 'Votre prêt arrive à échéance aujourd’hui'
            : `Rappel : votre prêt arrive à échéance dans ${daysBefore}j`
          : daysBefore === 0
          ? 'Your loan is due today'
          : `Reminder: Your loan is due in ${daysBefore}d`;
      body =
        lang === 'fr'
          ? `Montant restant à rembourser : ${amountText} (échéance : ${loan.dueDate}).`
          : `Remaining balance to repay: ${amountText} (due ${loan.dueDate}).`;
    } else {
      title =
        lang === 'fr'
          ? daysBefore === 0
            ? `[Bureau] Échéance prêt aujourd'hui — ${memberName}`
            : `[Bureau] Rappel prêt (${daysBefore}j) — ${memberName}`
          : daysBefore === 0
          ? `[Bureau] Loan due today — ${memberName}`
          : `[Bureau] Loan due in ${daysBefore}d — ${memberName}`;
      body =
        lang === 'fr'
          ? `${memberName} doit rembourser ${amountText} d'ici le ${loan.dueDate}.`
          : `${memberName} owes ${amountText} remaining (due ${loan.dueDate}).`;
    }

    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: { loanId: loan.id, audience },
          ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: triggerDate,
        },
      });
      scheduledIds.push(id);
    } catch {
      // Skip if trigger scheduling fails on unsupported platform
    }
  }

  return scheduledIds;
}

/**
 * Re-syncs local notifications on this device for active loans:
 * - Bureau/Staff phones receive alerts for ALL active loans.
 * - Regular member phones receive personal alerts for THEIR OWN active loans (if currentMemberId matches).
 */
export async function rescheduleAllActiveLoans(
  loans: Loan[],
  repayments: LoanRepayment[],
  members: Member[],
  lang: Language,
  alertDaysBefore: number,
  onUpdatedIds: (loan: Loan, ids: string[]) => Promise<void>,
  deviceContext?: { staffMode: boolean; currentMemberId: string | null }
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    return;
  }

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const currentMember = deviceContext?.currentMemberId
    ? memberMap.get(deviceContext.currentMemberId)
    : undefined;
  const isStaffDevice =
    (deviceContext?.staffMode ?? true) || isBureauRole(currentMember?.role);

  for (const loan of loans) {
    if (loan.status !== 'active') continue;
    const isMyLoan =
      Boolean(deviceContext?.currentMemberId) &&
      loan.memberId === deviceContext?.currentMemberId;

    if (!isStaffDevice && !isMyLoan) {
      if (loan.notificationIds.length > 0) {
        await onUpdatedIds(loan, []);
      }
      continue;
    }

    const loanRepayments = repayments.filter((r) => r.loanId === loan.id);
    const audience: AlertAudience = isMyLoan && !isStaffDevice ? 'borrower' : 'staff';
    const ids = await scheduleLoanReminders(
      loan,
      loanRepayments,
      memberMap.get(loan.memberId)?.fullName ?? 'Member',
      lang,
      alertDaysBefore,
      audience
    );
    await onUpdatedIds(loan, ids);
  }
}
