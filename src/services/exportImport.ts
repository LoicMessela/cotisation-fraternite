import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Linking, Share } from 'react-native';
import { validateBackupJson } from '../domain/backupValidation';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackup,
} from '../domain/crypto';
import { calculateLoanSummary } from '../domain/loanMath';
import { calculateMeetingSummary } from '../domain/meetingMath';
import { formatDisplayDate, formatEur, todayIsoDate } from '../domain/money';
import { calculateSolidaritySummary } from '../domain/solidarityMath';
import type {
  AppSettings,
  BackupPayload,
  Loan,
  LoanRepayment,
  Meeting,
  MeetingContribution,
  Member,
  SolidarityContribution,
  SolidarityPayout,
} from '../domain/types';

export async function exportBackupToFile(
  payload: BackupPayload,
  passphrase?: string
): Promise<string> {
  const isEncrypted = Boolean(passphrase && passphrase.trim().length > 0);
  const filename = isEncrypted
    ? `meetingbook-encrypted-${todayIsoDate()}.json`
    : `meetingbook-backup-${todayIsoDate()}.json`;
  const content = isEncrypted
    ? encryptBackupPayload(payload, passphrase!.trim())
    : JSON.stringify(payload, null, 2);

  const file = new File(Paths.cache, filename);
  file.write(content);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export MeetingBook Backup',
      UTI: 'public.json',
    });
  }
  return file.uri;
}

export async function pickAndValidateBackupFile(): Promise<
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'encrypted'; rawJson: string }
  | { status: 'ok'; payload: BackupPayload }
> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { status: 'cancelled' };
  }

  try {
    const picked = new File(result.assets[0].uri);
    const raw = await picked.text();
    if (isEncryptedBackup(raw)) {
      return { status: 'encrypted', rawJson: raw };
    }
    const validation = validateBackupJson(raw);
    if (!validation.ok) {
      return { status: 'error', message: validation.error };
    }
    return { status: 'ok', payload: validation.payload };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to read selected file.',
    };
  }
}

export function decryptAndValidateBackup(
  rawJson: string,
  passphrase: string
): { ok: true; payload: BackupPayload } | { ok: false; error: string } {
  const decrypted = decryptBackupPayload(rawJson, passphrase.trim());
  if (!decrypted.ok) {
    return { ok: false, error: decrypted.error };
  }
  const validation = validateBackupJson(decrypted.json);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }
  return { ok: true, payload: validation.payload };
}

function displayNameForShare(fullName: string, firstNamesOnly?: boolean): string {
  if (!firstNamesOnly) return fullName;
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return fullName;
  return `${parts[0]} ${parts[1][0]}.`;
}

export function buildMeetingWhatsAppText(params: {
  meeting: Meeting;
  members: Member[];
  contributions: MeetingContribution[];
  solidarityContributions: SolidarityContribution[];
  solidarityPayouts: SolidarityPayout[];
  loans: Loan[];
  loanRepayments: LoanRepayment[];
  settings: AppSettings;
  firstNamesOnly?: boolean;
}): string {
  const {
    meeting,
    members,
    contributions,
    solidarityContributions,
    solidarityPayouts,
    loans,
    loanRepayments,
    settings,
    firstNamesOnly,
  } = params;

  const lang = settings.language;
  const isFr = lang === 'fr';
  const summary = calculateMeetingSummary(meeting, members, contributions);
  const year = Number(meeting.meetingDate.slice(0, 4)) || new Date().getFullYear();
  const solidarity = calculateSolidaritySummary(
    year,
    settings.annualSolidarityCents,
    members,
    solidarityContributions,
    solidarityPayouts
  );
  const recipient = members.find((m) => m.id === meeting.recipientMemberId);
  const activeLoans = loans.filter((l) => l.status === 'active');
  const activeLoansRemaining = activeLoans.reduce((sum, loan) => {
    const reps = loanRepayments.filter((r) => r.loanId === loan.id);
    return sum + calculateLoanSummary(loan, reps).remainingBalanceCents;
  }, 0);

  const lines: string[] = [];
  lines.push(`📘 *${settings.groupName}* — ${meeting.title}`);
  lines.push(`📅 ${formatDisplayDate(meeting.meetingDate, lang)}`);
  if (recipient) {
    lines.push(
      `🏆 ${isFr ? 'Bénéficiaire' : 'Recipient'}: *${displayNameForShare(
        recipient.fullName,
        firstNamesOnly
      )}* (${
        meeting.potPaidOut
          ? isFr
            ? 'Payé ✅'
            : 'Paid Out ✅'
          : isFr
          ? 'En attente ⏳'
          : 'Pending ⏳'
      })`
    );
  }
  lines.push('');
  lines.push(
    `💰 ${isFr ? 'Cotisation mensuelle' : 'Monthly Savings'}: *${formatEur(
      summary.collectedPotCents,
      lang
    )}* / ${formatEur(summary.expectedPotCents, lang)} (${summary.savingsPaidCount}/${
      summary.savingsExpectedCount
    })`
  );
  lines.push(
    `🍽️ ${isFr ? 'Nourriture' : 'Food Fund'}: *${formatEur(
      summary.collectedFoodCents,
      lang
    )}* / ${formatEur(summary.expectedFoodCents, lang)}`
  );
  lines.push(
    `🤝 ${isFr ? 'Solde total Caisse de secours' : 'Solidarity Pocket Total Balance'}: *${formatEur(
      solidarity.pocketBalanceCents,
      lang
    )}*`
  );
  lines.push(
    `🏦 ${isFr ? 'Prêts en cours' : 'Active Loans'}: ${activeLoans.length} (${formatEur(
      activeLoansRemaining,
      lang
    )})`
  );

  const unpaid = summary.memberStatuses.filter(
    (s) => s.savingsStatus === 'unpaid' || s.savingsStatus === 'partial'
  );
  if (unpaid.length > 0) {
    lines.push('');
    lines.push(isFr ? '⚠️ *Cotisations incomplètes :*' : '⚠️ *Pending Savings:*');
    for (const u of unpaid) {
      lines.push(
        `- ${displayNameForShare(u.member.fullName, firstNamesOnly)}: ${formatEur(
          u.paidSavingsCents,
          lang
        )} / ${formatEur(u.expectedSavingsCents, lang)}`
      );
    }
  } else {
    lines.push('');
    lines.push(
      isFr
        ? '✅ Tous les membres ont payé leur cotisation mensuelle.'
        : '✅ All members have paid their monthly savings.'
    );
  }

  return lines.join('\n');
}

export async function shareMeetingTextSummary(text: string): Promise<void> {
  await Share.share({ message: text });
}

export function buildLoanReminderMessage(params: {
  loan: Loan;
  repayments: LoanRepayment[];
  borrower: Member | undefined;
  staffMembers: Member[];
  settings: AppSettings;
}): string {
  const { loan, repayments, borrower, staffMembers, settings } = params;
  const lang = settings.language;
  const isFr = lang === 'fr';
  const summary = calculateLoanSummary(
    loan,
    repayments,
    todayIsoDate(),
    settings.alertDaysBefore
  );
  const borrowerName = borrower?.fullName ?? 'Member';
  const staffNames = staffMembers.map((m) => m.fullName).join(', ');

  const lines: string[] = [];
  lines.push(
    isFr
      ? `🔔 *${settings.groupName} — Rappel de Remboursement de Prêt*`
      : `🔔 *${settings.groupName} — Loan Repayment Alert*`
  );
  lines.push(`👤 ${isFr ? 'Emprunteur' : 'Borrower'}: *${borrowerName}*`);
  lines.push(
    `📅 ${isFr ? "Date d'échéance" : 'Due Date'}: *${formatDisplayDate(
      loan.dueDate,
      lang
    )}*`
  );
  lines.push(
    `💵 ${isFr ? 'Capital' : 'Principal'}: ${formatEur(summary.principalCents, lang)}`
  );
  lines.push(
    `📈 ${isFr ? 'Intérêts' : 'Interest'} (${Math.round(
      loan.ratePerPeriod * 100
    )}% / ${loan.periodMonths}m × ${summary.billedPeriods}): +${formatEur(
      summary.totalInterestCents,
      lang
    )}`
  );
  if (summary.totalRepaidCents > 0) {
    lines.push(
      `✅ ${isFr ? 'Déjà remboursé' : 'Already Repaid'}: -${formatEur(
        summary.totalRepaidCents,
        lang
      )}`
    );
  }
  lines.push(
    `💰 *${isFr ? 'Montant restant à payer' : 'Amount Due Remaining'}: ${formatEur(
      summary.remainingBalanceCents,
      lang
    )}*`
  );
  if (staffNames) {
    lines.push('');
    lines.push(
      isFr ? `📋 Copie Bureau : ${staffNames}` : `📋 Bureau CC: ${staffNames}`
    );
  }
  return lines.join('\n');
}

export async function sendWhatsAppMessage(
  message: string,
  phone?: string
): Promise<void> {
  const digits = (phone ?? '').replace(/[^\d]/g, '');
  if (digits.length >= 6) {
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
    const canOpen = await Linking.canOpenURL(url);
    if (canOpen) {
      await Linking.openURL(url);
      return;
    }
  }
  await Share.share({ message });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function exportMeetingPdf(params: {
  meeting: Meeting;
  members: Member[];
  contributions: MeetingContribution[];
  solidarityBalanceCents: number;
  settings: AppSettings;
}): Promise<string> {
  const { meeting, members, contributions, solidarityBalanceCents, settings } =
    params;
  const lang = settings.language;
  const isFr = lang === 'fr';
  const summary = calculateMeetingSummary(meeting, members, contributions);
  const recipient = members.find((m) => m.id === meeting.recipientMemberId);

  const rowsHtml = summary.memberStatuses
    .map(
      (s, idx) => {
        const splitText =
          s.contribution?.splitDetails && s.contribution.splitDetails.length > 1
            ? `${isFr ? 'Partagé' : 'Split'}: ${s.contribution.splitDetails
                .map((d) => `${escapeHtml(d.name)} (${formatEur(d.amountCents, lang)})`)
                .join(' + ')}`
            : s.isSplitContribution
            ? isFr
              ? 'Partagé'
              : 'Split'
            : isFr
            ? 'Plein'
            : 'Full';
        return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(s.member.fullName)}${
          s.isRecipient ? ` <strong>(${isFr ? 'Bénéficiaire' : 'Recipient'})</strong>` : ''
        }</td>
        <td>${splitText}</td>
        <td>${
          s.contribution?.paidAt
            ? escapeHtml(formatDisplayDate(s.contribution.paidAt, lang))
            : '—'
        }</td>
        <td>${
          s.savingsStatus === 'exempt'
            ? '—'
            : `${formatEur(s.paidSavingsCents, lang)} / ${formatEur(
                s.expectedSavingsCents,
                lang
              )}`
        }</td>
        <td>${
          s.foodStatus === 'exempt'
            ? '—'
            : `${formatEur(s.paidFoodCents, lang)} / ${formatEur(
                s.expectedFoodCents,
                lang
              )}`
        }</td>
      </tr>`;
      }
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 24px; color: #1E293B; }
          h1 { margin: 0 0 4px 0; color: #0F766E; font-size: 22px; }
          .meta { color: #475569; margin-bottom: 16px; font-size: 13px; }
          .cards { display: flex; gap: 12px; margin-bottom: 20px; }
          .card { flex: 1; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px; }
          .card-label { font-size: 11px; text-transform: uppercase; color: #64748B; }
          .card-val { font-size: 17px; font-weight: 700; margin-top: 4px; color: #0F172A; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          th, td { border-bottom: 1px solid #E2E8F0; padding: 8px; text-align: left; }
          th { background: #F1F5F9; color: #334155; font-weight: 600; }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(settings.groupName)} — ${escapeHtml(meeting.title)}</h1>
        <div class="meta">
          ${formatDisplayDate(meeting.meetingDate, lang)}
          ${
            recipient
              ? ` • ${isFr ? 'Bénéficiaire' : 'Recipient'}: ${escapeHtml(recipient.fullName)}`
              : ''
          }
        </div>
        <div class="cards">
          <div class="card">
            <div class="card-label">${isFr ? 'Cotisations' : 'Savings Pot'}</div>
            <div class="card-val">${formatEur(summary.collectedPotCents, lang)} / ${formatEur(
    summary.expectedPotCents,
    lang
  )}</div>
          </div>
          <div class="card">
            <div class="card-label">${isFr ? 'Nourriture' : 'Food Fund'}</div>
            <div class="card-val">${formatEur(summary.collectedFoodCents, lang)} / ${formatEur(
    summary.expectedFoodCents,
    lang
  )}</div>
          </div>
          <div class="card">
            <div class="card-label">${isFr ? 'Caisse de secours' : 'Solidarity Pocket'}</div>
            <div class="card-val">${formatEur(solidarityBalanceCents, lang)}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>${isFr ? 'Membre' : 'Member'}</th>
              <th>${isFr ? 'Type' : 'Type'}</th>
              <th>${isFr ? 'Date paiement' : 'Paid Date'}</th>
              <th>${isFr ? 'Cotisation' : 'Savings'}</th>
              <th>${isFr ? 'Nourriture' : 'Food'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html });
  const safeName = `meetingbook-${meeting.meetingDate}.pdf`;

  try {
    const dest = new File(Paths.cache, safeName);
    if (dest.exists) {
      dest.delete();
    }
    const src = new File(uri);
    src.copy(dest);

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(dest.uri, {
        mimeType: 'application/pdf',
        dialogTitle: `${meeting.title}.pdf`,
        UTI: 'com.adobe.pdf',
      });
      return dest.uri;
    }
  } catch {
    // In Expo Go on Android, Print.printToFileAsync writes outside the scoped
    // experience cache; fall back to Android's native Print / "Save as PDF" UI.
    await Print.printAsync({ html });
  }
  return uri;
}
