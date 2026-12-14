# MeetingBook

Offline-first Android ledger app built with **Expo (React Native)**, **TypeScript**, and **SQLite** for managing a rotating savings & credit meeting (12–14 members).

## Features
- **100% On-Device Storage**: Powered by `expo-sqlite` (WAL mode) — works completely offline with no cloud server.
- **Monthly Meeting Ledger**: Track 500 € monthly savings (e.g., 14 × 500 € = 7,000 € pot), 10 € food contributions, partial payments, pot payout confirmation, and member rotation order.
- **Bereavement / Solidarity Pocket**: Track 250 € annual fees (including partial installments), log bereavement support disbursements, and monitor the live pocket balance.
- **Member Loans & On-Device Alerts**: Simple interest calculator (`5%` every `2 months`), live repayment simulator, partial repayment tracking, and automatic local Android notifications (7 days before, 1 day before, and on the due date).
- **WhatsApp, PDF & JSON Backup Sharing**: Share meeting summaries to WhatsApp, export printable PDF reports, and export/import a `.json` book file so members can view records on their own phones (with a Read-Only Member Mode toggle).
- **Bilingual UI**: Instant English / Français toggle in Settings.

## Getting Started

```bash
cd C:\Users\User\Documents\meeting-book-app
npm install
npm run start
```

- Scan the QR code with **Expo Go** on Android, or press `a` to launch on an Android emulator.
- Tip: Open **Settings → Load 14-Member Sample Book** to explore all features with realistic sample data.

## Build an Installable Android APK (EAS Build)

```bash
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

## Verification Commands

```bash
npm test          # Run Vitest financial & backup unit tests
npm run typecheck # Run TypeScript strict typecheck
```
