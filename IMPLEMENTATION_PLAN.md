# Direct S3 uploads implemented and verified against AWS

Owner resumes, admin customer resume replacement and recordings now use private staged browser-to-S3 uploads with small authenticated JSON authorization/finalization requests. Added public.direct_uploads for durable transactional results, ownership/expiry/checksum checks and retry handling. Existing atomic recording credits/save paths are reused; finalization still reads bounded staging bytes and writes the final object server-side. Applied 013_direct_uploads.sql and restricted RDS permissions, S3 exact-origin CORS and one-day staging-only lifecycle; existing data/files were preserved.

Actual browser/AWS acceptance passed: 6 MB PDF and 50 MB WebM payloads, two direct storage PUTs, largest API request body 259 bytes, simulated lost finalization response recovered, one credit deduction, PDF delivery and recording range. Disposable account/files removed; baseline restored to 2,165 users and six existing sessions. Full suite passed 262 tests across 60 files; focused admin/direct upload regression tests and frontend/backend builds also passed. Vercel handler entrypoint typecheck passed. A checksum-header signing issue was corrected; early test-harness interruptions were recovered and all disposable data cleaned.

Changes remain local/uncommitted; no push, PR merge or deployment in this phase. Next: manual local acceptance, review/push/PR, coordinated Vercel environments/deployment and stored Render/local asset-reference audit/update. Deployed Vercel streaming/resource limits and external providers still require acceptance. See docs/migration/DIRECT_S3_UPLOADS.md.

# Saved local AWS environment configured and verified

Ignored frontend/backend .env files now use production AWS RDS/S3, verified TLS and the restricted runtime login. Root VITE server secrets/Supabase variables were removed, Graph settings moved server-side and wallet JSON preserved. Development-only canonical asset mapping allows existing Render asset URLs to work through localhost without DB rewrites. All 245 tests and both builds passed. The running local frontend/API passed saved-env browser sign-in/reload/profile and existing migrated PDF/video checks; disposable account removed, 2,165 users/zero sessions. ANTHROPIC_API_KEY and ANTHROPIC_WORKSPACE_ID still need local configuration for AI testing. Local mapping changes are not yet committed/pushed. Render/Vercel and main are unchanged. See docs/migration/LOCAL_AWS_ENV_SETUP.md.

# Local AWS acceptance and current main compatibility

The actual local frontend/API passed disposable AWS RDS/S3 acceptance, with cleanup returning auth counts to 2,165 users and zero sessions. The initial migration implementation is committed on development-main. Current main adds Anthropic AI; the backend now preserves its model discovery/fallback/thinking behavior and logs to the existing restored Claude usage table. All 23 Claude rows matched source; runtime grants were applied without data changes. Latest suite: 242 tests, plus nine Anthropic fallback scenarios; frontend/backend builds passed. The post-merge AWS acceptance rerun passed, including an actual restricted-role Claude usage write; disposable data/files were removed and auth counts returned to 2,165 users/zero sessions. Push, PR, deployment environment configuration and deployed external-provider acceptance remain pending.

# RDS runtime access and storage URL update committed

Applied backend permissions and provisioned the restricted digital_resume_service login privately. Verified runtime access over TLS. The reviewed transaction updated 2,556 storage-reference fields using 2,813 verified destination objects, retaining exactly 77 approved historical exceptions. Post-update counts: 2,165 accounts, 2,165 password hashes, zero sessions. Five focused storage mapping tests passed. Final read-only URL rescan passed with zero remaining changes and the same 77 historical exceptions; Render/Vercel deployment and deployed functional/provider acceptance remain pending. This checkpoint supersedes older pending-work notes below.

# Final converted public restore committed in AWS RDS

Verified archive careercast-prod-backup-20261223-110018-q5JOCA checksum and converted auth2165/0sessions. Corrected missing --dbname argument in restore wrapper (first attempt stopped before SQL). Retried guarded public-only single-transaction restore successfully under digital_resume_owner. Read-only verification: all31public table counts match source extract,2165authUUID/password pairs match,0sessions, noauth/storage/cron/vaultschemas restored. Backend permissions/login, RDSURLdryrun/apply and Render/Verceldeployment remain pending.

# Latest user/storage reconciliation

Live read-only user audit2165uniqueIDs/emails, no missing/duplicateprimaryemails,18admins/1superadmin with existingauthaccounts.17CRMnull links reviewed:16uniqueprimaryauthmatches,1no primarymatch. Links preserved pending business decision. Latest storage inventory2815objects; copied/verified2newrecordings60938307bytes, verifiedledger2813objects with2SOURCE_OBJECT_NOT_FOUND exceptions. Final auth COMMIT/RDSrestore remain pending actualwriter/jobpause and deploymentownerreadiness.

# Live storage reference audit complete

Eight known production fields scanned read-only:2555 verified rewrite candidates,77 unresolved rows (39 main,38 second project). Both missing copy objects have no exact reference matches in these fields. Final broader RDS dry run and historical exception decision remain pending. See STORAGE_TRANSFER_PLAN.md.

# S3 bulk transfer and initial reconciliation complete

2811 of2813 files verified,39965796538bytes;2missing source exceptions. Fresh inventory shows0new/removed/changed fingerprints; final freeze-time inventory required. Two missing files have no exact URL matches in backup scan. Historical main/other-project reference exceptions remain; see STORAGE_TRANSFER_PLAN.md. Public HEAD checks failed for unresolved keys. Final RDS dry run and explicit decision on historical URLs pending.

# Actual RDS owner and role preparation complete

Applied target-only 001_prepare_roles.sql to empty RDS postgres via verified TLS. Five non-login roles verified and public schema owner digital_resume_owner. Runtime grants/login follow final single restore.

# Deployment origins confirmed; copy resumed with missing-source exception

User frontend https://digital-resume-bice.vercel.app and backend https://digital-resume-5d10.onrender.com recorded in config docs, not applied. Existing SameSite=Lax cookie makes direct cross-site API setup a blocker; prefer same-origin API proxy/shared-site domains and verify before deployment. Copy had paused at896verified on SOURCE_HTTP400; read-only retry showed storage statusCode404/not_found. Updated copy to record SOURCE_OBJECT_NOT_FOUND and continue, preserving exception and all source/DB data; resumed as current active copy. No silent successful copy claim for missing file. Other-project references remain unresolved.

# Parallel preparation while S3 copy runs

Drafted target-only RDS roles/permissions and Render environment checklist; no AWS grants/restore or Render switch. Local owner-role restore and restricted runtime-role smoke passed after row-lock column permission correction; DDL/auth deletion negative checks denied. See RDS_RUNTIME_ROLE_REVIEW.md and RENDER_AWS_ENVIRONMENT_CHECKLIST.md for trusted-backend security scope and limitations. Runtime role remains NOLOGIN in draft; actual RDS validation pending. Requested final frontend/backend origins. S3 copy remains active; status file is authoritative, not this static checkpoint.

# Full storage transfer running — not complete

User authorized full transfer after3-file canary success. Active resumable3-worker copy streams source into per-file local spool, conditionally writes to digitalresume-s3 and fully reads/hashes destination; source objects and DB URLs unchanged. Status is .migration-local/storage-migration/copy-progress.json; private ledger tracks verified/failure entries. Do not launch a second concurrent copy or declare completion from this checkpoint. Final inventory/delta/content checks remain. Backup reference occurrence scan found2556matches in live manifest,38main-project occurrences not matched and38other-project occurrences; these are review candidates, not automatic rewrites. New RDS role/data/URL changes remain pending.

# AWS retry and three-file copy verified

Latest saved-settings retry passed RDS verifiedTLS/read-only and S3disposable PUT/HEAD/GET/delete. Three-source-file canary then passed full source/destination SHA256/size comparison;3ledger objects verified,0failures. Earlier signature failure no longer reproduced; no root cause established. Only3production source files copied; no source deletes, DB URL changes or Render switch. Remaining2810objects await bulk copy and final fresh inventory/delta verification; other-project references unresolved.

# Storage copy blocked by current AWS signature failure

Three-object canary failed all3withSignatureDoesNotMatch403;0verified. Explicit-checksum retry same; independent small Buffer PUT same, so not established as streaming defect. Source credentials/listing/download access work. Copy stopped. User needs to privately verify AWS access-key/secret pair in ignored aws-migration.env. New script resumable/conditional/no silentoverwrite; no source deletes, DB rewrites or Render changes. Do not claim40GBtransferred.

# Live storage inventory verified — no copy yet

Saved source settings found privately. Read-only Supabase Storage API inventory completed:2813objects across6buckets, CI submissions0. Total count matches backup, but2new keys and2missing snapshot keys were found;0size changes for shared keys. Final DB/object reconciliation is required.822API listing requests, private manifests ignored. AWScredentials already verified separately. No object-copy/source deletion/RDS URL rewrite/Render change. Other-project38URL occurrences remain separate. Next implement/resume bounded source→digitalresume-s3 copy and content verification before RDS URL mapping.

# Storage migration preparation started — no copy/rewrite yet

User chose one final RDS restore. Snapshot storage inventory2813objects/~39.98GB, manifest private/ignored. Found38URL occurrences from a second Supabase project cqxkkjpdzuzgcfrnujpz; main project2594. Must resolve other-source files/access before URL rewrites. Prepared STORAGE_TRANSFER_PLAN.md and tested pure allowlisted URL/nested-JSON conversion helper (4tests pass). Requested main source S3 credentials privately in .migration-local/supabase-storage.env. No objects copied/URLs changed/RDS restore/Render switch. RDS roles, fresh inventory, copy/reconciliation tools and full updater remain pending.

# AWS connectivity verified

User configured ignored restricted .migration-local/aws-migration.env. Guarded scripts/verify-aws-connectivity.mts connected to the selected AWS RDS via downloaded AWS CA with rejectUnauthorized=true and read-only SQL: PostgreSQL17.12, database postgres, TLS verified. S3 digitalresume-s3/us-east-2 synthetic resumes/_migration-connectivity object upload/HEAD/read comparison/delete succeeded. No RDS writes, production objects copied or Render/env switch. Private report/CA saved ignored; key values not printed. Delete succeeds at API level; versioning retention may preserve versions. Public-access settings and all prefixes/runtime credentials from Render are not established by this one-path test. Next create application DB and owner/runtime role model, then reviewed restore; live Supabase auth unchanged except prior additive Stage1.

# Exact final production auth bundle prepared/rehearsed locally

User-confirmed live mapping dry-run rolled back and readback0/0/2163. Prepared docs/migration/sql/production_final_auth_bundle.sql with pinned source manifest and finalROLLBACK; includes production-specific usage policy. Exact bundle exited0 on fresh local backup clone after Stage1. Postrollback2163source/0custom/0sessions/13originalauthFK. Identity/restriction/businesscount/credit/reference/trigger checks passed. Local server stopped. See PRODUCTION_FINAL_AUTH_BUNDLE.md: final DDL should run only in coordinated maintenance/rehearsal window with writer/job freeze/currentbackup/target/recovery readiness, not ordinary live traffic. No live reference cutover/COMMIT/deployment by agent.

# Live Stage1 user-confirmed; production mapping dry-run prepared

User reports production Stage1 COMMIT, then readback0custom users/0sessions/2163Supabase source users. No direct live verification by agent. Prepared docs/migration/sql/production_stage2_mapping_dry_run.sql: whole-file transaction with5slock/30sstatement limits, original guarded empty-target mapping plus UUID/email/password/restriction checks and final ROLLBACK. Locks source briefly; no auth-reference/job switch. Actual mapping/cutover still pending coordinated freeze. Dry-run instructions require operator to preserve ROLLBACK and verify zero target rows afterward.

# Production Stage1 SQL prepared, not executed live

Added docs/migration/sql/production_stage1_create_auth_tables.sql and PRODUCTION_STAGE1_INSTRUCTIONS.md. Additive two-empty-table stage with source/existing-target guards, explicit transaction, timeouts, private access rules and no account mapping/cutover. Existing public/Supabase auth data/workflows/jobs untouched. Targeted tests verify data preservation, empty table creation and refusal to reapply. Operator must verify production project in SQL editor and run whole file; no live SQL executed by this preparation.

# AWS target preparation — account and region pending

Prepared docs/migration/AWS_TARGET_SETUP.md with RDS/S3/network/IAM/runtime-role, hosting/secrets and acceptance prerequisites. Local AWS CLI/profile/region unavailable and no IaC found. Requested target account/profile, region and existing-resource status. No credentials read, resources created, deployments or live database changes. Actual AWS work waits for these inputs; production snapshot rehearsals remain local evidence.

# Converted production snapshot application-service smoke passed

Rollback-only local target checks passed account/public-user provisioning, company-email login/session, draft retry, profile/workspace/history/analytics/billing/directory, logout and password reset/new-password login with fake mail. Synthetic changes rolled back/account removed; no providers called. See docs/migration/PRODUCTION_MIGRATION_RUNBOOK.md for staged production prerequisites, atomic ordering, freeze/backup/data+S3 verification, cutover/recovery and outstanding inputs. This is not live SQL execution approval or full UI/provider/RDS-permission verification. No production/dev/environment switch or deployment.

# Production snapshot auth conversion and public-only restore passed locally

See docs/migration/PRODUCTION_AUTH_REHEARSAL.md. Isolated clone: rollback rehearsal then local commit passed2163 UUID/email/password mappings, unchanged29 business table counts and credit totals, zero sessions. Production-only AI usage policy dependency found and handled with narrow reviewed SQL+regression. Old public auth FK/function/policy refs zero. Clean public-only target restore exit0 after skipping redundant public schema creation;31 public table counts and auth hash digests match, no auth/storage schemas restored. Five targeted tests pass. Source production/dev/baseline untouched; local test server stopped. AWS grants/TLS/runtime/production scheduler/S3/provider acceptance and final coordinated cutover remain pending.

# Production snapshot dependency inventory

See docs/migration/PRODUCTION_DEPENDENCY_REVIEW.md. Static public definitions show no direct references to missing pg_cron/pg_net/pg_graphql/Vault, but snapshot cron.job contains two ACTIVE sync-crm-users HTTP jobs (every1/every2 minutes). Do not omit scheduled behavior without explicit replacement/retirement; source jobs untouched. Vault table has0rows. Public auth references and auth-created trigger still require conversion on isolated snapshot. No application/schema/production change in this review. Next prepare snapshot preflight and custom-auth mapping/cutover rehearsal before a clean public-only RDS-target restore.

# Production backup local restore rehearsal completed with extension exceptions

See docs/migration/PRODUCTION_BACKUP_RESTORE_REVIEW.md. Original backup checksum passed. Isolated local PostgreSQL17 restore (TCP disabled, no-owner/no-privileges, non-login placeholder roles) preserved all66 public/auth/storage table counts and2163 auth users; source/restored UUID/password-hash pairs match. Restore exit1 with13 missing Supabase extension/cron/Vault errors: not a clean full restore or completed RDS migration. Original backup/production/dev untouched. Test server stopped; protected restored data/logs retained locally and ignored. Next: inventory extension dependencies and prepare/rehearse production auth/RDS conversion on isolated data before any live changes.

# External integrations — verify on deployed build

Per user direction, defer real provider calls to deployed-version acceptance rather than local tests. Code inventory/checklist: docs/migration/DEPLOYED_INTEGRATION_CHECKLIST.md. Includes AI, Graph mail, CRM HTTP/separate SQL source, ApplyWizard parser, Apple/Google Wallet, Clarity, S3 and supporting browser/CDN/geolocation dependencies. PayPal stays inactive. Record deployed build identity first: old production behavior is only baseline evidence, not verification of this migration branch. No external messages/provider calls/deployed changes were made in this inventory. Deployment URLs/build identity and test recipients/accounts remain inputs before live acceptance.

# Local verification and development routing follow-up

Verified actual dev browser company-email login, profile save, cookie restore, CSRF/owner reads and password visibility/mobile navigation; synthetic account/drafts removed. Actual dev auth/PG/local S3 checks passed PDF upload/GET/HEAD, new backend PDF route, denied untrusted source, video range delivery, one credit deduction, stable workspace references and private signing; synthetic rows/objects removed.

Removed duplicate Vite middleware (CRM fetch, unrestricted PDF proxy and hardcoded AI response); /api forwards to configured VITE_API_BASE_URL or localhost:4001. Default frontend port5174 with strict port binding. Same-origin proxy confirmed returning Express validation JSON. See docs/migration/FRONTEND_API_ROUTING.md for AWS hosting contract and remaining legacy persisted references. Frontend build, 11 focused tests and whitespace checks passed. Existing production Vercel config left intact; no deployment or AWS change.

Correction: shared Sidebar already logs out before page callback. Earlier password logout finding was incorrect; removed duplicate revocation in password/Billing callbacks. Final live Sidebar button check tracked in smoke harness. Remaining external integrations and actual migration/cutover are not complete.

# PDF transport follow-up

Implemented Express GET /api/v1/public/pdf with configured-source validation, S3 public-key signing, redirect rejection, bounded 10 MB streaming and PDF signature checks. Updated Step1, custom script flow, result and chat external PDF callers to the backend base. Step1 now checks HTTP failures and shows inline errors. This corrects transport/error handling, not upstream CRM file permissions; remote 403 still needs valid access or a replacement upload. AI 503 remains a separate configuration/provider issue. Both builds and seven focused checks passed; see CONVERSION_REVIEW.md for scope and remaining findings. No database, production, commit or deployment change.

# Latest checkpoint — Supabase SDK retired (17 December 2026)

Active frontend/backend now use custom auth, direct PostgreSQL and S3 only. Supabase SDK dependencies removed from both manifests and lockfiles; legacy runtime and provider tests archived with original hashes under legacy-reference/supabase-runtime-2026-12-17. Dormant PayPal source retained there. Old serverless paths return 410; branch CRM workflow no longer schedules calls. Render template updated, not deployed. See [LEGACY_RUNTIME_RETIREMENT.md](docs/migration/LEGACY_RUNTIME_RETIREMENT.md) for boundaries and remaining gates.

Verification: 222 tests in 45 files passed, frontend typecheck/build and clean backend build passed; built artifacts have no Supabase package imports and whitespace checks passed. The first sandbox suite run could not bind HTTP listeners; the authorized unrestricted rerun passed. Real dev browser/API/PostgreSQL smoke passed company login, profile save, CSRF, draft/read APIs, cookie restore and logout; actual local S3 pipeline passed PDF GET/HEAD, recording range delivery, exactly one credit deduction and private access controls. All synthetic accounts, drafts and objects removed. Test count changed because retired-provider tests were archived and dependency/asset guards added, not because failing active tests were skipped.

No production transfer, commit, push or deployment. Existing persisted Supabase URLs still depend on old storage until production copying/rewrite. Remaining: wider provider/mail/CRM/camera/wallet acceptance, production-source DB/auth/object inventory and repeatable migration/reconciliation tools, AWS resource creation and rehearsal, then controlled production cutover. Dev data is never promoted. Historical checkpoints below are superseded where they still describe installed SDK/default-provider paths.

# Local S3 adapter verified — 17 December 2026

Implemented S3 SDK v3 provider behind the common storage facade, stable /api/v1/assets URLs, on-demand GET/HEAD signing, configurable logical bucket/prefix mapping, private CI signing and wallet/common upload integration. Custom CI services now import provider-neutral asset helpers instead of legacy submissions DB services. Private/public prefix overlap and unrelated backend asset references are rejected. Private CI configured expiry remains one hour; actual AWS temporary credentials may expire earlier. No production objects or references were moved.

Local backend now uses STORAGE_PROVIDER=s3 with the loopback S3 emulator at 127.0.0.1:9100; API 4001/frontend 5174 remain running. Local S3 credentials are dummy, server-only and ignored with env files. See [LOCAL_S3_IMPLEMENTATION.md](docs/migration/LOCAL_S3_IMPLEMENTATION.md) for config and commands. MinIO pulls were denied; the retained local tool is a dev-only Node emulator, not a production service. No usable compose/container was retained.

Verification: 231 tests in 47 files passed, frontend/backend builds and whitespace passed. Frontend custom-mode production build also passed with blank Supabase settings. Startup tests establish custom-auth/S3 can boot without Supabase env or eager legacy client; frontend accidental SDK access fails closed. Real UI smoke passed again; real auth/API/dev-PostgreSQL/local-S3 smoke verified PDF upload/download/HEAD, WebM transport/ranges, one credit deduction, workspace stable URLs and private access boundaries. All synthetic accounts/drafts/objects removed. These do not establish camera/codec, actual AWS IAM/CORS/TLS or every external/wallet/mail integration.

Review fixes pinned by failed then passed tests: preserve private expiry; deny overlapping private/public prefixes; never allow unrelated same-host backend paths via external origin whitelist; remove mandatory custom-mode frontend Supabase configuration. Full-suite compatibility failure for approved external CRM S3 URLs was corrected while retaining its original origin. npm dependency advisories remain a pre-production gate; emulator is dev-only and no forced upgrades were applied.

Legacy SDK packages/default-mode code still exist, and old persisted full URLs are not rewritten. Do not claim repository/package-level Supabase removal or completed production migration. Next: final active-path audit and archival/removal of legacy runtime dependencies, full dev acceptance and remaining mail/provider inputs, then production-source database/file migration tools and AWS resource execution. No git commit/push, deployment or production change.

# CRM reconciliation worker verified — 17 December 2026

Implemented a one-shot Node/direct-PostgreSQL reconciliation worker with no Supabase SDK/configuration dependency. It reports paid-source/local-account differences for the confirmed manual onboarding policy; it does not create accounts, reset passwords, grant credits, write metadata or send mail. Includes fixture and fixed-view direct-PostgreSQL source adapters, bounded complete snapshots, transaction advisory lock, READ ONLY comparison, safe summary/private reports and bounded transient retries. See [CRM_WORKER.md](docs/migration/CRM_WORKER.md). Real CRM source credentials/contract and scheduler setup remain pending; automatic/write-enabled sync is not implemented or claimed.

Verification: 219 tests in 43 files and both builds passed; stale-email regression failed then passed. Real two-connection dev locking/failure-release and unchanged credential/credit checks passed. Compiled fixture worker passed with Supabase settings removed; writes=0. No live scheduler or account mutation, production changes, commit/push/deployment. Next independent code phase is local S3 adapter and remaining runtime Supabase removal; actual CRM source-connected acceptance awaits separate source configuration.

# Tracking edge conversion verified — 17 December 2026

Custom-mode visitor tracking now calls the Node/PostgreSQL endpoint /api/v1/public/tracking instead of Supabase Edge. The tracked source was found under supabase/functions; earlier missing-source claims were an incomplete folder search. Found a GitHub five-minute sync workflow in addition to the previously reported database schedules. See [EDGE_FUNCTION_INVENTORY.md](docs/migration/EDGE_FUNCTION_INVENTORY.md) for callers, retained/dormant functions, schema evidence, exact behavior and remaining CRM worker work.

Verification: 210 tests in 41 files, both builds and whitespace checks passed. Real anonymous Node/dev-PostgreSQL tracking check passed six events, retry safety, trusted IP and identity validation; synthetic session removed. No tracking schema change/new table, production mutation, Git commit/push or scheduler switch. Local custom flags remain enabled. Remaining: CRM worker contract/source transport and implementation, local S3 adapter, runtime Supabase removal and wider end-to-end acceptance. Legacy function/workflow credentials must be moved to secrets and rotated before deployment; no values reproduced in documentation.

# Dev custom mode enabled and verified — 17 December 2026

The coordinated 005–011 development cutover is now COMMITTED. This supersedes earlier statements that it only ran with ROLLBACK or that local custom mode is disabled. No account remapping occurred. Post-cutover readback confirms 1,816 users/passwords; zero public foreign keys/functions/policies referencing old Supabase auth; atomic recording-credit function v1; zero retained smoke accounts/drafts. A local schema/function/constraint/policy/trigger and job-state snapshot was saved in ignored .migration-local/ with restricted permissions; this is a schema recovery artifact, not a complete data backup. Direct cron.job update was denied and rolled back; retry used cron.alter_job. No matching active jobs needed pausing in the successful transaction.

Local backend/.env AUTH_PROVIDER=custom, PORT=4001 and CORS for localhost/127.0.0.1:5174; frontend .env.development.local VITE_AUTH_PROVIDER=custom, API base http://localhost:4001. Frontend runs at http://localhost:5174. Existing Snackify services on 4000/5173 were left alone. These local configuration files remain ignored. No production changes, git commit/push or deployment.

Fresh actual frontend + API + configured dev PostgreSQL smoke passed: company-email UI login, cookie/session and owner workspace, missing-CSRF rejection, profile UI save, SQL resume draft creation, history/billing/analytics reads, reload persistence without a localStorage auth marker, logout/revocation and no Supabase Auth/PostgREST/Realtime requests in the exercised flows. Temporary account and draft were removed. The first browser run stalled on a profile confirmation dialog; the harness now explicitly accepts dialogs and the rerun passed. No application behavior fix was required.

The pre-commit real dev rollback verification also passed onboarding/manual credits/admin roles/resume/recording/script/public/analytics/billing/email-correction checks, using fake provider calls. Real recovery mail remains untested because server mail settings are absent; azure_token_usage is still missing in dev. Storage/AI/camera/wallet/provider and all remaining UI acceptance cases are not covered by the focused browser smoke. Supabase storage and legacy startup client dependencies still exist; runtime independence is not complete.

Utilities added: backend/scripts/apply-dev-auth-cutover.mts (--apply-dev, explicit development only), verify-live-dev-custom-app.mts (running local servers + temporary account), verify-dev-custom-state.mts (readback; optional narrowly scoped smoke-draft cleanup). The apply utility is not a routine test command and must not be rerun blindly. Do not rerun old mapping/consolidation against current credentials.

Next implementation phase: active edge/tracking and scheduled-worker conversion, with the deployed tracking contract/source still required; then locally tested S3 adapter and remaining runtime Supabase removal. Production DB/object migration remains separate from disposable dev testing.

# User scope correction — disposable dev, production-only data transfer

Dev is solely for testing functionality; its rows/buckets are not migrated or promoted. Implement portable PostgreSQL behavior, custom auth, active edge/worker replacements and a Supabase-free target runtime. Implement/test the required S3 adapter locally, but perform object transfer and production URL rewrites later against actual production storage directly. Actual production DB/auth/data migration also uses the real production source, not dev counts/fixtures. See the superseding scope section in [END_TO_END_EXECUTION_PLAN.md](docs/migration/END_TO_END_EXECUTION_PLAN.md). No live reset or transfer authorized/executed by this documentation change.

# Current execution order — 17 December 2026

Follow [END_TO_END_EXECUTION_PLAN.md](docs/migration/END_TO_END_EXECUTION_PLAN.md). The user owns AWS resource creation and complete database schema/data/auth/object migration. Order: live inventory + actual custom-mode dev acceptance; Node edge/worker replacement; local S3 layer; repeatable DB/object transfer and verification tools; full local acceptance; create AWS staging; rehearse; production migration/recovery/stabilization. AWS platform choices/access remain inputs; earlier code-only/deferred-scope instructions below are historical. Current review inspected diffs and missing dependencies; last full executed baseline was 15 December (200 tests and both builds), not a new test run today. No DB, environment, deployment or Git commit was changed for this plan.

# Scope superseded — end-to-end migration (15 December 2026)

The user now owns the complete Supabase-to-AWS migration, including database/data transfer, auth mapping, storage/URLs, active edge functions, scheduled jobs, deployment, staging verification, production cutover and recovery. Earlier code-only ownership and storage/edge deferral statements below are historical, not final scope. See [END_TO_END_MIGRATION_REVIEW.md](docs/migration/END_TO_END_MIGRATION_REVIEW.md) for the current source review, implementation gaps, proposed order, completion gates and required AWS/source inputs. The isolated rehearsal approach and specific hosting architecture remain proposals pending target details; no live resources or source data changed. Current code baseline reverified: 200 tests and frontend/backend builds passed. This does not establish AWS readiness. Narrow .gitignore exceptions now allow migration runbooks and bundled SQL to be tracked.

# Dev cutover checklist prepared — 2026-12-07

Use [DEV_AUTH_CUTOVER_CHECKLIST.md](docs/migration/DEV_AUTH_CUTOVER_CHECKLIST.md) for the exact current-dev sequence. Its read-only preflight checks unmapped UUIDs and source/target credential drift without exposing hashes. The supplied SQL bundle combines 005–011 with one transaction and final ROLLBACK; source bodies and SHA256 values verified. Skip already-completed mapping and defer obsolete-table retirement. These new files were not executed against a database and no environment values were switched. Next: execute the read-only preflight in the dev SQL editor, then inspect its results before cutover. Reset links must target the frontend /password page.

# Dependency audit follow-up — 2026-12-07

Verification after the fallback fixes: **200 tests passed in 38 files**, backend typecheck/build passed, whitespace check passed. Both new regressions were observed failing before their fixes. No frontend code changed in this follow-up.

See [the source and routing audit](docs/migration/SUPABASE_DEPENDENCY_AUDIT.md) for reviewed flows, retained dependencies and the dev acceptance matrix. Fixed two legacy fallback surfaces: `/auth/resolve-email` and the shared Vercel resume/subscription authentication helper now return 410 in custom-only mode. Default mode remains available. Realtime code exists in legacy credit/plan pages; custom mode uses backend polling/focus refresh. Existing cron jobs and visitor tracking remain deferred edge/scheduler dependencies. Deployment must route `/api/v1` to the Node backend and apply AUTH_PROVIDER to every legacy API runtime. No provider switch or live cutover was performed.

# Verification checkpoint — auth and database conversion (2026-12-07)

This checkpoint supersedes the in-progress lists in older sections. The selected scope remains custom auth and database calls. S3 migration and edge-function conversion are deferred; existing storage and visitor-tracking integrations remain Supabase-dependent.

Implemented in custom mode: auth/session/password flows; manual admin onboarding, roles and credits; owner profile/workspace/history; resume/PDF/script/recording writes; public resume and chat; owner analytics and billing; HR directory; Career Identity owner, public and admin workflows; wallet metadata; admin tier/CRM refresh/PDF replacement; interview scheduling; and Email Correction. The user confirmed retaining the existing AWL ID + phone self-service correction flow. It preserves UUID/password/credits, rejects conflicting accounts, moves email references atomically and revokes sessions. This flow does not establish possession of the new mailbox.

Fresh verification:

- Full backend suite: 197 tests in 37 files passed (`npm test -- --maxWorkers=2`).
- Frontend and backend production builds passed. Frontend retains dependency-age and bundle-size warnings.
- Development PostgreSQL cutover verification passed in an always-rolled-back transaction: 10 old auth foreign keys became zero during the test and returned to 10 afterward; the credit trigger was restored. Onboarding, roles, owner data, resume/recording credits, scripts, public reads, analytics/billing and email correction checks passed. No synthetic rows persisted, no real storage objects were created and no emails were sent.
- Isolated browser smoke passed company login, owner/profile/script flows, anonymous public resume, cookie restore, password change and logout. It uses mocked API responses, not a full deployed end-to-end environment.
- Whitespace check passed.

## SQL and cutover handoff

The existing development database already has 1,816 mapped auth users and passwords. Do not rerun identity mapping there. `012_map_supabase_users_into_empty_auth.sql` is a tested, default-ROLLBACK helper for the migration owner on a fresh empty two-table target, before provisioning triggers. It preserves UUIDs and compatible bcrypt hashes, carries restrictions, and copies no sessions, reset tokens or business data.

`011_crm_email_update_cascade.sql` prepares CRM email foreign keys for atomic correction, retaining deletion behavior. It also defaults to ROLLBACK. Staged cutover migrations remain uncommitted in the live development database; the verification script tested them and rolled them back. Coordinate the applicable 005–011 scripts, backups and maintenance window before enabling custom mode; review each script's prerequisites. Historical schema/consolidation/retirement scripts are not a sequence to rerun indiscriminately.

Enable frontend `VITE_AUTH_PROVIDER=custom` and backend `AUTH_PROVIDER=custom` together only after acceptance. The backend flag rejects legacy bearer/admin-header authority and routes supported compatibility URLs to SQL services. Legacy Vercel handlers return 410 in server custom mode. No provider environment switch, git commit, push or deployment was performed.

## Remaining acceptance gates

1. Audit remaining active Supabase callers by route and custom-mode branch. Legacy implementations remain intentionally available in default mode; SDK search counts do not establish runtime usage. Do not claim the entire repository is Supabase-free.
2. Verify deployed runtime grants/RLS, direct PostgreSQL connectivity, independent-connection concurrency and production schema parity. The dev database currently lacks `azure_token_usage`; usage logging reports this nonfatally. Restore/verify the actual production usage schema with the migration owner.
3. Test real recovery/onboarding/correction email delivery with configured server-only mail credentials and an authorized test mailbox. Current automated tests mock mail.
4. Complete real customer/admin UI acceptance against the coordinated custom-mode dev database. Real camera playback, existing-bucket uploads, wallet signing/provider behavior and external CRM/AI services need integration acceptance; isolated tests do not prove these providers.
5. Configure production TLS certificate verification (RDS CA) and shared rate limiting before scaling. Current in-process limits are not shared across replicas.
6. Handle deferred S3 URL/object migration and edge/scheduler dependencies before final AWS independence. No storage URL rewrite has been performed in this phase.

# Priority update — auth and database calls only (2026-12-06)

The user explicitly deferred S3/storage-provider migration and edge-function conversion. Finish custom authentication and direct Supabase Auth/database/RPC call replacement first. Existing storage SDK operations and active edge-function integrations remain in place; do not describe this scoped result as fully Supabase-free. Preserve the dormant PayPal implementation without activating checkout in custom mode.

In progress: SQL public/final resume reads and owner portfolio writes; owner analytics reads; custom admin tier/usage/CRM refresh; billing history and paid-flow guards; Career Identity admin transport and owner submission APIs. Existing custom auth/admin/onboarding/profile/resume/recording/script implementations remain in place. Custom mode stays disabled until the remaining routed workflows and coordinated SQL cutover pass verification.

Still requires explicit completion audit: Career Identity legacy/public/admin database services and wallet metadata; Email Correction recovery and email-keyed dependencies; public chat usage; HR directory; remaining active SDK callers. Do not remove legacy authentication fallbacks globally before these data paths are ready. Production usage schema restoration, runtime grants/RLS and real mail/provider tests remain separate acceptance gates.

# Current scope update — two auth tables (2026-12-04)

This section supersedes historical seven-table and alias checkpoints below. Preserve only confirmed existing application behavior. Preserve existing company-email login through existing business records; no separate auth membership or alias store.

- Fresh empty database: `backend/migrations/auth/schema.sql`. Do not run this on the already mapped development database.
- Existing dev database: `003_consolidate_auth.sql` copies the mapped passwords into `auth_users`, preserves IDs/restrictions/sessions, and leaves the old tables intact. Default ROLLBACK; inspect counts before changing the final statement to COMMIT. Stop auth writes while applying it. Do not rerun it after new auth password changes.
- After successful backend verification, `004_retire_unused_auth_tables.sql` removes the five obsolete tables, default ROLLBACK. No CASCADE; unexpected dependencies block retirement. Back up first. Historical 001/002 are not the current installation path.
- Existing `crm_admins` supplies admin/super-admin roles. Missing table grants no admin privileges. Company-email login resolves through existing public.users.company_email and digital_resume_by_crm.company_application_email. Neither column is added or copied by the auth migration.
- Backend uses only auth_users/auth_sessions; password/reset state is consolidated. Password reset remains digest-only, expiring, single-use; it revokes sessions. Primary-email normalization and separate account UUIDs remain unchanged.
- No live database writes performed for this simplification. Frontend and existing Supabase-dependent business routes have not been switched. Do not deploy this backend against the old seven-table schema without first committing 003.
- Dev 003 was manually committed by the user; 1,816 users/passwords confirmed. Real dev HTTP/database verification passed (see checkpoint below). Next: complete existing password settings/recovery and admin onboarding integration; convert frontend/business queries, auth-dependent triggers and foreign keys. Storage remains last.
- Verification: 111 backend tests pass (including HTTP cookie/CSRF and migration rollback/commit tests); backend typecheck/build and whitespace checks pass. Final review found a primary-login eligibility preservation gap; regression test failed first, then passed after a preflight guard was added. No database migration was executed.

Ruling: use existing crm_admins rather than a new auth role store; preserve primary and existing company-email login through the current business records. Per-process rate limiting replaces the database table for local development; it resets on restart and is not shared between replicas. Deployment must supply equivalent shared protection before scaling.

### Step2 scripts, introduction generation and login activity converted — 2026-12-05

Custom Step2 now loads and saves the owned job script through GET/PUT /api/v1/resumes/:jobId/script. It preserves the existing [[SPEED:X.X]] encoding,0.5–2.0 speed range and regeneration counter; successful regeneration increments the counter in the same locked update as its text. Writes compare the previously loaded description and reject another tab's edit rather than silently overwriting it. Resume status, recordings and credits are unchanged. Existing legacy Career Identity freeze checks still apply to script writes.

New useCustomScriptFlow binds the initial resume selection and server owner, waits for auth, creates placeholder jobs through the converted resume API using an owner-scoped retry key, loads recording status through the recording API, and guards asynchronous extraction/generation/save results against changed selection/account. Start Recording waits for a successful script save. Custom Step1 and Step2 call the Node backend /api/v1/introductions through cookie/CSRF transport; owner IDs/emails are never accepted for usage attribution. Legacy mode retains its Vercel endpoint and direct-client paths. Explicit VITE_USE_MOCK_AI remains available; custom backend/provider errors are shown rather than silently storing a fabricated introduction. This intentional error handling difference makes missing server configuration visible before cutover.

Azure settings remain server-only: AZURE_OPENAI_API_KEY, AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_VERSION, AZURE_OPENAI_DEPLOYMENT; optional AZURE_OPENAI_MODEL and AZURE_MAX_TOKENS (default800). The Node adapter preserves the prior deployment-based request, career-coach system message and max_completion_tokens behavior using built-in fetch, bounded timeout and generic client errors; no new SDK dependency. Existing installed AzureOpenAI request construction and [Microsoft Azure endpoint documentation](https://learn.microsoft.com/en-us/azure/ai-foundry/model-inference/concepts/endpoints?tabs=python) informed compatibility. No real Azure call was made in verification. Configuration must be supplied to the backend rather than relying on Vercel-only environment settings.

Usage logging writes the existing azure_token_usage fields and daily UTC owner/product/task aggregate through PostgreSQL. Per-aggregate advisory locks and SQL increments avoid read/modify/write lost counts among converted callers. Existing token lists, latest success/error state, model/deployment/request metadata and accumulated latency are retained. Duplicate daily rows cause a safe logging warning rather than an implicit merge. Failure logs use generic error codes while preserving configured model/deployment and elapsed latency. Logging failures do not discard a valid AI result, matching the original logger's nonfatal behavior.

Read-only dev audit found no regenerate_count on either job table and no public.azure_token_usage table at all. Prepared010_script_regeneration.sql adds only the existing application regeneration field when missing and rejects incompatible existing types; default ROLLBACK. No replacement usage table or new auth table was invented. The data-migration owner must restore the actual production azure_token_usage schema/constraints/data and verify its runtime grants before usage reporting can be accepted on AWS. The current dev warning for the absent table is expected; embedded tests use the columns from the existing tokenLogger contract, which does not prove the unseen production DDL matches. Do not interpret successful script generation as verified production usage reporting.

Custom login now updates only an existing public.users.last_login using server time and validated session identity after successful sign-in. It never creates a business row; timestamp/grant failures remain nonfatal to login, preserving the prior browser side effect. Session refresh does not update last_login. Pending Step2 draft keys are cleared with the existing owner-scoped logout cleanup.

Verification:146/146 backend tests passed across24 files; frontend/backend builds and CRLF-aware whitespace checks passed. HTTP tests cover script reads/saves, ownership, stale edits, strict introduction input, cookies/CSRF/header impersonation and usage aggregation/failure handling. Independent review found failure metadata/latency loss; regression failed first and passed after correction. Isolated mock browser smoke passed saved Step2 loading, regeneration/save, changed-resume rejection and auth/profile/password/logout cleanup. Dev verification temporarily applied005–010 and checked script speed/count and last-login updates using a fake AI provider, then rolled back all changes; ten original FKs and the exact credit trigger function were restored, with zero synthetic rows, real objects or real emails. Missing usage schema generated the expected nonfatal warning.

Ruling: preserve the production usage table as the migration owner's responsibility, add only confirmed existing script fields, and keep custom provider failures explicit. Costs: usage cannot be accepted until the real schema is restored; custom mode needs working backend Azure configuration instead of automatic fake text. No custom-mode enablement, SQL commit, git commit/push or deployment. Keep005–010 uncommitted and old auth tables intact.

Next: public/final resume resolution and visitor analytics (including the active track-resume-session edge path), owner analytics reads and remaining Career Identity/admin/Email Correction callers. Public tracking is a separate unauthenticated flow; it has NOT been converted or disabled in this phase. PDF proxy/extraction, real Azure usage/schema/grants, multi-connection aggregation and deployed runtime-role/RLS remain verification gates. Storage remains last.

### Recording uploads and atomic credit consumption converted — 2026-12-04

Custom mode now uses authenticated GET /api/v1/recordings/:jobId/context and POST /api/v1/recordings/upload. The backend derives the source table, owner, email and bucket from owned database records; browser CRM flags, user IDs and cached balances never authorize writes. Regular recordings retain storage_path/duration_seconds/size_bytes; CRM recordings retain video_url/duration/file_size/status. No new tables or columns are required. Real dev audit confirmed these schemas and both recording buckets have a50MiB limit; the API enforces that limit and WebM validation.

Prepared 009_atomic_recording_credits.sql, default ROLLBACK. It preserves the existing two BEFORE INSERT triggers and replaces their function with a conditional UPDATE ... WHERE credits_remaining>0 RETURNING balance. The database alone deducts one credit when a recording is first inserted; updates/replacements do not charge. Regular jobs use profiles; CRM jobs use the linked CRM balance, matching the existing trigger behavior without creating profiles or synchronizing a CRM debit back into a profile. Profile-to-CRM synchronization and the manual absolute-credit workflow remain unchanged. SQL validates both expected triggers and rejects ambiguous CRM ownership. Custom uploads require the tagged/enabled atomic trigger; no silent uncharged fallback. Apply009 only at the coordinated cutover, with legacy browser credit writes stopped. Do not commit it now.

Uploads prepare an owner-checked snapshot, store a unique new object, then revalidate session/ownership and the previous recording reference in a transaction. Profile→CRM→job lock order and owner serialization prevent concurrent debit races; a second job competing for the last credit fails without saving or taking the balance negative. Request UUID plus content/duration digest recognize the latest saved retry; replacement CAS rejects stale retries after a newer recording. Failed saves remove only their own new object; old objects remain for snapshots. An uncertain COMMIT acknowledgement keeps the object and supports retry/reconciliation. A concurrent identical retry cleans its unused object only. Duplicate historical recording rows fail for review rather than updating all rows.

Record.tsx custom mode reads owner access through the API and uploads using cookie/CSRF transport. It preserves the original camera/preview flow and the default-provider path. The browser never deducts credits in custom mode. Existing recordings can be replaced at zero credits; first recordings require credits. Placeholder jobs are created through the converted resume endpoint with a retry UUID. The page binds the original resume selection and refuses a cross-tab switch before upload or adopting an asynchronously created job; late responses cannot overwrite another account/selection's cached result. Temporary draft keys are owner-scoped and cleared on custom logout. Multipart upload strips codec parameters from Blob content type because unquoted comma-separated codecs are rejected by the installed multipart parser; a real HTTP regression exposed this and passed after normalization.

Dev rollback-only verification temporarily applied005–009, exercised regular and CRM first uploads/retries/replacement with fake storage, then restored all ten foreign keys and the exact original credit function. No real objects or emails were created; no synthetic rows or cutover changes persisted. Independent review found the cross-tab target issue; two regression tests failed first and passed after binding the selection. No additional important backend findings.

Final verification:142/142 backend tests passed across23 files, including authenticated multipart uploads and last-credit competition. Frontend/backend builds and CRLF-aware whitespace checks passed. Isolated mock browser smoke passed auth/workspace/profile/password/logout and both pending-draft cleanup checks. Existing build warnings concern dependency age, eval and bundle size.

Remaining verification gates: real camera capture/playback, real bucket uploads, competing independent PostgreSQL connections, and the actual deployed least-privilege runtime role/RLS. Embedded integration covers last-credit competition and HTTP auth/CSRF/owner validation; this does not establish every deployed AWS behavior. Existing storage remains Supabase-backed until the final S3 phase. Step2 script/AI calls, public/final resume resolution and analytics (including the original public.users.last_login update), Career Identity/admin/Email Correction still contain legacy dependencies and are later phases. Keep custom mode disabled. No user SQL action, commit, push or deployment now.

Next: convert remaining script-generation/Step2 and analytics writes, then public/final resume reads and remaining application consumers before enabling custom mode. Storage stays last.

### Resume creation, upload and description converted — 2026-12-04

Custom-cookie resume create/upload/description requests now use direct PostgreSQL and the validated session owner. The existing storage provider and bucket names remain unchanged for the later S3 phase. Default Supabase mode remains available; custom mode is not enabled globally.

Draft creation preserves regular initial three-credit behavior and CRM balances without duplicating grants. Optional request UUIDs make browser retries idempotent; UUIDs are normalized before cross-table advisory locks. Supplied IDs, emails and CRM flags cannot select another owner. A CRM account with a missing UUID link fails for correction instead of receiving regular free credits. Description changes retain status and credits.

PDF uploads validate format/size and ownership before storage, use a unique object key, then recheck session, ownership, editing freeze and the previous URL before updating PostgreSQL. CRM replacement history commits with its URL. Failed updates clean only the attempted new object; old files remain for existing snapshots. An uncertain COMMIT acknowledgement retains the new object for reconciliation instead of risking deletion of a committed reference. Failed rollback connections are discarded. Browser pending-create keys are owner-scoped and cleared on explicit selection/logout.

Verification covers retry normalization, owner isolation, unchanged credits, upload replacement races, revoked sessions, transaction rollback, editing freezes and authenticated multipart HTTP requests. Storage operations are mocked; full browser PDF extraction and real storage transfer remain unverified. The dev rollback-only integration also passed resume creation/replacement/description alongside prior auth/admin/profile checks, with zero real objects/emails and zero persisted synthetic rows; all ten original auth foreign keys were restored.

Final verification: all128 backend tests passed with --maxWorkers=1; backend build and CRLF-aware whitespace checks passed. Isolated mock browser smoke passed login, workspace/profile, reload, password and logout checks. The initial parallel run had one embedded-database setup timeout and a detached browser frame; both passed when rerun separately. Frontend build passed during this phase with existing bundle/dependency warnings.

No new SQL is required for this phase. Keep custom mode disabled and 005–008 uncommitted until the remaining application conversions pass. Next: recording writes and atomic credit consumption, analytics writes, then remaining Career Identity/admin/Email Correction and public resume paths. Storage migration remains last. No commit, push or deployment performed.

### Owner profile, dashboard reads and history converted — 2026-12-04

Custom-cookie GET/PUT /api/v1/profile, GET /api/v1/subscription/me, GET /api/v1/workspace[/plan] and GET /api/v1/resumes/history now use OwnerWorkspaceService with direct PostgreSQL and transaction-local validated session identity. Owner IDs and CRM flags supplied in query strings never select another user's data. Profile edits accept only existing form fields (names, phone, location, job title, company, bio); email/roles/tiers/credits/IDs cannot be changed through that endpoint. Missing profiles return404 rather than automatically creating a profile or credits. Existing tier fallback is preserved: a profile or linked CRM record establishes the default product, public.users alone does not. CRM balance/active flag takes precedence over profile credits.

Read-only dev audit confirmed resume_sessions.resume_id and portfolio_settings.user_id are text while job/owner IDs are UUIDs; queries cast these explicitly. The dev profiles clone lacks phone/location/job_title/company/bio although the existing Profile form and API already use them. Prepared additive 008_existing_profile_fields.sql, default ROLLBACK, adding only missing fields to the existing profiles table. No new auth/business table. Review with the data-migration owner; do not drop/recreate existing columns or invent profile rows.

Workspace queries preserve CRM versus regular mode, stored resume references, latest owner recordings and scoped analytics counts. UUID ownership wins: explicit conflicting job/recording user IDs are excluded. Unlinked CRM history may match only email addresses with consistent ownership; conflicting primary/alias/unknown mappings are not merged. External CRM resume/portfolio/name fallback uses only those safe addresses and does not create records or grant credits. Placeholder api-resume behavior remains for a CRM account with an external resume but no local jobs. Existing storage URL resolution remains behind the current storage service; no S3 transfer or database URL rewrite occurred. Portfolio settings choose the latest row for the verified owner.

ResumeWorkspace custom mode now uses the owner APIs instead of direct database reads/realtime. Balance refresh occurs on focus and every30 seconds while visible; legacy provider subscriptions are unchanged. Cached state remains presentation only, keyed by server identity; custom logout clears the matching cache and late requests do not repopulate a previous owner's cache. Profile handles aborted loads without prematurely hiding its loader, checks the returned owner ID, and rechecks current session identity before saving. Step1 custom initialization uses the owner workspace/history and no longer sends Supabase auth tokens; create/upload/description transports use the shared authenticated API client. Those backend writers still use their old Supabase repositories/storage service and are the next conversion, not claimed RDS-ready here.

Fixed /resumes/history routing before /:castId (previous order swallowed history). Custom owner/admin dispatch normalizes case/trailing slashes so URLs such as /HISTORY/ cannot fall through to legacy logic. Regression test reproduced418 from the fallback route first, then passed after normalization. Existing default-provider paths otherwise remain in place.

Verification: 111 backend tests pass; frontend build and backend typecheck/build passed. Owner HTTP tests cover query/CRM-flag forgery, mass-assignment rejection, CSRF, header impersonation, owner isolation and history route variants. Isolated browser smoke passed owner workspace/profile save plus prior auth/password/logout checks, with fake accounts/API and all external requests blocked. Harness selector and mock PUT-CORS issues were corrected; actual API CORS already permits the methods. Fresh review found no important owner-data issues; manual follow-up found/fixed the route-variant regression.

Real dev dry run applied 005–008 only inside an always-rolled-back transaction and verified synthetic profile read/edit, unchanged credits, tier, workspace/history, and prior onboarding/admin operations. Zero persisted synthetic rows, zero real email/CRM requests, all10 original auth FKs restored. No provider switch, SQL commit, git commit/push or deployment. Build warnings remain the existing dependency-age/eval/large-bundle warnings.

Next: convert resume create/upload/description backend writers while preserving existing storage and credit behavior; then recording/analytics and remaining Career Identity/admin/Email Correction data paths. Keep custom mode disabled and do not commit005–008 yet. No user SQL action is needed now.

### Add Admin, role management and overview converted — 2026-12-04

Custom-cookie requests to the existing GET /api/v1/admin/me, GET/POST /api/v1/admin/accounts, PATCH /api/v1/admin/accounts/:email/role and GET /api/v1/admin/business-overview now use direct PostgreSQL through validated session context. The custom router is mounted before legacy admin authentication. Requests without custom cookies still reach the existing provider path; invalid/expired custom cookies never fall through. The old POST guard remains as defense if an unusual URL bypasses normal custom dispatch. No new frontend forms or endpoint URLs were introduced, and no new SQL file is needed for this step.

New AdminAccountsService preserves the original permissions: admins can create admins; only super-admins can grant super-admin or change account roles. New identities require a supplied 6–128-character password (existing route minimum), and provisioning trigger007 creates public.users. Existing primary UUID/hash/restrictions are reused unchanged; no supplied password overwrites an existing password. Admin membership and new identity/public-user creation commit or roll back together. No CRM customer row, credits, profile, payment or new notification email is created by Add Admin, matching the previous admin-account route. Known company-address collisions require using the primary address rather than implicitly granting another identity's role.

Role changes reuse the same advisory lock key as legacy set_crm_admin_role and preserve its self-demotion, last-super-admin and no-op/conflict guards. New account creation also shares the customer-onboarding email lock. Revalidation occurs inside the transaction, and existing session role reads immediately reflect membership changes. Business overview calculations are unchanged: its reader is injectable, and custom mode reads the same fixed columns via PostgreSQL. A serialized read queue avoids issuing concurrent queries on one pg client; default-provider reporting still uses its original reader. The report remains super-admin-only.

Verification: all 103 backend tests pass, including cookie/CSRF HTTP dispatch, invalid-cookie/header impersonation rejection, permissions, role races, membership-insert rollback, unchanged imported credentials/restrictions, super-admin-only report access and calculation parity. Backend typecheck/build and CRLF-aware whitespace checks pass. Fresh review found no important findings.

Real dev dry run passed Add Admin login/role changes and the PostgreSQL overview alongside prior onboarding/credit checks, with 005/006/007 applied only within an outer transaction that rolled back. Zero synthetic rows persisted, zero real emails sent, all 10 original Supabase FKs restored. The first run's final cleanup assertion had an unused bound SQL parameter (42P18) after rollback; this test-script issue was fixed and the complete verification rerun successfully. No existing customer's password or actual admin role was changed.

Still staged: no provider switch, SQL commit, commit/push/deployment. Before cutover, disable old auth writes and provision runtime grants with005/006/007. Next connected conversion is the remaining owner/profile/dashboard/resume data paths and session consumers, plus Email Correction/external dashboard enrichment. Actual recovery/credentials mailbox delivery remains pending local server settings and authorized real-email testing. Storage remains last.

### Manual Add User and credits converted — 2026-12-04

Live read-only audit found the original auth.users AFTER INSERT trigger on_auth_user_created_users_table invokes handle_new_users_table(), inserting public.users(id,email,tier='digital_resume',created_at,last_login). It does not create a profile. This dependency was missing from earlier public-table-only trigger audits. New 007_auth_account_provisioning.sql reproduces that behavior on public.auth_users via a separate trigger/function, preserving the existing source trigger until cutover. No profiles, payment records or credits are created by this trigger. Apply only after mapping/business restore and 005/006; default ROLLBACK. Review runtime grants/function ownership before deployment.

Custom-mode admin endpoints GET/POST /api/v1/admin/customers and PATCH /api/v1/admin/customers/:email/credits now use direct PostgreSQL with validated session context. They never accept legacy bearer/admin-email fallback. Actor role is rechecked from crm_admins inside each transaction. Onboarding authorizes before the external name request and rechecks before writing. External CRM is consulted for name only, never payment/credit entitlement. Server owns initial four credits, actor attribution, active flag and zeroed stats. Customer creation also requires the provisioning trigger and correct new auth UUID linking; missing cutover setup returns 503 and rolls back. New primary identities are created once; existing UUID/hash/restrictions stay unchanged; known company-email collisions are rejected rather than merged. Duplicate retries are conflicts and never re-grant credits.

Manual credits set the requested absolute nonnegative integer in linked profile and CRM in one transaction, preserving the existing profile-to-CRM trigger. Lock order is profile then CRM to match that trigger; no profile/payment is created. Ownership changes or multiple CRM rows sharing a UUID stop the operation. A failed stats/credit write rolls back the whole operation.

Added server-only Microsoft Graph transport using existing TENANT_ID, CLIENT_ID, CLIENT_SECRET and SENDER_EMAIL, plus AUTH_LOGIN_URL and optional AUTH_RESET_URL. Never use VITE_ for these secrets. Set AUTH_LOGIN_URL to the actual frontend /auth and AUTH_RESET_URL to /password for hashed reset-link delivery. Production URLs must be HTTPS; HTTP is allowed only for explicit localhost development. Credentials mail is attempted only after the account transaction commits. Response reports accepted/failed/not_configured truthfully; no mock success or password logging. New accounts receive the preserved initial password; existing-account notification explicitly says to keep the existing password (the prior handler incorrectly sent the default even for existing accounts). Graph acceptance is not proof of mailbox delivery. Recovery uses the same mailer only when reset URL and server settings are ready; otherwise endpoint remains 503. No real email was sent or real CRM request made in verification.

ResumeManagementConsole custom Add User, customer listing and manual-credit actions now use these backend endpoints; the previous custom-mode onboarding block is removed. Default Supabase mode/PayPal source remains intact. Custom list includes local profile/tier/logs, resume and latest job-request details; external portfolio/stage/assignment streaming remains part of later dashboard conversion. Add Admin/account-role management remains separate pending conversion; custom-cookie POST /admin/accounts explicitly returns 503 rather than creating an inconsistent legacy Supabase account. Customer onboarding is not the same operation as granting an admin role.

Verification: embedded SQL/HTTP/browser-client tests cover initial credits/stats, public-user trigger, unchanged existing credentials/restrictions, duplicate handling, rollback/no-mail on stats failure, absolute credit sync/retries, nonadmins/revocation/CSRF/header impersonation, and injected actor/credit rejection. Mail transport tests use mocked provider responses. Fresh review found no important issues. Frontend build, backend typecheck/build and CRLF-aware whitespace checks pass; all 95 backend tests passed, including HTTP authorization/CSRF tests.

Real dev verification applied 005/006/007 temporarily in one always-rolled-back transaction, created synthetic admin/customer data, checked public.users provisioning, CRM UUID/four credits/stats and repeated absolute credit synchronization. Passed with zero persisted synthetic rows and zero real emails. All 10 original Supabase FKs were restored by rollback. These scripts have NOT been committed in dev by the assistant; keep provider switch disabled and keep old tables until remaining conversions/workflow tests pass.

Next: convert Add Admin/role-management writes, remaining direct frontend data/session calls (including external dashboard enrichment and Email Correction), and test real mail only after local settings and an authorized test mailbox are supplied. Then full dev UI verification, coordinated 005/006/007 cutover and eventual legacy retirement. No new SQL needs to be run by the user now.

### Frontend auth integration staged — 2026-12-04

Implemented the browser custom-auth client and provider integration, opt-in via VITE_AUTH_PROVIDER=custom. No local environment/provider switch was made. Existing deployments default to Supabase until direct database callers and onboarding are converted; do not enable this broadly or claim the application is Supabase-free. Existing Supabase SDK persistence/refresh/URL-session detection is disabled in custom preview mode so it cannot pick up another legacy browser account. Supabase environment values are still required for remaining database/storage code.

Custom mode connects AuthContext, both sign-in pages, sign-in redirect guard, canonical account/role/tier routing, Dashboard tier guard, Profile backend requests, admin API/guard, and subscription/Career Identity API transport. Protected requests send cookies and in-memory CSRF; no fabricated Supabase access tokens or x-admin-email authority. LocalStorage authToken/userData never establish custom identity; restoration calls /auth/session, and stale restore failures cannot clear a newer login. Server derives display names and product/CRM metadata from existing tables without new auth/business rows.

Added authenticated POST /api/v1/auth/change-password: requires origin/CSRF, a valid session, current-password verification, compare-and-swap credential update, clearing reset tokens, and revocation of every session. Incorrect current password is 422 and does not log out a valid session. Custom password UI stays at /password; it supports normal change and hashed reset-link completion via URL fragment token, removed from address bar immediately. UI retains the existing eight-character/composition requirement; backend change/reset bounds are 8–128. Account-creation helper still requires its existing 12-character minimum (existing manual default has 12). Reset-link requests remain 503 until real delivery is configured; do not treat browser-only legacy OTP state as reset authorization.

Onboarding, admin account management, Email Correction and active direct browser database queries are not yet converted. The staged custom Add User action and Email Correction route fail explicitly rather than writing to legacy Supabase Auth. Existing default-provider behavior and blocked PayPal code remain intact. Some resume/admin/Career Identity pages still call Supabase getSession/CRUD directly and need conversion before end-to-end customer testing. Profile and current backend business APIs still use existing server-side Supabase DB repositories: cookie transport does not make them RDS-ready by itself. withAuthSession must be wired as those operations move to PostgreSQL.

Tests: 84 backend tests pass, backend typecheck/build pass. Isolated Puppeteer/Vite browser smoke with fake Supabase config, mock API and external requests blocked passed both login pages, company login, cookie restoration, absence of localStorage auth markers, incorrect-current-password handling, password update/re-login, logout, and lack of bearer/admin headers. The first harness run failed because it selected explicit type=submit on an implicit-submit button; explicit button types and correct Tailwind working directory resolved the harness setup. Browser mock tests complement, not replace, real dev integration. Original CRLF endings preserved; whitespace check uses cr-at-eol. Frontend build passes with existing dependency-age/eval/large-bundle warnings.

Final review: no critical/important findings. Ruling: stage provider behind configuration instead of switching every browser now, because unconverted direct Supabase calls require its session. This costs a later explicit enablement/cutover step. Production frontend/API must be same-site (prefer a same-origin reverse proxy/custom domains) for the configured SameSite=Lax cookies; separate vercel.app/onrender.com sites cannot be fixed merely with credentials:include. Real mail delivery, direct data access, account provisioning and legacy auth removal remain cutover gates. No SQL committed, no customer password modified, no commit/push/deployment performed by this step.

Next: convert the existing manual Add User/admin-account/credit operations into authorized transactional backend APIs; implement server mail delivery using existing server-only configuration; convert remaining browser data access and session consumers, then run full dev workflows before committing 005/006 and retiring legacy auth.

### Database Auth-reference cutover prepared — 2026-12-04

Live read-only catalog audit: 10 public FKs reference auth.users; digital_resume_by_crm.before_insert_set_user_id calls set_user_id_from_auth(); three functions (get_admin_influencer_details(text), get_admin_overview(), get_influencer_stats()) use auth.uid(); 11 public policies use auth.uid()/auth.role(). No matching public views or column defaults were found in this snapshot. Admin/influencer function guards use profiles.role, which must remain intact independently of crm_admins permissions. Source RPC get_auth_email_by_company_email definition is not checked into the repo; new backend resolves company emails directly from the existing business tables.

Prepared 005_repoint_auth_references.sql: discover/repoint public auth.users FKs while preserving names/actions/deferrability/validation state; fail if source UUIDs are unmapped; switch the CRM trigger lookup to public.auth_users with normalized email. No identities, credits or source auth tables are deleted. Prepared 006_replace_supabase_session_checks.sql: replace auth.uid()/auth.role() calls in existing function bodies and policies while preserving their business logic, roles and commands. Unknown remaining function/policy auth references abort the transaction. These are coordinated cutover scripts, both default ROLLBACK, not instructions to commit now.

New withAuthSession() transaction helper passes a digest of the opaque session token using SET LOCAL and revalidates identity in SQL through auth_sessions/auth_users. Missing, expired, revoked or disabled identities fail closed. It does not trust caller-supplied user IDs/roles, browser headers or Supabase JWTs. Convert each authenticated business operation to this helper as it moves from Supabase to direct PostgreSQL; helper creation alone does not migrate those routes. Policy service access requires the actual dedicated DB role digital_resume_service; do not assign that role to browsers or the general API user. Provision least-privilege RDS runtime/worker roles and policy grants explicitly; existing policy TO roles are not rewritten automatically. Owner policies must be tested using the actual runtime role, since table owners can bypass RLS.

Real dev dry run used both scripts in one always-rolled-back transaction: all 10 old public FKs became zero, old auth-dependent public functions/policies became zero, then rollback restored all 10 FKs. No cutover changes persisted. Optional repeat command from backend: node --import tsx scripts/verify-auth-reference-cutover.mts (dev only, local credentials). It takes short schema locks and deliberately rolls back.

Remaining code dependencies include AuthContext and both sign-in pages; Password/Profile and resume/admin/Career Identity session callers; backend authenticate legacy Supabase verification/fallback; admin routes using Supabase auth.admin; Vercel resume-chat/generate-introduction token checks and email-correction admin API. Original supabase/ migration files and Supabase function sources remain historical source artifacts, not RDS install scripts. Do not mass-replace auth schema names or commit 005/006 before these active callers/business writes are converted and verified. Storage/auth internal policies are a separate storage-phase dependency; do not remove source auth/storage schemas now.

Verification: six targeted PostgreSQL tests passed, including FK rollback/delete/deferrability, CRM trigger lookup, owner RLS reads/writes, invalid/revoked session rejection, dedicated service-role behavior and transaction context cleanup. Fresh review found no critical/important issues. Full suite: 75 backend tests passed; typecheck/build and whitespace checks passed. No commit/push/deploy performed.

### Consolidated dev backend verified — 2026-12-04

User committed 003 and reported 1,816 users/passwords. Independent read-only check confirms 1,816 consolidated hashes and zero differences from old auth_credentials. New `backend/scripts/verify-dev-auth.mts` ran against dev using the application PostgreSQL adapter and local HTTP auth router. All synthetic writes lived inside an outer transaction that deliberately rolled back; no customer credentials changed, no test account/CRM/admin rows persisted, and no external emails were sent. Recovery delivery was a memory-only test adapter; real email delivery is still pending.

Passed primary/company password login, bcrypt-to-scrypt upgrade, admin and super-admin session role refresh, HTTP cookies/session refresh, logout CSRF rejection and valid logout, single-use reset and session revocation, disabled-account denial. Three eligible existing company aliases resolved read-only to expected account UUIDs; this does not prove all historical ambiguous rows work or verify customer passwords.

Inspected live dependency: digital_resume_by_crm.before_insert_set_user_id invokes public.set_user_id_from_auth(), which looks up auth.users by NEW.email and sets NEW.user_id. Must replace this during coordinated account/business-write conversion; do not remove Supabase auth.users or repoint only the FK while leaving this trigger. Frontend, existing business/admin endpoints and this trigger still use legacy Supabase dependencies. Keep all old tables; 004 remains deferred.

To repeat the optional dev smoke check: from backend run `node --import tsx scripts/verify-dev-auth.mts` with direct dev DATABASE_URL and the explicitly authorized dev SSL mode configured. It needs the legacy auth_credentials table for comparison, a local HTTP port, and dev DB access; do not use on production. It inserts only unique synthetic auth/CRM/admin data with zero CRM credits, checks behavior, and always rolls back. RDS must use verified TLS; temporary dev certificate bypass remains dev-only.

### Company-email correction — current behavior

Code trace: src/pages/Auth.tsx calls AuthContext.login, which invokes resolveLoginEmail (users RPC, then CRM company email) before Supabase password login. DigitalResumeLogin currently calls Supabase directly, so support differs by entry point; frontend cutover is still pending. RPC SQL definition is not checked into this repository. Backend auth.service.ts also resolves company email through the same business tables.

Custom backend now resolves an entered company address to a primary auth_users account via existing business email and optional linked UUID; validates that account's password/restrictions. No company-email values need to be inserted into auth_users or another new table. Missing, contradictory or multi-owner business mappings fail only that company-email login. Duplicate consistent rows resolve to one owner. Primary accounts take precedence over aliases, preserving separate accounts. This is an intentional deterministic rule for conflicting legacy data; no accounts/credits are merged. Recovery remains primary-address only and never sends reset tokens to unverified company addresses.

003 reports alias ownership categories without exposing emails or changing business data. Known ambiguous dev records do not block the entire migration. Report counts indicate ownership resolution, not verified account eligibility or mailbox verification. Existing enabled entries in the historical auth_login_emails table still require review before that table can be removed.

Final company-email delta review: no important findings; all 69 backend tests, typecheck/build and whitespace verification passed. No live database changes performed.

Tests added: actual password login via both business columns, normalization, duplicate owner, cross-source conflict, primary collision, contradictory/unlinked mapping, restrictions and recovery isolation; migration preserves both company columns through consolidation/retirement.

---

# Supabase removal — clean implementation plan

**Status:** Planning only. Today's provisional implementation, auth files, copied function archives and accumulated audit documents have been removed. Existing repository sources and the user's pre-existing Google wallet change remain. Work stays on `development-main`; no branch switch, commit, push or production change is implied.

**Goal:** Implement custom authentication, then adapt the existing application to ordinary PostgreSQL. Test supported workflows locally before deciding which Edge Functions require conversion. Storage/S3 is deferred.

## Scope and business behavior

- Admin confirms payment, creates/adds the customer account and manually assigns credits. Preserve this process; identify the exact admin tool/API before replacing it.
- Do not automatically approve accounts or grant credits because a CRM row has a sale value. Do not restore spent credits, reset existing passwords or infer administrator roles from client data.
- Direct PayPal checkout is currently blocked. Keep its existing code and blocked behavior for future use. Do not implement/activate new payment capture endpoints now.
- Use dev Supabase strictly as ordinary PostgreSQL for the replacement auth/data implementation, through a direct PostgreSQL connection. Existing storage may temporarily retain its current integration.
- Keep existing business table structures and user UUIDs wherever possible. Preserve roles, restrictions, ownership, balances, subscriptions, public identifiers and JSON content.
- Original function source already in the repository stays in place. The eleven supplied function attachments remain available at their original attachment location; do not copy or convert every function in advance.
- The application developer supplies code, auth SQL, mapping/import tools and validation instructions. The team executes production data/file migration and AWS provisioning/dump/restore. Do not replace current production data with a dev dump.

## Phase 1: Establish the baseline and auth contract

1. Verify existing backend tests/typecheck/build and frontend build; record existing failures separately.
2. Identify how the real administrator creates accounts, chooses a password or invitation, assigns credits and edits account access. Trace that actual operation rather than assuming the unused AdminSync screen is the current workflow.
3. Obtain the development PostgreSQL connection through local secure configuration (`DATABASE_URL` in backend/.env). Never post secrets, password hashes or exports in chat.
4. Inspect actual auth methods, password-hash formats, verification/ban/deletion state, aliases and roles. Email identities alone do not establish password-only login; check MFA/passkeys.
5. Agree the backend/frontend origins and session-cookie/CSRF behavior before implementing browser authentication.

**Gate:** The current login/admin behavior and required auth data are understood. No schema/import is executed on production.

## Phase 2: Create custom authentication

Create focused migrations and modules as needed during implementation—not placeholder copies of all future components.

### Tables in the public schema

| Table | Required data |
|---|---|
| `public.auth_users` | Existing UUID/email/restrictions; password hash and algorithm; one hashed expiring reset token |
| `public.auth_sessions` | User FK; unique token digest; idle/absolute expiry; revocation |

Existing `crm_admins.email/role` remains the permission authority. Existing company-email login is preserved through the business tables; no separate alias store, new role system or invitation flow is introduced. Rate limiting is bounded per backend process; a shared gateway/Redis equivalent is required before multiple replicas.
Use restricted database grants; public schema does not mean public API access. Password/token hashes must never be exposed through browser CRUD or responses. Avoid collision with the existing business table `public.users`.

### Mapping and import

1. Write and test offline mapping from an authorized export. Preserve source UUIDs, compatible password hashes and account restrictions exactly.
2. Normalize emails by trim/lowercase only. Explicitly resolve duplicate identities, conflicting aliases, unmatched admins and orphan business ownership. Never silently merge accounts.
3. Do not import Supabase sessions/recovery tokens, create profile rows, send emails or grant credits during mapping/import.
4. Supply dry-run, validation and transactional import commands. Exact reruns are no-ops; conflicting reruns fail without overwriting identities or credentials. Protect sensitive files and redact reports.
5. Repoint the 13 confirmed application foreign keys from auth.users to public.auth_users, preserving CASCADE/SET NULL/RESTRICT behavior. Verify indirect and unconstrained ownership too. Keep Supabase internal auth tables separate until retirement.

### Backend and frontend auth

Implement the confirmed admin account-creation flow, login/logout/me, password changes/recovery, verification and permissions. Propose opaque server sessions with Secure HttpOnly cookies, digest-only storage, CSRF/origin controls and explicit expiry/revocation. Verify imported password algorithms using real compatibility fixtures; use a reviewed modern password library for new credentials.

Replace Supabase token checks and frontend session handling. Identity/roles come from the server; admin-email headers and localStorage markers never establish authority. Choose new-password invitations only if they preserve the confirmed admin workflow or the user explicitly approves the change.

**Tests:** UUID/role/restriction mapping, import dry run/retry/rollback, password compatibility, login/reload/logout, expiry/revocation, recovery single-use, CSRF, owner/admin isolation, and no credential leakage. Test actual PostgreSQL permissions/schema as well as unit tests.

**Gate:** Auth works locally with development data, account ownership remains correct, and manual credit assignment has not been replaced by automatic grants.

## Phase 3: Adapt the existing application

1. Replace backend Supabase database clients, repositories and direct service/route queries with parameterized PostgreSQL access and transaction helpers.
2. Preserve portable functions/triggers where useful; remove dependencies on Supabase-specific auth functions, roles, grants and error codes. Preserve views, indexes, constraints, Career Identity version/consent locks and admin safeguards.
3. Replace active frontend database/RPC operations with authorized backend APIs. Cover dashboard, resume creation/editing, recording, profiles, manual admin operations, tiers, HR/networking, analytics, chat and wallets.
4. Preserve existing Node APIs for chat and Career Identity; adapt their dependencies rather than adding parallel handlers without need.
5. Review recording credit integrity: current code has trigger plus browser deduction, unguarded concurrent checks and one-way CRM/profile synchronization. Establish one atomic deduction per successful recording and explicit manual-credit behavior. Do not silently repair historical balances.
6. Realtime subscription code exists but no publication tables were returned in the inspected project. Implement account refresh/polling only where supported behavior requires it.
7. Keep storage calls behind their existing boundary for now. Do not remove the last required Supabase storage dependency before the storage phase.

**Gate:** Supported application workflows use custom auth/PostgreSQL successfully in dev; blocked PayPal and existing storage behavior remain preserved.

## Phase 4: Test first, then decide function conversion

Use an expected-behavior checklist, browser network requests, database assertions and logs. Do not rely on visible errors alone: analytics, credit changes, emails and synchronization can fail silently.

| Workflow | Expected behavior to verify |
|---|---|
| Manual admin onboarding | Payment confirmation remains manual; correct account created and explicit credits assigned once |
| Login and roles | Existing primary-email users work; disabled users denied; admins limited to authorized operations |
| Resume/recording | Correct owner, valid upload references, one credit deduction, retries/concurrency handled |
| Career Identity | Draft/public access, submit/publish/versioning, appearance and consent remain correct |
| Chat | Existing answer/usage behavior and public recruiter access preserved without exposing private content |
| Analytics | Page/session/video/download interactions are persisted and scoped to the correct resume |
| Wallet/public sharing | Existing links and authorized assets work while storage remains unchanged |

Classify functions using actual evidence:

- Session tracking has a reachable Edge caller and may require a Node replacement.
- Current chat and Career Identity callers already use Node endpoints.
- Signup email is conditional on blocked checkout.
- AdminSync has function calls but was not mounted in the inspected App routes.
- Two cron definitions exist; successful invocation, target project and need must be verified.
- No current frontend Edge calls were found for PayPal/admin/bulk/click functions; external/manual callers may still exist.

For each confirmed dependency, implement one necessary Node replacement, preserve its behavior/contracts, test it, then switch the caller. Do not delete or activate unconfirmed functions. If scheduled CRM integration is required, preserve manual approval/credit policy and add a shared database lock/checkpoints/retries before replacing schedules.

**Gate:** All supported workflows pass, including silent effects. Keep a concise list of confirmed dependencies, changes, tests and unresolved external inputs.

## Phase 5: Storage — deferred until application validation

No S3 implementation now. Later agree bucket/key mapping, upload/download authorization, stable public/private asset delivery and legacy URL/path/JSON transformation. Team copies/verifies file bytes; developer supplies adapter and repeat-safe mapping tools. Test actual dev S3, PDFs, video seeking, wallet images, CORS and expired signatures. Never persist expiring signed URLs or assume DB updates redirect already-shared Supabase links.

## Final handoff and AWS verification

Remove remaining local Supabase dependencies only after the last active consumer is replaced. Document any approved external CRM exception. Team applies tested changes/mapping to actual current production data, handles file transfer, coordinates writers/schedulers and performs RDS restore/deployment.

Before production sign-off, rehearse a clean restore and test actual RDS/S3 staging: PostgreSQL versions/extensions/permissions/TLS/pooling, no hidden Supabase auth/storage dependency, cookie/CORS/proxy configuration, ownership, credits, file references and supported browser flows. Record pending checks as pending; passing mocks/local tests does not establish AWS readiness. Define rollback handling for writes after cutover. No guarantee of zero future issues is implied.

## Current implementation checkpoint

Auth implementation is in progress. New files are auth-specific schema, PostgreSQL repository/connection, password/session/reset service, cookie/CSRF router and tests. Frontend login and storage have not been switched. The user has applied the dev schema and primary-account mapping; their saved mapping has been verified read-only. The final handoff Markdown will be created after completion and verification, as requested.

The actual Add User flow has now been located in `src/features/resume-dashboard/components/ResumeManagementConsole.tsx:647`, reached through the admin dashboards. It creates an Auth account, calls the existing Node proxy for a name only, inserts the local CRM user with **4 initial credits**, inserts dashboard stats and calls the existing Node credentials-email endpoint. The separate credit editor updates CRM/profile balances. Preserve this explicit admin action and four-credit initialization; do not confuse it with automatic paid-source synchronization. Existing-account password must not be overwritten. Auth import itself creates no profiles/credits.

Foundation verification uses embedded PostgreSQL (PGlite) and real SQL transactions plus localhost HTTP tests. This is stronger than mock-only tests but does not replace testing the configured development PostgreSQL role or AWS RDS. Remaining work includes mapping/import/FK tools, API/runtime integration, actual admin onboarding, frontend/data conversion, mail delivery and final integration checks. Direct development DATABASE_URL configuration is an external input; never paste credentials into chat.

### Latest verified checkpoint

- Backend test suite: 48/48 pass, including 19 embedded-PostgreSQL auth tests and four localhost cookie/CSRF tests. Backend typecheck/build and frontend production build pass; existing frontend dependency/eval/bundle warnings remain.
- Schema adds the six auth entities above plus auth_rate_limits for shared per-IP/per-account throttling. New passwords use Node crypto scrypt; imported bcrypt is verified and safely upgraded where compatible.
- Review fixed concurrent first bcrypt-login upgrade rejection with a failing-then-passing PostgreSQL regression. Tested reset restrictions/replay, transaction rollback, long UTF-8 bcrypt compatibility, expiry caps and revoked Supabase Data API grants.
- Actual admin onboarding found: explicit Add User creates CRM with four credits and calls Node name/email endpoints; separate manual credit edit sets balances. Do not replace it with automated CRM sync or a guessed invitation flow.
- Custom-auth login/session/logout routes are now mounted in the backend. Existing protected middleware recognizes custom cookies first and requires CSRF for cookie-authenticated writes; legacy requests without those cookies remain supported during migration. Frontend login remains unchanged. User-executed dev schema/mapping is in place; no production schema/import has been applied. Wallet edit preserved; branch development-main; no commit/push/deployment.
- DATABASE_URL is configured locally. The user authorized encrypted dev certificate bypass; explicit DATABASE_SSL_MODE=require was configured locally, while production requires verify-full. Read-only mapping verification and an always-rolled-back temporary-account auth smoke test have passed. Mapping/import/FK migration, runtime integration, real mail delivery, frontend/data conversion and final handoff remain incomplete.

### AWS TLS reminder — required before deployment

The user authorized temporarily bypassing certificate verification for development connection checks while retaining TLS encryption. This does not authorize a production bypass. Before AWS staging/production: obtain the correct AWS RDS CA bundle, configure the PostgreSQL client to trust it, enable rejectUnauthorized=true and hostname verification, and rerun connectivity/application checks with the actual RDS endpoint. Verify that no temporary development bypass reaches production configuration. Include this requirement in the final handoff Markdown.

### Development database inspection — 2026-12-04

Read-only connection succeeded using the explicitly authorized dev certificate-verification bypass. Actual dev snapshot: 1,816 auth users, all with password hashes; 1,815 verified; no currently banned or deleted accounts. Only two identity rows were returned (email provider), so identities are not a complete user inventory in this dev snapshot. Ten public FKs reference auth.users, differing from the earlier supplied thirteen-FK snapshot; career_identity_clarity_metrics is present. No public.auth_* table-name conflicts were found. Use live dev catalog evidence when implementing dev mapping/FK changes rather than assuming the earlier snapshot matches it.

The schema execution approval was declined, so the additive migration was NOT run. No users imported, no foreign keys repointed, no business data/credits changed. Applying the schema requires a renewed explicit authorization. Read-only inspection may continue within existing authorization; do not repeat a declined write request automatically.

### Schema verified after user execution — 2026-12-04

User ran 001_auth.sql in dev. Read-only verification confirms all seven auth tables exist, are empty and have RLS enabled; anon/authenticated/service_role cannot SELECT them. This supersedes the earlier pending-schema status. Initial mapping checks found no missing emails/passwords, duplicate normalized-email groups, unsupported bcrypt formats or unmatched admin memberships; no verified MFA factors. No user data has been copied and existing FKs/login/credits remain unchanged. Next: validate aliases and remaining account capabilities, implement/test a repeat-safe mapping/import dry run, then provide reviewed import SQL/tooling before inserting users.

### Backend integration checkpoint

Mounted /api/v1/auth/login, /session, /logout, /forgot-password and /reset-password through the lazy PostgreSQL auth runtime. Recovery email delivery is not wired yet: the request endpoint reports not configured rather than pretending to send mail. Frontend login, account onboarding, credits, storage and foreign keys remain unchanged.

Read-only mapping comparison found zero mismatches for IDs, account fields, password hashes, primary email relationships and admin roles. A synthetic dev auth account was tested for login/reset/session revocation/logout inside a transaction that was deliberately rolled back; zero test account rows persisted and no email/customer changes occurred.

Credentialed CORS now requires exact configured origins (no wildcard reflection). CORS_ORIGIN must contain the actual frontend origin. TRUSTED_PROXY_CIDRS optionally accepts explicit IPs/restricted CIDRs for deployment proxies; default trusts none, and actual proxy ranges must be supplied before deployment so IP limits do not group all users behind a proxy. Production forces Secure host-only cookies and verified TLS.

Verification: 58 backend tests passed, including actual authenticate/authenticateOptional cookie-priority tests preventing invalid/duplicate/expired cookies from falling back to legacy credentials. Backend typecheck/build and whitespace checks passed. Existing wallet edit preserved on development-main. Remaining auth work: reviewed company aliases, real email delivery, frontend integration and manual Add User integration. Full removal of legacy Supabase auth/header fallback is a later coordinated cutover, not claimed complete now.

### Company-email alias inspection — read-only

The previously declined inspection was rerun after explicit user approval. Found 431 candidate rows across public.users.company_email and digital_resume_by_crm.company_application_email: 355 already primary, 36 distinct unambiguous non-primary candidate emails, 38 rows collide with another mapped account's primary email, and two rows have no mapped user link. No multiple-known-owner alias groups or malformed email values were returned by the initial query. These are preliminary ownership checks, not independent mailbox verification; validate source primary-email consistency and unknown-owner overlap before any activation. No aliases were inserted or enabled. Current login email table still contains only 1,816 primary rows (1,815 enabled, one disabled). Quarantine conflicts/orphans; never reassign identities to make aliases fit. Recovery mail settings are not configured locally; no emails have been sent.

### Guarded alias staging prepared

Added backend/migrations/auth/002_stage_company_aliases.sql for the user to run manually. Defaults to ROLLBACK, locks a stable source/target snapshot briefly, excludes ambiguous/unlinked/malformed/colliding ownership, preserves primary rows and existing aliases, and stages only new safe aliases disabled with verified_at=NULL. It does not infer mailbox verification or enable alias login. The stricter dev read-only ownership check still returned 36 safe distinct non-primary aliases; 237 alias groups had some uncertain source ownership (including existing-primary cases), so counts are not additive with the initial categories.

Three embedded PostgreSQL tests cover duplicate sources, collisions/unlinked overlap, contradictory primary links, multiple owners, default rollback, committed reruns, disabled login behavior and unchanged business credits. No migration was run against dev by the assistant. First user run must keep final ROLLBACK; COMMIT only stages disabled entries and does not activate them. Email settings remain an external dependency.

PDF follow-up final verification: 228 tests in 47 files passed; both production builds and whitespace checks passed. No live CRM URL/browser retry was performed; source permission and external integration acceptance remain pending.

Final actual Sidebar browser check passed: logout returned success, revoked session/workspace requests were denied, and temporary account/draft cleanup succeeded.
