# Latest checkpoint — Supabase SDK retired (17 December 2026)

Active frontend/backend now use custom auth, direct PostgreSQL and S3 only. Supabase SDK dependencies removed from both manifests and lockfiles; legacy runtime and provider tests archived with original hashes under legacy-reference/supabase-runtime-2026-12-17. Dormant PayPal source retained there. Old serverless paths return 410; branch CRM workflow no longer schedules calls. Render template updated, not deployed. See [LEGACY_RUNTIME_RETIREMENT.md](LEGACY_RUNTIME_RETIREMENT.md) for boundaries and remaining gates.

Verification: 222 tests in 45 files passed, frontend typecheck/build and clean backend build passed; built artifacts have no Supabase package imports and whitespace checks passed. The first sandbox suite run could not bind HTTP listeners; the authorized unrestricted rerun passed. Real dev browser/API/PostgreSQL smoke passed company login, profile save, CSRF, draft/read APIs, cookie restore and logout; actual local S3 pipeline passed PDF GET/HEAD, recording range delivery, exactly one credit deduction and private access controls. All synthetic accounts, drafts and objects removed. Test count changed because retired-provider tests were archived and dependency/asset guards added, not because failing active tests were skipped.

No production transfer, commit, push or deployment. Existing persisted Supabase URLs still depend on old storage until production copying/rewrite. Remaining: wider provider/mail/CRM/camera/wallet acceptance, production-source DB/auth/object inventory and repeatable migration/reconciliation tools, AWS resource creation and rehearsal, then controlled production cutover. Dev data is never promoted. Historical checkpoints below are superseded where they still describe installed SDK/default-provider paths.

# Latest checkpoint — local S3 complete (17 December 2026)

Local S3 adapter, stable public asset delivery and private CI signing are implemented and enabled locally. 231 tests/47 files, both builds, custom frontend build without Supabase settings, real browser smoke and actual dev API/PG/local-S3 pipeline passed; all synthetic rows/files removed. See LOCAL_S3_IMPLEMENTATION.md and the current IMPLEMENTATION_PLAN.md checkpoint. Legacy Supabase packages/default-mode paths and old full URLs remain; next is final runtime dependency audit/removal and full functionality acceptance. No production transfer/deploy occurred.

# Latest execution checkpoint — 17 December 2026

Dev SQL cutover committed and local custom mode enabled. Actual browser/API/dev PostgreSQL smoke passed for company login, profile save, draft/history/billing/analytics, cookie/CSRF/logout. Final readback: 1816 users/passwords, zero old auth FK/function/policy references, no retained test rows. Local UI http://localhost:5174 and API http://localhost:4001 (other project occupies default ports). See IMPLEMENTATION_PLAN.md for exact evidence and remaining acceptance/provider checks. Stage 1's focused auth/application checks are now verified; full application/provider acceptance remains staged work. Do not follow older rollback-only/disabled-mode status as current state.

# Scope correction — dev is functional testing only

This section supersedes conflicting snapshot/migration requirements below. Development data is disposable and is not a dataset to promote or migrate to production. Existing 1,816-user dev counts are test evidence only, never production acceptance criteria. Use synthetic/test accounts and representative fixtures to verify functionality; rebuilding or changing the dev database must still be deliberate, not automatic.

Current implementation priority: finish application code, portable PostgreSQL schema/functions/triggers/permissions, active edge-to-Node conversion and scheduled-worker code, with no Supabase SDK, credentials or service calls required by the target runtime. Development tests may use the existing dev PostgreSQL connection as an ordinary database. Preserve actual application behavior and separate account IDs.

Storage object transfer and production asset-reference updates will be performed against the actual production source directly, later. No copy of dev bucket data into production and no requirement for actual AWS S3 staging transfer in this development phase. The application still needs an S3-compatible storage adapter, private signing/public delivery and configuration before a Supabase-free runtime is possible; test that interface locally without moving production objects. Do not remove the Supabase SDK until its storage/asset callers have replacements.

Execution order now:
1. Establish portable schema and run custom auth/application functionality using disposable dev fixtures; no dev-data migration or promotion.
2. Convert active tracking/edge and worker paths; verify scheduled behavior independently of UI tests.
3. Implement/test local S3-compatible storage calls and replace all remaining Supabase runtime imports/config/requests, including private CI assets, wallet and legacy startup paths.
4. Run full functionality/build/boot/network checks with Supabase configuration absent. Archive dormant code without allowing it to initialize or serve target runtime requests.
5. Prepare source-driven production database schema/data/auth migration, object-copy and URL rewrite tools with dry-run/reporting support. These operate on production data only during the later controlled migration.
6. Create AWS resources, execute the reviewed production migration and storage transfer, validate the actual target and complete deployment/cutover with backups and recovery controls. Real production source inventory and final reconciliation remain required; dev fixtures cannot establish production data correctness.

No live database reset, production transfer, S3 resource or environment switch was performed for this correction. Existing detailed tasks below apply only where consistent with this scope.

# Supabase to AWS execution plan — 17 December 2026

> Execution: implement sequentially in this chat on development-main. Use the executing-plans workflow for individual approved implementation batches. Do not create a branch, commit, push or deploy without the user's corresponding instruction.

**Goal:** Complete application, database/schema/data, authentication, files and scheduled-work migration to AWS with verified staging rehearsal and recoverable production cutover. The user owns every migration activity, including creating AWS resources.

**Architecture:** Keep the current Node/Express and React applications, custom public.auth_users/auth_sessions and direct PostgreSQL services. Replace active Supabase storage/edge/job dependencies. RDS PostgreSQL and S3 are required; specific API/frontend/worker hosting, account, region, resource sizing and maintenance window remain to be confirmed.

**Spec:** END_TO_END_MIGRATION_REVIEW.md and the user's instruction to complete code/dev verification before AWS rehearsal. This document supersedes older code-only scope and storage/edge deferral statements.

## Constraints and review focus

- Preserve UUIDs, distinct accounts, compatible passwords/restrictions, authoritative crm_admins, manual onboarding/payment approval/credits and the user-selected AWL ID + phone correction flow.
- Keep dormant PayPal code available without activating checkout. Preserve the pre-existing Google Wallet edit.
- No copying Supabase sessions/reset tokens; restored users sign in again. Never rerun fresh mapping on an already mapped database.
- No credentials/dumps in Git or chat. Production DB TLS verification, deliberate role/grant/RLS and private asset authorization are required.
- Test stale snapshots/password drift, historical credit-trigger replay, private asset leaks, old shared links and overlapping CRM workers explicitly. Local mocks cannot establish AWS correctness.

## Current code-change review

| Component | Reviewed state | Execution still required |
| --- | --- | --- |
| Custom auth and frontend integration | Two public tables, cookie/CSRF/session/password logic, company email resolution; implemented | Actual dev mode switch, real mailbox delivery and complete UI acceptance |
| Application DB calls | SQL services cover admin/accounts/credits, profile/workspace, resumes/recordings/scripts, CI, public/chat, analytics/billing/HR/wallet metadata | Real data/schema/role acceptance and final reachable legacy-path removal |
| Dev data/auth mapping | User confirmed 1816 users/passwords and zero unmapped/email/bcrypt differences; cutover ran with ROLLBACK | Recheck current state and commit coordinated dev cutover during controlled window |
| DB migration scripts | schema, consolidation, fresh mapping and 005–011 conversion helpers exist | Complete catalog, export/transform/restore, RDS grants/owners and reconciliation tooling |
| S3 | Not implemented; storage.service.ts and CI asset signing still use Supabase | Implement adapter/local tests, transfer tools/reference mapping and actual AWS validation |
| Edge/jobs | Tracking still calls track-resume-session; deployed source unavailable locally; legacy sync can mutate auth/profile/passwords | Recover active sources, port tracking, reconcile sync contract and implement worker |
| Deployment | Render/Vercel definitions exist; Supabase env is still mandatory at startup | Package required API/helper functions and create AWS infrastructure/deployment configuration |
| Git packaging | 62 tracked modified files and 108 untracked entries at review; entries can be directories | Include new implementations/tests/migrations/runbooks deliberately; git diff alone omits untracked files |

Last executed baseline: 15 December, 200 tests across 38 files plus frontend/backend builds passed. Today reviewed files/diffs and documentation; no fresh claim of a full test run. No live dev state was inspected today. Prior rollback checks prove no committed cutover. Do not treat the 1816-user dev snapshot as the current production dataset.

## Stage 1 — Capture source state and prepare controlled dev testing

**Files:** existing docs/migration/sql/dev_auth_preflight.sql and DEV_AUTH_CUTOVER_CHECKLIST.md; proposed backend/scripts/migration/inventory.mts and docs/migration/SOURCE_INVENTORY.md.

- [ ] Inventory actual production and dev catalogs: schemas, table rows/sizes, sequences, views, functions, triggers, extensions, roles/grants/RLS and dependencies; capture versions without secrets.
- [ ] Inventory live function deployments, all schedules/webhooks/workers and six known storage buckets; recover missing track-resume-session source. Confirm external CRM project separately.
- [ ] Re-run read-only dev preflight and verify source/target identity and credential drift; resolve changes without overwriting newer credentials.
- [ ] Take and verify a dev backup; pause dev writers/sync jobs. Execute the rollback-only coordinated bundle and inspect assertions, then commit only the reviewed working copy during the controlled window.
- [ ] Enable backend AUTH_PROVIDER=custom and frontend VITE_AUTH_PROVIDER=custom together; restart/rebuild. Keep existing storage initially.
- [ ] Verify real primary/company login, reload/logout, admin Add User/credits, password recovery/change and email correction; use designated test users and mailboxes.

**Gate:** Actual custom-mode dev authentication and core SQL workflow pass, with recorded results and recoverable backup. No production modifications.

## Stage 2 — Complete active edge and worker conversion

**Files:** src/utils/tracking.ts; proposed backend/src/services/analytics/publicTracking.service.ts, routes/v1/publicTracking.routes.ts, worker/crmSync.ts; existing supabase-functions/* sources retained for reference.

- [ ] Establish the deployed tracking input/event/session/trigger contract; write behavior tests before porting it to a bounded Node/PostgreSQL public endpoint.
- [ ] Switch event sender to the backend; test page/video/download/portfolio/session-end, duplicate delivery, malformed events and engagement counts. Avoid double writes from DB triggers.
- [ ] Classify all deployed functions as active, dormant or unknown using real callers/logs. Port remaining active paths; archive dormant PayPal without enabling it.
- [ ] Resolve sync-crm-users versus fresh-crm-sync and manual admin approval. Preserve passwords/credits unless explicit approved behavior requires changes.
- [ ] Implement a CLI worker entry point, distributed lock, checkpoints, retry/idempotency and structured failure reporting. Test two overlapping workers, partial failure and repeated source records.

**Gate:** Known active edge calls have tested replacements; scheduled behavior is tested independently of UI navigation. Unknown deployed functions remain blockers to retiring Supabase.

## Stage 3 — Implement local S3-compatible storage and reference contracts

**Files:** backend/src/services/storage/storage.service.ts; CI submissions/customProfile runtime and wallet asset callers; proposed storage/s3Storage.service.ts, local compose configuration and backend/tests/s3Storage.integration.test.ts.

- [ ] Define configurable provider interface for upload/delete/public reference/private signing; select logical bucket-to-S3 bucket/prefix mapping and stable asset URL contract.
- [ ] Start a local S3-compatible service; implement backend-only credentials, request authorization, safe key handling and matching file-size/MIME limits.
- [ ] Replace custom-mode Supabase upload/remove/URL/signing paths, including private Career Identity and wallet files. Keep signed URLs temporary and out of persisted data.
- [ ] Test real local uploads/downloads/deletes, retry/cleanup, private versus published access, PDFs, video seeking, CORS and wallet images. Add regression tests for failed DB commit after upload.
- [ ] Define treatment of old URLs in DB text/JSON, immutable snapshots, PDFs, QR codes, bookmarks and emails. DB rewrites cannot redirect a hostname owned by Supabase.

**Gate:** Full custom application works with local S3-compatible storage; actual AWS IAM/TLS/delivery remains a later gate.

## Stage 4 — Build database AND object migration tools

**Files:** existing backend/migrations/auth/*; proposed backend/scripts/migration/{export,prepare,restore,verify,copyObjects,rewriteAssets}.mts and migration manifests/runbooks under docs/migration/. Tool filenames are proposed work, not existing commands.

- [ ] Build consistent source backup/export plus a tested isolated restore. Include complete business schema/data and required public SQL functions; retain source auth.users in the preparation clone for mapping/reference conversion.
- [ ] On the clone, map fresh auth before provisioning triggers, preserving compatible hashes/restrictions/UUIDs. Current dev skips fresh mapping; production mapping uses actual production rows.
- [ ] Apply reviewed schema conversions on the clone. Prepare RDS-compatible export with explicit schema, extension, owner/ACL/role handling; do not restore Supabase-managed schemas blindly.
- [ ] Restore application schema/data/post-data in an order preventing historical inserts from firing provisioning/payment/credit side effects. Restore/test triggers and reset sequences correctly afterward.
- [ ] Implement paginated resumable object copying and manifest checksums/size/metadata. DB backup includes metadata, not object bytes. Do not equate multipart S3 ETag with MD5.
- [ ] Implement repeat-safe asset-reference dry run/updates with row key, old/new value and object existence checks. Preserve external URLs and report unresolved references.
- [ ] Produce verification reports: per-table counts/keyed comparisons, auth hashes/status/UUID matching, duplicate aliases/orphans, payment totals, credit balances, sequences/views, object counts/bytes/checksums and reference resolution.

**Gate:** A fresh isolated target can be recreated by the tools with reconciled data and files. Verify mapping-before-provisioning order and no duplicated historical credits.

## Stage 5 — Full local/dev acceptance and reviewed Git checkpoint

**Files:** existing backend/tests, verify-browser-auth.mts and docs/migration/acceptance report; environment.ts, frontend Supabase client, legacy entry-point imports.

- [ ] Remove required Supabase initialization/config from migrated runtime paths after all providers are replaced; legacy archives must not initialize clients at import.
- [ ] Test production build/start without Supabase config; inspect network traffic for Auth/PostgREST/Storage/Realtime/Functions. Record any explicitly approved external CRM dependency.
- [ ] Run customer/admin/public acceptance: accounts/roles, profiles, resumes, scripts/AI, recordings/credits, CI submit/publish/versioned assets/wallet/scheduling, chat, analytics, HR, billing, correction and actual mail delivery.
- [ ] Run full tests and both builds; add regressions for discovered issues. Verify independent-connection credit contention and account-selection isolation.
- [ ] Review tracked and untracked implementation together; exclude local env/dumps/test artifacts. Commit/push development-main when the user requests that checkpoint; do not change main.

**Gate:** Code and repeatable local migration pass. This is the point to move into AWS execution, with infrastructure requirements already decided.

## Stage 6 — Create AWS staging infrastructure

**Files:** proposed infra/aws/ deployment definitions, backend container/build configuration, worker deployment and docs/migration/AWS_STAGING.md.

- [ ] Confirm account/profile/region, domain control, budget, workload sizes and approved hosting services. Resources do not already exist; creating them is part of this project.
- [ ] Prepare a reviewable resource/change/cost plan: RDS network/security/TLS/backups, private-origin S3 delivery, Node API/worker hosting, frontend hosting, IAM roles, secrets, logging/alerts and DNS/certificates. Apply after reviewing concrete resources and access.
- [ ] Deploy staging, configure runtime DB grants/RLS/function owners and production TLS; do not rely on master-role tests. Configure shared throttling and trusted proxies for actual topology.
- [ ] Package Vercel helper/proxy functionality required by the app; static frontend hosting cannot execute api/*.js. Verify PDF/browser/native image dependencies and wallet certificates in deployed artifacts.

**Gate:** Infrastructure is reproducible and healthy; no production DNS switch. Exact hosting service is a pending decision, not assumed approval.

## Stage 7 — Rehearse migration and acceptance on AWS

- [ ] Restore a representative source snapshot and copy objects using Stage 4 tooling; record durations, transfer failures and all reconciliation results.
- [ ] Run real RDS/S3/network/API tests and full UI/provider acceptance under the intended runtime roles. Test S3 private access, browser CORS, video ranges and expired signatures.
- [ ] Configure new worker scheduler in staging only; test lock/retry/overlap and alerting without affecting production source accounts.
- [ ] Restore a backup into a disposable target to verify recoverability. Resolve every missing extension/role/schema/provider discrepancy and rerun affected checks.

**Gate:** Signed-off rehearsal report with measured downtime estimate, production resource sizing and explicit handling of every legacy shared link.

## Stage 8 — Production cutover and stabilization

**Files:** docs/migration/PRODUCTION_RUNBOOK.md, final reconciliation/acceptance reports and recovery log.

- [ ] Agree maintenance window, writer inventory, go/no-go checks and recovery authority. Choose final freeze-based copy or a separately engineered delta/CDC strategy based on rehearsal duration.
- [ ] Create required production resources from tested configuration; verify backups, secrets/IAM/TLS/monitoring and release artifact.
- [ ] Pre-copy bulk objects, freeze all production writers/auth/password changes/jobs/webhooks, capture final DB snapshot and object delta, then restore/reconcile target.
- [ ] Require zero unresolved mandatory integrity errors; deploy exact tested code/config, switch routing, validate critical paths and start new worker schedules once. Preserve one write authority.
- [ ] Reopen writes and monitor logins, error/latency, credit correctness, jobs, file access and mail. After target writes begin, rollback requires data reconciliation; DNS reversal alone is unsafe.
- [ ] Retain source/backup for the agreed period and shared-link policy. Retire old jobs/services/credentials only after stability gates; produce the final evidence/report.

**Gate:** Production customer/admin/public flows verified on AWS, final data/files reconciled, jobs monitored and recovery procedure demonstrated. Only then is migration complete.

## Immediate next action

Recheck the current dev preflight and snapshot the live source inventory. Finish actual custom-mode dev auth/application acceptance (Stage 1), then tracking/worker and local S3 work. AWS account/region access and missing deployed function sources can be collected in parallel. No live cutover is implied by creating this document.
