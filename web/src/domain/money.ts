import type { Language } from './types';

// Shared with the backup validator. Leave room for aggregate balances and interest.
export const MAX_AMOUNT_CENTS = 100_000_000_000;

const EUR_FORMATTERS = new Map<string, Intl.NumberFormat>();
const DATE_FORMATTERS = new Map<string, Intl.DateTimeFormat>();

function getEurFormatter(lang: Language, hasDecimals: boolean): Intl.NumberFormat {
  const key = `${lang}:${hasDecimals ? '2' : '0'}`;
  let formatter = EUR_FORMATTERS.get(key);
  if (!formatter) {
    const locale = lang === 'fr' ? 'fr-FR' : 'en-IE';
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: hasDecimals ? 2 : 0,
    });
    EUR_FORMATTERS.set(key, formatter);
  }
  return formatter;
}

function getDateFormatter(lang: Language): Intl.DateTimeFormat {
  let formatter = DATE_FORMATTERS.get(lang);
  if (!formatter) {
    const locale = lang === 'fr' ? 'fr-FR' : 'en-GB';
    formatter = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    DATE_FORMATTERS.set(lang, formatter);
  }
  return formatter;
}

/**
 * Formats integer cents into a clean Euro string (e.g., 700000 -> "7,000 €" or "7 000 €").
 * Shows decimals only when cents are non-zero (e.g., 5025 -> "50.25 €").
 */
export function formatEur(cents: number, lang: Language = 'en'): string {
  const euros = cents / 100;
  const hasDecimals = Math.abs(cents % 100) !== 0;
  return `${getEurFormatter(lang, hasDecimals).format(euros)} €`;
}

/**
 * Parses a user-entered Euro amount string (supports "." or "," decimals) into integer cents.
 * Returns null if invalid or negative.
 */
export function parseEurToCents(input: string): number | null {
  const cleaned = input.trim();
  // Accept French thousands separators, but not a stray space within a number.
  const parts = /^(\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(cleaned);
  if (!parts) return null;
  const whole = parts[1].replace(/\s/g, '');
  const fraction = (parts[2] ?? '').padEnd(2, '0');
  // Parse integer cents directly, without floating-point multiplication.
  const cents = Number(whole + fraction);
  return Number.isSafeInteger(cents) && cents <= MAX_AMOUNT_CENTS ? cents : null;
}

/**
 * Returns today's date in YYYY-MM-DD local time.
 */
export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses YYYY-MM-DD safely in local midnight (avoids UTC timezone shifts).
 */
export function parseIsoDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

/**
 * Formats a Date into YYYY-MM-DD.
 */
export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats YYYY-MM-DD into a human-friendly date in EN or FR.
 */
export function formatDisplayDate(isoDate: string, lang: Language = 'en'): string {
  if (!isoDate) return '';
  const date = parseIsoDate(isoDate);
  return getDateFormatter(lang).format(date);
}

/**
 * Adds calendar months to a YYYY-MM-DD date, clamping day-of-month safely (e.g., Jan 31 + 1m -> Feb 28).
 */
export function addMonthsIso(isoDate: string, monthsToAdd: number): string {
  const base = parseIsoDate(isoDate);
  const targetMonthIndex = base.getMonth() + monthsToAdd;
  const targetYear = base.getFullYear() + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const day = Math.min(base.getDate(), maxDayInMonth);
  return toIsoDate(new Date(targetYear, normalizedMonth, day));
}

/**
 * Whole days difference from dateA to dateB (dateB - dateA).
 */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((b.getTime() - a.getTime()) / msPerDay);
}
