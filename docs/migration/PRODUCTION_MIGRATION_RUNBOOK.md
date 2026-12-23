# Production migration runbook — preparation, not execution approval

## Current evidence

The 20261221 production backup has been restored and converted in an isolated local PostgreSQL17 instance. Source2163 user UUID/password mappings preserved;29 original public table counts and credit totals unchanged; public auth dependencies converted. Public-only target restores cleanly with31 tables and no Supabase auth/storage schemas. Five mapping/policy tests and rollback-only application-service checks passed. No live production SQL has been executed.

Application-service checks use a synthetic account and fake mail/storage/CRM dependencies, rolling back all changes. Verified provisioning/public-user trigger, no profile on account creation, company-email login, SQL session, idempotent resume draft, profile save, workspace/history/analytics/billing/directory reads, logout and reset/new-password login. This does not prove all UI paths, recording/payment concurrency on production data, provider acceptance or least-privilege permissions.

## 1. Record and guard targets

Record live source project/database/host and final RDS target, AWS account/region, backend/frontend origins and deployed commit. Do not infer target from current shell environment or backend/.env. Source remains Supabase until cutover. Fresh source inventory must be compared with the reviewed snapshot: table columns, auth schema, FK actions, functions, policies, triggers, role memberships, primary email conflicts and supported password formats. Local rehearsal scripts refuse network hosts and must not be repurposed as live commands.

## 2. Finish prerequisites

- Protected recoverable database backups plus separate object inventory/copy strategy and relevant configuration/secret recovery.
- Provision isolated RDS and S3 resources, backups, network access, TLS CA, explicit backend runtime privileges and IAM. Review owner/SECURITY DEFINER functions and RLS with the actual runtime role; local-superuser test is insufficient.
- Configure and deploy the migration code to an isolated environment; verify cookies/CORS/CSRF, stable asset URLs, proxy/CDN routing, actual providers and designated test accounts.
- Confirm CRM sync requirements. Snapshot has active one-minute and two-minute jobs calling sync-crm-users; repository has a separate historical GitHub scheduler. Inventory actual deployed schedulers. Read-only reconciliation is not automatic provisioning.
- Rehearse production schema/data/object migration and recovery against actual target. Source changes since backup require a new rehearsal when material.

## 3. Prepare guarded SQL bundle

Snapshot-verified ordering: current two-table schema.sql;012 mapping into empty target;005 references;production_snapshot_usage_policy.sql;006 session functions/policies;007 provisioning;008 profile fields;009 recording credits;010 script regeneration;011 CRM email cascades. Skip historical001–004 seven-table work. The snapshot-specific policy conversion must verify the expected source policy before changing it.

This list is not a command to run live files individually. Their transaction boundaries/default rollbacks differ. A reviewed production bundle must combine them atomically, guard source identity/schema/version/writer state, abort on conflicts and include postconditions. If public.auth_users already exists or custom credentials changed, stop; never overwrite/remap. Snapshot rehearsal uses an explicitly guarded local harness; it is not a production execution tool.

Required postconditions: mapping counts/UUIDs/emails/passwords/restrictions preserved; no copied sessions; original business table row counts and credit totals unchanged; FK semantics preserved; public auth-dependent FK/function/policy references zero; account trigger installed; credit function marker correct; CRM email cascade constraints correct; admin memberships retained. Counts are necessary, not sufficient: validate row-level invariants and application reads/writes too.

## 4. Coordinated final window

1. Agree maintenance/write-freeze window and recovery owner/criteria.
2. Stop all application/auth/admin writes and overlapping schedulers; verify no in-flight writers. Take final database backup and final object inventory/delta baseline. Reconcile counts against the fresh source, not2163 as a permanent requirement.
3. Apply approved conversion during the freeze if using convert-source-then-dump strategy. Keep Supabase auth/platform objects intact. Old application must remain stopped: its auth triggers/policies are no longer the active workflow after conversion. Alternatively convert only the exported isolated copy if that is the rehearsed strategy; do not mix strategies during execution.
4. Export only reviewed required public objects/data and target-compatible dependencies. Do not restore all Supabase platform schemas, roles, scheduler commands or source owners blindly. Handle pre-existing public schema explicitly. Restore into RDS and compare current-source/target data.
5. Complete S3 object copy/delta, verify counts/sizes/content samples and private access, rewrite allowlisted Supabase URL references and scan nested JSON/history snapshots and public QR/PDF links. Do not silently skip private assets or promote dev files.
6. Enable the new application against RDS/S3 with correct built frontend API origin, server secrets, IAM, TLS, cookie/CORS and trusted proxy settings. Run designated acceptance before reopening writes.
7. Enable only reviewed replacement schedules and remove overlapping invocation paths in the chosen live deployment. Keep source stopped/available for recovery, not as a second writable application.

## 5. Acceptance and recovery

Verify auth and separate accounts; admin roles/Add User/manual credits; upload/record/replace/playback and one-time deductions; Career Identity pending/published/consent/private assets; billing reads with checkout disabled; public resumes/QR/portfolio; analytics; email/AI/parser/CRM/wallet dependencies. Capture status/error/build evidence without customer credentials/reset tokens or signed links.

If checks fail before opening writes, keep maintenance and follow the tested backup/configuration recovery procedure. After target accepts new writes, switching back to a stale source can lose changes: stop writers, reconcile deltas and use the agreed recovery plan. Define a decision window and retain protected source/target backups. Do not delete Supabase until data/files/integrations and retention requirements are accepted.

## Outstanding inputs

Actual AWS account/region/resource choices and access, target runtime-role design, deployed frontend/backend URLs/build identity, production provider configuration/test recipients, final CRM scheduler policy, storage inventory and final current-source preflight. These are prerequisites to live execution; they are not established by this local rehearsal.
