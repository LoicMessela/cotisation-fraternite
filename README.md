# Cotisation Fraternité (MeetingBook)

A private, device-local Expo ledger for contributions, meetings, solidarity payments and loans.

**This hardening release is offline only.** Cloud sync, invitations, device role
sync and web ledger access are disabled. Installing it does **not** disable a
previously deployed Supabase project. Follow the
[legacy cloud quarantine runbook](docs/cloud-security.md) if one exists.

## Native setup

Use Node.js 24 and run `npm ci`. Build an installable native app with your trusted
Android or iOS build environment. For local development, use `npm run android`
or `npm run ios`. **Do not use Expo Go for the ledger:** it does not contain
this project's SQLCipher configuration. Do not use the cloud project or real
member data for developer testing.

On a clean protected native install:

1. Set a screen-lock code on the device. Unlock the app using the device prompt.
2. On the trusted custodian's device, explicitly set a fresh 8–12 digit owner
   PIN. The ledger is hidden until the owner or an authorized local bureau role
   is unlocked. Roles are local, not verified member identities.
3. Re-enter the PIN when the admin session expires or the app is backgrounded.
   Use an owner-only encrypted backup to back up or restore the book.
4. Sign out of the admin view when passing a device to someone else. Use a
   dedicated device; the bureau PIN grants access to the entire local ledger.
   Replacing or resetting the book invalidates the device's bureau PIN.

`npm run typecheck`, `npm test` and `npm audit` are safe on synthetic/local
inputs. The security workflow also runs the isolation SQL checks against a
disposable in-memory database.

## Existing ledgers: do not upgrade in place yet

The new app preserves a legacy plaintext database and refuses to replace it
with an empty encrypted book. It does not automatically migrate plaintext data
or read a device's old cloud snapshot. Do not uninstall the old release or clear
its data. See [local migration and release gates](docs/local-security.md).
