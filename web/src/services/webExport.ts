import { validateBackupJson } from '../domain/backupValidation';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackup,
} from '../domain/crypto';
import type { LoanSummary } from '../domain/loanMath';
import type { MeetingSummary } from '../domain/meetingMath';
import { formatDisplayDate, formatEur, todayIsoDate } from '../domain/money';
import type { BackupPayload, Language, Loan, Meeting } from '../domain/types';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadEncryptedBackup(
  payload: BackupPayload,
  passphrase: string
): Promise<void> {
  const content = await encryptBackupPayload(payload, passphrase);
  const filename = `cotisation-fraternite-backup-${todayIsoDate()}.json`;
  const blob = new Blob([content], { type: 'application/json' });
  triggerBlobDownload(blob, filename);
}

export type ReadBackupFileResult =
  | { status: 'encrypted'; rawJson: string }
  | { status: 'plain'; payload: BackupPayload }
  | { status: 'error'; message: string };

export async function readBackupFile(file: File): Promise<ReadBackupFileResult> {
  try {
    const rawJson = await file.text();
    if (isEncryptedBackup(rawJson)) {
      return { status: 'encrypted', rawJson };
    }
    const validated = validateBackupJson(rawJson);
    if (!validated.ok) {
      return { status: 'error', message: validated.error };
    }
    return { status: 'plain', payload: validated.payload };
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to read backup file',
    };
  }
}

export async function decryptAndValidateBackup(
  rawJson: string,
  passphrase: string
): Promise<{ ok: true; payload: BackupPayload } | { ok: false; error: string }> {
  const dec = await decryptBackupPayload(rawJson, passphrase);
  if (!dec.ok) return { ok: false, error: dec.error };
  return validateBackupJson(dec.json);
}

export function buildMeetingWhatsAppText(
  groupName: string,
  meeting: Meeting,
  summary: MeetingSummary,
  recipientName: string,
  lang: Language,
  pocketBalanceCents?: number
): string {
  const isFr = lang === 'fr';
  const lines: string[] = [
    `${groupName} — ${meeting.title}`,
    `${isFr ? 'Date' : 'Date'}: ${formatDisplayDate(meeting.meetingDate, lang)}`,
    `${isFr ? 'Bénéficiaire / Hôte' : 'Recipient / Host'}: ${recipientName || '—'}`,
    '',
    `${isFr ? 'Cotisations' : 'Savings pot'}: ${formatEur(summary.collectedPotCents, lang)} / ${formatEur(summary.expectedPotCents, lang)} (${summary.savingsPaidCount}/${summary.savingsExpectedCount})`,
    `${isFr ? 'Nourriture' : 'Food fund'}: ${formatEur(summary.collectedFoodCents, lang)} / ${formatEur(summary.expectedFoodCents, lang)} (${summary.foodPaidCount}/${summary.foodExpectedCount})`,
    `${isFr ? 'Cagnotte remise' : 'Pot paid out'}: ${
      meeting.potPaidOut
        ? isFr
          ? 'Oui'
          : 'Yes'
        : isFr
          ? 'En attente'
          : 'Pending'
    }`,
  ];

  if (typeof pocketBalanceCents === 'number') {
    lines.push(
      `${isFr ? 'Solde caisse de secours' : 'Solidarity pocket balance'}: ${formatEur(pocketBalanceCents, lang)}`
    );
  }

  lines.push('', isFr ? 'Détail des cotisations:' : 'Member checklist:');
  for (const ms of summary.memberStatuses) {
    const modeTag = ms.isSplitContribution
      ? isFr
        ? ' [Partagé]'
        : ' [Split]'
      : '';
    const dateTag = ms.contribution?.paidAt
      ? ` (${formatDisplayDate(ms.contribution.paidAt, lang)})`
      : '';
    const statusText =
      ms.savingsStatus === 'paid'
        ? isFr
          ? 'Payé'
          : 'Paid'
        : ms.savingsStatus === 'partial'
          ? `${formatEur(ms.paidSavingsCents, lang)} / ${formatEur(ms.expectedSavingsCents, lang)}`
          : ms.savingsStatus === 'exempt'
            ? isFr
              ? 'Hôte'
              : 'Host'
            : isFr
              ? 'Impayé'
              : 'Unpaid';
    lines.push(`- ${ms.member.fullName}${modeTag}: ${statusText}${dateTag}`);
  }

  return lines.join('\n');
}

export function buildLoanReminderMessage(
  groupName: string,
  memberName: string,
  loan: Loan,
  summary: LoanSummary,
  lang: Language,
  audience: 'borrower' | 'bureau'
): string {
  const isFr = lang === 'fr';
  const remaining = formatEur(summary.remainingBalanceCents, lang);
  const due = formatDisplayDate(loan.dueDate, lang);

  if (audience === 'borrower') {
    return isFr
      ? `${groupName} — Rappel de remboursement\nBonjour ${memberName}, votre prêt arrive à échéance le ${due}. Montant restant : ${remaining}.`
      : `${groupName} — Loan repayment reminder\nHello ${memberName}, your loan is due on ${due}. Remaining balance: ${remaining}.`;
  }

  return isFr
    ? `[Bureau] ${groupName} — Suivi prêt\nEmprunteur : ${memberName}\nÉchéance : ${due}\nReste à rembourser : ${remaining}`
    : `[Bureau] ${groupName} — Loan follow-up\nBorrower: ${memberName}\nDue date: ${due}\nRemaining balance: ${remaining}`;
}

export async function shareTextOrWhatsApp(
  message: string,
  phone?: string
): Promise<'whatsapp' | 'share' | 'clipboard'> {
  const digits = (phone ?? '').replace(/[^\d]/g, '');
  if (digits.length >= 6 && typeof window !== 'undefined') {
    const url = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    return 'whatsapp';
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: message });
      return 'share';
    } catch {
      // Fall through to clipboard or WhatsApp
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(message);
    return 'clipboard';
  }

  if (typeof window !== 'undefined') {
    window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener,noreferrer'
    );
    return 'whatsapp';
  }

  return 'clipboard';
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDateCompact(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function nextIsoDay(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Generates a valid RFC 5545 .ics calendar event for a loan due date
 * with 7-day and 1-day VALARM reminders.
 */
export function generateLoanCalendarIcs(
  loan: Loan,
  summary: LoanSummary,
  memberName: string,
  groupName: string,
  lang: Language
): string {
  const isFr = lang === 'fr';
  const remaining = formatEur(summary.remainingBalanceCents, lang);
  const dtStart = formatIcsDateCompact(loan.dueDate);
  const dtEnd = formatIcsDateCompact(nextIsoDay(loan.dueDate));
  const nowStamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const eventSummary = isFr
    ? `${groupName} — Échéance prêt (${memberName})`
    : `${groupName} — Loan due (${memberName})`;

  const description = isFr
    ? `Remboursement de prêt pour ${memberName}. Reste à rembourser : ${remaining}.`
    : `Loan repayment due for ${memberName}. Remaining balance: ${remaining}.`;

  const alarm7 = isFr
    ? `Rappel 7 jours : échéance prêt ${memberName} (${remaining})`
    : `7-day reminder: loan due for ${memberName} (${remaining})`;

  const alarm1 = isFr
    ? `Rappel demain : échéance prêt ${memberName} (${remaining})`
    : `1-day reminder: loan due tomorrow for ${memberName} (${remaining})`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cotisation Fraternite//Meeting Book PWA//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:loan-${loan.id}@cotisation-fraternite.local`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escapeIcsText(eventSummary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-P7D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(alarm7)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(alarm1)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}

export function downloadLoanCalendarIcs(
  loan: Loan,
  summary: LoanSummary,
  memberName: string,
  groupName: string,
  lang: Language
): void {
  const ics = generateLoanCalendarIcs(loan, summary, memberName, groupName, lang);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  triggerBlobDownload(blob, `loan-reminder-${loan.dueDate}.ics`);
}

export function printMeetingPdf(
  groupName: string,
  meeting: Meeting,
  summary: MeetingSummary,
  recipientName: string,
  lang: Language,
  pocketBalanceCents?: number
): void {
  if (typeof window === 'undefined') return;
  const isFr = lang === 'fr';

  const rowsHtml = summary.memberStatuses
    .map((ms) => {
      const modeLabel = ms.isSplitContribution
        ? isFr
          ? 'Partagé'
          : 'Split'
        : isFr
          ? 'Plein'
          : 'Full';
      const splitNote =
        ms.contribution && ms.contribution.splitDetails.length > 0
          ? `<div class="sub">${ms.contribution.splitDetails
              .map((s) => `${escapeHtml(s.name)} (${escapeHtml(formatEur(s.amountCents, lang))})`)
              .join(' · ')}</div>`
          : '';
      const paidDate = ms.contribution?.paidAt
        ? escapeHtml(formatDisplayDate(ms.contribution.paidAt, lang))
        : '—';

      return `
        <tr>
          <td>#${ms.member.rotationOrder}</td>
          <td>
            <div class="name">${escapeHtml(ms.member.fullName)}</div>
            ${splitNote}
          </td>
          <td>${escapeHtml(modeLabel)}</td>
          <td class="num">${escapeHtml(formatEur(ms.paidSavingsCents, lang))}</td>
          <td class="num">${escapeHtml(formatEur(ms.paidFoodCents, lang))}</td>
          <td class="num">${paidDate}</td>
        </tr>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(groupName)} — ${escapeHtml(meeting.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1A1916; background: #F7F5F0; margin: 0; padding: 28px; }
    .sheet { max-width: 780px; margin: 0 auto; background: #FFFFFF; border: 1px solid rgba(26,25,22,0.12); border-radius: 16px; padding: 28px; }
    h1 { font-size: 22px; font-weight: 600; margin: 0 0 4px; color: #1A1916; }
    .meta { font-size: 13px; color: #57534E; margin-bottom: 20px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { background: #F7F5F0; border: 1px solid rgba(26,25,22,0.09); border-radius: 10px; padding: 12px; }
    .kpi-label { font-size: 12px; color: #57534E; margin-bottom: 4px; }
    .kpi-val { font-size: 18px; font-weight: 600; color: #14532D; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; font-weight: 600; color: #57534E; border-bottom: 1px solid rgba(26,25,22,0.14); padding: 8px 6px; }
    td { border-bottom: 1px solid rgba(26,25,22,0.08); padding: 9px 6px; vertical-align: top; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .name { font-weight: 500; }
    .sub { font-size: 11px; color: #857F76; margin-top: 2px; }
    @media print { body { background: #FFFFFF; padding: 0; } .sheet { border: none; border-radius: 0; padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>${escapeHtml(groupName)} — ${escapeHtml(meeting.title)}</h1>
    <div class="meta">
      ${escapeHtml(formatDisplayDate(meeting.meetingDate, lang))} ·
      ${escapeHtml(isFr ? 'Bénéficiaire / Hôte' : 'Recipient / Host')}: ${escapeHtml(recipientName || '—')} ·
      ${escapeHtml(meeting.potPaidOut ? (isFr ? 'Cagnotte remise' : 'Pot paid out') : isFr ? 'En attente de remise' : 'Pending payout')}
    </div>
    <div class="kpis">
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isFr ? 'Cotisations' : 'Savings pot')}</div>
        <div class="kpi-val">${escapeHtml(formatEur(summary.collectedPotCents, lang))} / ${escapeHtml(formatEur(summary.expectedPotCents, lang))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isFr ? 'Nourriture' : 'Food fund')}</div>
        <div class="kpi-val">${escapeHtml(formatEur(summary.collectedFoodCents, lang))} / ${escapeHtml(formatEur(summary.expectedFoodCents, lang))}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">${escapeHtml(isFr ? 'Caisse de secours' : 'Solidarity pocket')}</div>
        <div class="kpi-val">${typeof pocketBalanceCents === 'number' ? escapeHtml(formatEur(pocketBalanceCents, lang)) : '—'}</div>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>${escapeHtml(isFr ? 'Membre' : 'Member')}</th>
          <th>${escapeHtml(isFr ? 'Type' : 'Type')}</th>
          <th class="num">${escapeHtml(isFr ? 'Cotisation' : 'Savings')}</th>
          <th class="num">${escapeHtml(isFr ? 'Nourriture' : 'Food')}</th>
          <th class="num">${escapeHtml(isFr ? 'Date paiement' : 'Paid date')}</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const printWin = window.open('', '_blank', 'width=860,height=900');
  if (printWin) {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  }
}
