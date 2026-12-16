import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { MAX_FILE_BYTES, validateBackupJson, type ValidationResult } from '../domain/backupValidation';
import { decryptBackupPayload, encryptBackupPayload, isEncryptedBackup, randomHex } from '../domain/crypto';
import { calculateMeetingSummary } from '../domain/meetingMath';
import { formatDisplayDate, formatEur } from '../domain/money';
import type {
  AppSettings, BackupPayload, Loan, LoanRepayment, Meeting, MeetingContribution,
  Member, SolidarityContribution, SolidarityPayout,
} from '../domain/types';

export async function exportBackupToFile(payload: BackupPayload, passphrase: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Secure file sharing is not available.');
  const content = await encryptBackupPayload(payload, passphrase);
  const file = new File(Paths.cache, 'meetingbook-encrypted-' + randomHex(16) + '.json');
  try {
    file.write(content);
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Export encrypted MeetingBook backup',
      UTI: 'public.json',
    });
  } catch {
    throw new Error('Unable to share the encrypted backup.');
  } finally {
    if (file.exists) file.delete();
  }
}

export async function pickAndValidateBackupFile(): Promise<
  | { status: 'cancelled' }
  | { status: 'error'; message: string }
  | { status: 'encrypted'; rawJson: string }
> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain'],
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets?.length) return { status: 'cancelled' };
    const asset = result.assets[0];
    const picked = new File(asset.uri);
    // Never delete a provider URI or a user's original file.
    const cache = new Directory(Paths.cache, 'DocumentPicker');
    if (picked.parentDirectory.uri !== cache.uri) {
      return { status: 'error', message: 'Cannot access a private copy of this file.' };
    }
    try {
      if ((asset.size ?? 0) > MAX_FILE_BYTES || !picked.size || picked.size > MAX_FILE_BYTES) {
        return { status: 'error', message: 'The backup file is empty or too large.' };
      }
      const rawJson = await picked.text();
      if (!isEncryptedBackup(rawJson)) {
        return { status: 'error', message: 'Select an encrypted MeetingBook backup (v1 or v2).' };
      }
      return { status: 'encrypted', rawJson };
    } finally {
      if (picked.exists) picked.delete();
    }
  } catch {
    return { status: 'error', message: 'Could not open or clean up the selected file.' };
  }
}

export async function decryptAndValidateBackup(rawJson: string, passphrase: string): Promise<ValidationResult> {
  const decrypted = await decryptBackupPayload(rawJson, passphrase);
  return decrypted.ok ? validateBackupJson(decrypted.json) : decrypted;
}

interface MeetingReport {
  meeting: Meeting;
  members: Member[];
  contributions: MeetingContribution[];
  settings: AppSettings;
}

// Both share formats use this allowlist. No names, identifiers, free text,
// individual payment histories, other funds or unrelated loan balances.
function meetingTotals({ meeting, members, contributions, settings }: MeetingReport): string[] {
  const lang = settings.language;
  const fr = lang === 'fr';
  const summary = calculateMeetingSummary(meeting, members, contributions);
  return [
    (fr ? 'Réunion du ' : 'Meeting on ') + formatDisplayDate(meeting.meetingDate, lang),
    (fr ? 'Cotisations : ' : 'Savings: ') + formatEur(summary.collectedPotCents, lang) +
      ' / ' + formatEur(summary.expectedPotCents, lang),
    (fr ? 'Nourriture : ' : 'Food fund: ') + formatEur(summary.collectedFoodCents, lang) +
      ' / ' + formatEur(summary.expectedFoodCents, lang),
  ];
}

export function buildMeetingWhatsAppText(params: MeetingReport & {
  solidarityContributions: SolidarityContribution[];
  solidarityPayouts: SolidarityPayout[];
  loans: Loan[];
  loanRepayments: LoanRepayment[];
  firstNamesOnly?: boolean;
}): string {
  return meetingTotals(params).join('\n');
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
  return params.settings.language === 'fr'
    ? 'Un rappel est disponible. Consultez votre application pour en voir les détails.'
    : 'You have a reminder. Please check your app for details.';
}

export async function sendWhatsAppMessage(message: string, _phone?: string): Promise<void> {
  // Native chooser only. Never put a phone number or message into a URL.
  await shareMeetingTextSummary(message);
}

export async function exportMeetingPdf(
  params: MeetingReport & { solidarityBalanceCents: number }
): Promise<void> {
  const lines = meetingTotals(params).map(line => line
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const html = '<!doctype html><html><head><meta charset="utf-8">' +
    '<style>body{font-family:sans-serif;padding:32px;color:#1E293B}h1{color:#0F766E}</style>' +
    '</head><body><h1>' + lines[0] + '</h1><p>' + lines.slice(1).join('</p><p>') + '</p></body></html>';
  // Use the OS print/save UI; do not generate or retain a plaintext cache PDF.
  await Print.printAsync({ html });
}
