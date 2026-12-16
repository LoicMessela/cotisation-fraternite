# Retiring cloud sync safely

This release is **offline only**. A new installation does not need Supabase.
There is no new sync API. Installing this app does **not** disable an existing
server, sign out old clients, recall copies already downloaded or reconcile
conflicting ledgers.

## Operator checklist for an existing deployment

1. **Confirm scope and stop traffic.** Use an approved maintenance window in the
   dedicated Cotisation Fraternité project. Block client access at the gateway
   (including Realtime), drain active requests and stop writers and old release
   jobs. Keep access closed until verification succeeds. Identify the authoritative
   ledger and preserve any unsynced device changes separately. Do not send raw
   books, tokens or PIN material in a support ticket.
2. **Preserve a rollback point.** As a trusted administrator, take an encrypted,
   access-restricted, restorable backup including data, DDL, roles, grants,
   policies and publication configuration. Record the time and row counts of
   both tables. Test recovery on an isolated clone with no external API, jobs,
   replication or outbound traffic. Rehearse steps 3–5 there first.
3. **Check assumptions.** The original installation has two tables
   (`public.groups`, `public.group_devices`), five functions and a direct
   `supabase_realtime` publication entry for groups. Confirm the original object
   owner can modify that publication. Do not expose `cotisation_archive` via any
   API. Review extra views, wrappers, copies, subscriptions, privileged identities
   and alternative schemas separately; this migration only handles the repository's
   objects. Never run it on a shared project by matching names alone.
4. **Apply manually as the original owner.** Run the entire
   [schema.sql](../supabase/schema.sql) in one SQL Editor session. It locks and
   moves existing tables and functions into the restricted archive without copying
   or deleting rows. It removes direct Realtime membership, revokes non-owner
   grants, forces restrictive deny-all row security, demotes the old functions to
   invoker rights and requests a PostgREST schema reload. The original routines
   are retained solely for forensic recovery; they are not usable sync endpoints.
   On error, roll back any open transaction and keep the gateway closed:
   **the previous server state may still be active**. Resolve ownership,
   unexpected objects, additional publications or lock contention before retrying.
5. **Verify independently.** Run [verify-quarantine.sql](../supabase/verify-quarantine.sql)
   as the same owner. Expect `PASS: offline quarantine`, **2 tables and 5 routines**
   for the complete original schema, or **0 and 0** on a clean database. Investigate
   any count mismatch, even with PASS. Compare archived row counts against the
   backup using a trusted backup administrator allowed to bypass RLS; ordinary
   roles, including a non-bypass owner, should not see the rows. Inspect API
   metadata and confirm no legacy routes or replication feeds remain. A catalog
   check is not an end-to-end hosted Supabase test.
6. **Keep the old service retired.** Disable anonymous sign-ins for this dedicated
   project, revoke obsolete sessions, close remaining subscriptions and review
   access and export logs. Treat previously shared PINs and invitation codes as
   compromised: retire them, reset reused credentials through trusted channels and
   rotate any exposed server secrets. Preserve evidence and assess possible prior
   disclosure with the data owner. Retain the archive and backups under restricted
   administrative access according to the agreed retention policy.

## Recovery, not public reactivation

Before commit, `ROLLBACK` restores the prior state. After commit, restore the
verified pre-change backup to a separate network-isolated database at the recorded
checkpoint. Compare both tables, function metadata, grants, policies and publication
definitions with the inventory. Preserve the quarantined source until reconciliation
is signed off. Recover only approved records into a replacement system. **Never
route clients to the restored legacy API** or rerun the previous schema against the
live archive. The migration cannot reverse third-party downloads, session revocation
or credential rotation.

A replacement sync service needs server-owned membership and roles, revocable
expiring invitations, per-user minimum data access, no distribution of credential
verifiers, server-validated operations with concurrency and deletion controls,
and independent authorization and privacy testing before reactivation.

## Repeatable local test

From the repository root in a POSIX shell, install the test engine in a disposable
directory, not the mobile app. The test only opens in-memory PostgreSQL with
synthetic data. It requires no network after package installation and accepts no
database URL.

```sh
testdir="$(mktemp -d)"
npm install --prefix "$testdir" --no-audit --no-fund --ignore-scripts @electric-sql/pglite@0.6.3
NODE_PATH="$testdir/node_modules" node supabase/tests/quarantine.cjs
```

This checks fresh and existing schemas, repeated application, preservation of a
linked pair of rows, grants and RLS, RPC and publication status, transaction
rollback for an unexpected publication, and detection of a conflicting table.
It does not connect to production or verify the settings of a hosted project.
