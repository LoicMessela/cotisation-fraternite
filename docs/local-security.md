# Local migration and release gates

The protected build is for a trusted custodian device. It is not a replacement
for authenticated, per-person cloud access. If the old Supabase service was used,
apply the cloud runbook before restoring real data anywhere. Installing the
client does not contain a deployed server.

## Preserve and rehearse before changing an existing installation

1. Stop creating edits on multiple devices. Reconcile which book is
   authoritative before restoring. Keep the original device and files intact.
2. Before an in-place upgrade, create an **encrypted** v1 backup on the original
   device under a fresh high-entropy passphrase. Store the file and passphrase
   separately in restricted storage. Do not send either in an email or chat.
3. On a second trusted device or an isolated, differently identified **native**
   build, create a new encrypted ledger, enroll its owner and import the v1
   encrypted backup. The importer refuses inconsistent data or unencrypted
   archives. For an incompatible book, stop and arrange assisted recovery;
   do not relax validation on real data. There is no automatic conversion of a
   plaintext SQLite ledger in this patch.
4. Compare members, meetings, every contribution type, payouts, loans and
   repayments against the original. Reconcile balances, dates and settlement
   statuses, then check persistence after process termination and reboot.
5. Export a v2 backup with a new strong passphrase. Verify a rehearsal restore
   into a separate clean instance. Rotate local roles. Retire original copies
   only after recovery succeeds and the owner approves a retention plan.

If a device already upgraded without an encrypted backup, retain its DB, WAL
and journals. Use an assisted, signed migration build after rehearsing against
a synthetic copy. **Do not uninstall, erase data, or copy a plaintext ledger
outside trusted custody.** No reusable sync secrets or account PINs migrate.

## Physical-device acceptance checks

- Use signed release builds on Android and, if offered, iOS. Check SQLCipher,
  backup exclusions and restore behavior, screen and app-switcher privacy,
  device authentication, secret storage, role expiry and deep-link guards.
- Exercise the native document picker and share/print chooser: after selection,
  regain owner access to restore; confirm only encrypted files leave the
  backup flow and no sensitive temporary copies persist. Ensure no names,
  phone numbers, member-level amounts, loan details or free text are in the
  aggregate share/print or generic lock-screen reminders.
- Verify a refused or interrupted restore preserves a prior usable ledger.
  Check that old sensitive scheduled notifications are removed on launch;
  app code cannot withdraw screenshots, forwarded exports, or already viewed
  notifications from other devices.
- Owner PIN loss with an existing ledger fails closed. Keep an encrypted backup
  and separate passphrase for recovery on a trusted clean device.

Audit logs and an end-to-end migration workflow remain prerequisites for a
future shared/cloud ledger. To reintroduce sync, design per-person identity,
revocation, minimized role-specific views, validated operations with
concurrency protection and append-only attribution before connecting any
real member data.
