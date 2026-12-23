# Development auth cutover checklist

This is for the existing development database with the user's previously mapped 1,816 users/passwords. It is not the production/RDS runbook. No SQL was committed or environment switched while preparing these files.

## Files to use

- `sql/dev_auth_preflight.sql`: read-only inspection; returns counts/definitions, never hashes or tokens.
- `sql/dev_auth_cutover.sql`: coordinated 005–011 in a single transaction, with assertions and final ROLLBACK. Each source section includes its SHA256. Do not run the source migrations again after committing the bundle.

| Existing script | Action for this dev database |
| --- | --- |
| schema.sql, 001, 002 | Skip. Fresh/historical setup and alias staging are not needed. |
| 003 | Skip. The user already committed consolidation and confirmed 1,816 passwords. |
| 004 | Defer. Optional removal of obsolete tables after acceptance; keep them for now. |
| 005 | Included: repoint public foreign keys and CRM identity lookup to public.auth_users. |
| 006 | Included: replace Supabase session functions/policy expressions with custom session checks. |
| 007 | Included: create public.users side effect for future custom accounts; no profile/payment/credit grant. |
| 008 | Included: existing profile-edit fields missing in the dev clone. |
| 009 | Included: atomic recording credits; inserts charge once, replacements do not. |
| 010 | Included: existing Step2 regeneration counters. |
| 011 | Included: email-keyed CRM foreign keys cascade when email correction changes the parent email. |
| 012 | Skip. Only for a fresh empty target; must never overwrite mapped/current credentials. |

## 1. Prepare a controlled dev window

- [ ] Confirm this is development using your DB client connection details and the first preflight result. Stop if the database is production or uncertain.
- [ ] Back up the dev database, including schema/functions/policies, auth tables and business tables. A committed DDL transaction cannot be undone with ROLLBACK afterward.
- [ ] Stop old and new application writes for the actual cutover. Pause scheduled CRM synchronization and other writers that still use Supabase Auth/PostgREST. Record their configuration for later recovery; do not delete jobs. The two reported sync cron jobs are external to the frontend.
- [ ] Keep the application unavailable throughout SQL + mode switch + initial checks. Legacy mode must not continue creating accounts or changing passwords after the snapshot was mapped.

## 2. Run the read-only preflight

Open `sql/dev_auth_preflight.sql` in the SQL editor for that development connection and execute the whole file.

Expected baseline from earlier verification: 1,816 users/passwords, 12 admins and 2 super-admins; 10 public foreign keys still pointed to auth.users. Counts can legitimately change since then. Investigate changes; do not force them back to those numbers.

Required gates:

- [ ] `unmapped_source_users` is zero. New Supabase accounts since mapping need deliberate incremental mapping first; do not rerun 003 or 012.
- [ ] Review identity/password difference counts before switching. If either side has changed since mapping, reconcile the affected accounts using the intended authority. Never blindly overwrite newer custom passwords. Counts compare the source to the target; they do not choose which is correct.
- [ ] Confirm required business tables, current trigger bindings and their definitions match this application. Failed statements or unexpected constraints are blockers, not permission to delete rows or relax checks.
- [ ] Confirm the intended backend runtime role can access required tables/functions under the actual RLS/grants. The dev owner connection used for earlier checks does not prove a least-privilege role will work. Script 006 preserves policy roles; it does not create/grant the RDS runtime roles. `digital_resume_service` in its role helper is a real DB role, not a Supabase API key.
- [ ] Record the missing `azure_token_usage` dependency with the migration owner. Core auth does not need that table, but AI usage logging cannot be accepted as complete without its actual schema/grants. Do not invent its DDL from assumptions.

## 3. Dry-run the coordinated bundle

- [ ] Open `sql/dev_auth_cutover.sql`, confirm its final statement is ROLLBACK, then execute the entire file in one SQL-editor run. Do not execute selected sections in isolation.
- [ ] Require the final success message and inspect unchanged user/password counts. Any exception means the whole transaction must be rolled back. If the SQL client leaves a transaction aborted, execute ROLLBACK before retrying.
- [ ] Run preflight again: the original FK counts, credit-function definition/version and CRM constraints must be restored after the dry run. No cutover changes should persist.

The existing `backend/scripts/verify-auth-reference-cutover.mts` additionally tests synthetic onboarding/roles/credits/resume/recording/email correction against dev and always rolls back. Its previous run passed. Optional repeat from backend: `node --import tsx scripts/verify-auth-reference-cutover.mts`. It requires local DATABASE_URL and briefly takes schema locks; mock storage/mail/AI avoid real provider side effects.

## 4. Commit only in the controlled dev window

- [ ] With all writers still stopped, rerun the preflight to ensure it has not changed.
- [ ] Use a working copy of `sql/dev_auth_cutover.sql`; change ONLY its final ROLLBACK to COMMIT. Execute the entire working copy once. Keep the repository's supplied bundle rollback-only.
- [ ] Rerun preflight: old public auth FK/function/policy counts must now be zero, the recording version must be `digital-resume:atomic-recording-credits:v1`, profile fields/counters must exist and CRM email foreign keys must use ON UPDATE CASCADE. User/password counts must match the pre-commit counts.
- [ ] If anything differs unexpectedly, keep writes stopped and investigate. Do not try to reverse the cutover by merely flipping the frontend back to Supabase mode.

## 5. Configure and start custom mode locally

Backend `backend/.env` (keep credentials local):

```dotenv
AUTH_PROVIDER=custom
CORS_ORIGIN=http://localhost:5173
AUTH_COOKIE_SECURE=false
AUTH_LOGIN_URL=http://localhost:5173/auth
AUTH_RESET_URL=http://localhost:5173/password
```

Keep DATABASE_URL configured. The earlier development-only DATABASE_SSL_MODE=require bypass remains a dev setting; production requires verify-full and the RDS CA. Keep existing Supabase storage configuration. Recovery/access/correction mail requires server-only TENANT_ID, CLIENT_ID, CLIENT_SECRET and SENDER_EMAIL. Use an authorized dev test mailbox and verify redirects/links in the actual email. Do not put mail secrets into VITE_ variables.

Frontend local environment:

```dotenv
VITE_AUTH_PROVIDER=custom
VITE_API_BASE_URL=
```

The blank API base uses the existing Vite `/api` proxy to backend port 4000. Restart frontend and backend after env changes; deployed frontend flags require rebuilding. Keep frontend Supabase configuration for deferred integrations. Do not change production environment values.

From repository root, in two terminals:

```sh
npm --prefix backend run dev
```

```sh
npm run dev
```

Confirm the backend is listening on the proxy target port. For hosted dev, configure API routing/CORS/cookie same-site behavior explicitly; the current Vercel serverless files do not deploy or replace the Node backend. Every legacy API runtime must also receive AUTH_PROVIDER=custom, otherwise old endpoints remain active there.

## 6. Real dev acceptance before reopening access

Use designated test accounts/data. Do not reset customer passwords or use real payment/provider operations as a smoke test.

- [ ] Primary and company-email login select the correct separate UUID; wrong credentials fail.
- [ ] Reload restores cookie session; logout and password changes revoke it. Password recovery links expire and are single-use; verify real email delivery.
- [ ] Admin Add User, existing-user retry, manual absolute credit adjustment and role management behave as before; credits are not duplicated.
- [ ] Profile edit, create/upload/replace resume, script regeneration/save, recording upload/replacement and last-credit handling work. Actual bucket upload/playback still uses Supabase storage.
- [ ] Anonymous public resume/profile/chat, portfolio editing and owner-scoped analytics work; another user cannot edit/read private owner data.
- [ ] Career Identity submit/withdraw/admin edit/publish, public profile, scheduling and wallet actions work with actual provider configuration.
- [ ] HR directory and billing history load. Online PayPal checkout remains inactive in custom mode.
- [ ] AWL ID + phone Email Correction changes only the intended account, retains password/UUID/credits, moves child references and invalidates its previous sessions. This is the existing flow, not proof of new mailbox ownership.
- [ ] Browser network inspection shows no Supabase /auth/v1, /rest/v1 or /realtime/v1 requests from active custom workflows. Storage and deferred /functions/v1 tracking requests remain expected. Plan/credit refresh is polling/focus based.

Reopen dev access only after the required workflows pass. Keep old Supabase auth/CRM writers paused until their contracts are updated; restoring them blindly can create source/target divergence. Document test results and failures in IMPLEMENTATION_PLAN.md.

## 7. Recovery and later handoff

Before commit, ROLLBACK is the recovery mechanism. After commit, do not improvise reverse SQL or use the stale Supabase credentials store: keep writers stopped and use the verified backup/restore procedure, accounting for any post-cutover writes and external storage/email side effects. Restoring only schema cannot reconcile changed passwords/data.

After successful dev acceptance, prepare a separate production maintenance, incremental identity reconciliation, dump/restore, RDS grants/TLS and application-routing runbook with the migration owner. Do not execute this dev bundle directly on a fresh RDS target: it intentionally inspects existing auth.users and is for cutover before export. Storage/URL rewriting and edge/scheduler replacement are still separate work.

## Preparation verification

The generated bundle was checked against all seven source files: exact source bodies and matching SHA256 values, one outer BEGIN, one final ROLLBACK and no COMMIT. The standalone bundle/preflight were not executed against a database during this preparation. Earlier live dev verification of the same source migrations passed and rolled back. No application behavior changed in this checklist step.
