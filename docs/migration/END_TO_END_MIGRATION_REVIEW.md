# End-to-end migration review — 15 December 2026

## Scope and evidence

The user now owns the complete migration, including data and buckets, not only application conversion. This supersedes earlier statements that another person owns data transfer and that storage/edge work are outside the final objective. Those deferred components are now required before final completion. Preserve the existing custom-auth design, public tables, separate user UUIDs, manual administrator provisioning/credits and dormant PayPal implementation.

Review performed on development-main. No commit, push, live database inspection/write, resource creation, bulk transfer or deployment was performed during this review. Earlier user-reported results establish that 1,816 mapped dev identities/passwords matched the source and that the coordinated SQL dry run completed with rollback; they do not establish today's DB state or a committed cutover. Current provider values were not inspected. Earlier status says custom mode was not enabled; verify before resuming.

Fresh verification: 200 backend tests in 38 files passed; frontend and backend production builds passed. Existing frontend dependency-age, eval and bundle-size warnings remain. These are local/embedded/mocked-provider checks, not a rehearsal on RDS/S3. Earlier development schema lacked azure_token_usage; current production schema remains to be inventoried.

## Concrete findings

| Area | Current evidence | Required before completion |
| --- | --- | --- |
| Authentication/application SQL | Two-table custom auth and SQL services exist; exclusive custom mode guards old authority; 200 tests pass | Real custom-mode acceptance, credential drift reconciliation, final mapping from production, deployed DB role/grants/RLS and session/cookie validation |
| Storage | storage.service.ts still calls Supabase upload/remove/public URL helpers; custom CI runtime imports Supabase asset signing from submissions.service.ts | S3 adapter for every upload/read/delete/signing path, bucket mapping, object transfer and URL/reference conversion |
| SDK removal/startup | environment.ts still requires all three Supabase server values; frontend client requires Supabase values even in custom mode; legacy modules remain imported | Remove/lazily isolate legacy startup dependencies after migration; final build/boot/runtime tests without Supabase configuration |
| Edge tracking | src/utils/tracking.ts actively POSTs to track-resume-session | Obtain deployed source/schema contract, implement Node endpoint, preserve event/aggregation behavior and switch caller |
| Other edge functions | Repository has five index.ts sources: sync-crm-users, fresh-crm-sync, create-order, capture-order, resume-chat | Compare deployed inventory/logs/callers to repository; archive inactive behavior without activating checkout; port active dependencies only |
| Missing attachment | Earlier Downloads/careercast edge functions folder is not available at the supplied path | Recover deployed tracking/email/other required function sources; repository alone is not a complete deployed inventory |
| Scheduled CRM sync | Two active schedules were previously supplied; repository sync functions still use Supabase auth/CRUD and may update passwords/profiles/credits | Determine authoritative CRM/project and exact approved behavior; one authenticated scheduled worker with lock/idempotency/checkpoints/retries and monitoring; preserve manual payment approval |
| DB export/restore | Auth scripts and tests exist; no complete RDS export/restore/reconciliation toolchain found | Source catalog/extension/role/view/trigger/sequence inventory, consistent export, restore role mapping and data integrity reports |
| RDS compatibility | 005/012 require source auth.users; 006 preserves existing policy TO roles; SECURITY DEFINER ownership matters | Prepare compatible schema on isolated source clone, deliberately restore selected app schemas, provision real roles/policies, validate every function dependency on actual RDS |
| Infrastructure | render.yaml configures Render; vercel.json configures Vercel handlers/proxies; no AWS IaC/container deployment definition found | Confirm AWS target, region/network/domain; implement approved frontend/API/worker deployment, secrets, TLS, logging and backup/restore |
| Operational protection | Auth/correction throttling uses process-local state; production PostgreSQL TLS verification is enforced by config | Shared rate protection for replicas, explicit proxy trust, database certificates, worker auth and least privilege |
| Documentation packaging | .gitignore broadly ignores Markdown and SQL; prior docs/migration files were ignored | Added narrow exceptions for migration docs and SQL. Include the runbooks in the final reviewed change; do not track credential files or dumps |

The tracking utility comments mention two edge functions, but its executable fetch currently calls only track-resume-session (plus optional Google Analytics). Migrate executable behavior, not comments. Realtime subscriptions remain in legacy UI branches; custom workspace/billing uses polling/focus refresh. Verify no active custom runtime subscriptions before retiring Realtime.

## Proposed approach and open infrastructure decision

Recommended: rehearse an isolated snapshot on AWS staging, finish provider replacements, then perform a controlled production write-freeze/final copy/cutover. This preserves a working source while the complete target is tested. A direct production conversion would make currently unverified schema, file and worker behavior part of the live outage. Existing RDS/S3 resources can be reused if their configuration/access is suitable; do not create replacements without establishing what already exists.

RDS PostgreSQL and S3 are established requirements. Frontend/API/worker hosting is still a decision: reuse approved hosting temporarily versus moving hosting to AWS as well. If fully AWS-hosted is required and the team has no standard, evaluate S3/CloudFront for static frontend and a containerized Node API/worker; ECS/Fargate plus EventBridge scheduling is one candidate, not an approved resource request. Preserve Microsoft Graph/Azure/CRM/PayPal external contracts unless explicitly changed. Full application AWS hosting does not itself mean moving those external services.

Do not select instance sizes, public access, region, cost or production downtime without the actual workload and team requirements. No resource provisioning is authorized merely by this document.

## Execution sequence and completion gates

### 1. Establish the real source and AWS target

- Confirm development versus production Supabase project/database and external CRM project, current custom-mode status, source read/export rights and the target AWS account/region/access method. Keep credentials out of chat/source.
- Inventory database schemas/tables/rows/constraints/views/sequences/functions/triggers/extensions/owners/grants/RLS/publications and all external workers/webhooks/schedules. Include source Postgres version and data size.
- Export deployed functions/config and record actual callers. Locate track-resume-session source, triggers and event table columns; the old attachment is missing.
- Inventory each bucket's object count/bytes/keys/MIME/cache settings and public/private status. Prior bucket list is six logical buckets: resumes, recordings, CRM_users_resumes, CRM_users_recordings, wallet-cards, private career-identity-submissions. Verify live list; do not rely on old counts.
- Produce a manifest of services, resource ownership, dependencies, missing access and target decisions. Gate: source/target identity is unambiguous; enough access exists for a rehearsal.

### 2. Prepare repeatable database and auth migration on an isolated clone

- Back up source and actually restore the backup into an isolated workspace. Preserve the production source; current dev clone may be incomplete.
- Derive the application schema from the real catalog, not historical migration files alone. Include CI SQL functions, usage aggregates, payment/profile/credit triggers, views, sequences, indexes and security behavior.
- Reconcile mapped identity email/hash/status drift. Existing dev must not be remapped; fresh snapshot mapping uses source auth.users with the reviewed fresh-target script before provisioning triggers. Preserve UUIDs and compatible hashes/restrictions, not Supabase sessions/reset tokens. Tell testers/users they must sign in again.
- Apply reviewed conversion scripts in the clone; export the transformed application schema/data with deliberate owner/ACL/extension handling. Do not copy Supabase service schemas wholesale to RDS or assume 005/012 can run after auth.users has been omitted.
- Restore schema/data/post-data in an order that does not fire provisioning/credit triggers during historical row import. Validate trigger definitions after restore. Never replay historical payment inserts through active credit-grant logic.
- Restore into real RDS staging; configure least-privilege runtime/migration/worker roles and function owners. Preserve/rewrite policy role membership intentionally. Do not use the master role as proof the runtime role works.
- Gate: per-table counts plus keyed content reconciliation, zero FK orphans, duplicate/alias reports, exact auth UUID/hash/status mapping, unchanged credit balances/payment totals and working views/sequences/functions under the intended role. Data totals alone are insufficient.

### 3. Complete Node edge-function and scheduled-work conversion

- Implement visitor tracking from recovered deployed contract, with event validation, trusted proxy/IP handling, abuse protection and correct session/engagement aggregation. Account for existing database tracking triggers so events are not written twice.
- Compare existing Node chat/introduction/email/admin implementations to deployed edge use and migrate only active remaining paths. Keep source archives and a caller-to-replacement matrix. Do not remove or activate dormant PayPal code.
- Reconcile sync-crm-users and fresh-crm-sync behavior with manual Add User/credit approval; legacy code resets some passwords, which must not be silently inherited into a scheduled custom worker.
- Implement scheduling outside an API replica timer: dedicated worker execution, explicit scheduler identity, distributed lock, idempotency, checkpoint/retry handling and observable failures. Confirm CRM is allowed to remain an external Supabase dependency or migrate that integration separately.
- Gate: replayed tracking and sync fixtures, retries/overlaps/partial failures produce no duplicated users/credits/notifications. No old and new scheduler run concurrently against different auth authorities.

### 4. Implement S3 delivery and perform object/reference migration

- Keep buckets private at origin where feasible. Define which assets are intentionally public through the application/CDN, and preserve authenticated/private unpublished CI access. Use IAM runtime roles; no AWS secrets in frontend.
- Choose explicit source logical bucket -> destination bucket/prefix mapping. S3 bucket naming differs from the mixed-case Supabase names; preserve source keys including nested email/UUID paths and safely encode URL segments.
- Extend the storage abstraction for S3 upload/read/delete, private signing and public delivery; route all custom callers, CI signing and wallet assets through it. Verify upload limits, Content-Type, cache headers, CORS, PDF delivery, video byte ranges/seeking, image rendering and cleanup semantics.
- Export actual object bytes separately from DB metadata, paginate and record per-object checksums/size plus errors. Make transfers resumable and rerunnable; do not assume multipart ETags equal MD5 checksums. Reconcile missing/unreferenced objects and transformed keys rather than silently dropping them.
- Scan all text/JSON asset references, CI immutable snapshots and generated PDF/QR/shared links. Produce a dry-run transformation manifest with table/PK/field/old/new values; rewrite only verified known source origins and existing mapped objects. Preserve external CRM/Vercel URLs unless separately migrated.
- Store stable references/app/CDN URLs, never expiring S3 signed URLs. Old PDFs/emails/bookmarks containing literal Supabase URLs do not change when DB rows change: define a coexistence/link regeneration policy before source shutdown. Cannot redirect a Supabase-owned hostname using our DNS.
- Gate: all expected objects match manifest, failed copies resolved, all rewritten references resolve, no unauthorized private access, old/new links have an explicit tested policy.

### 5. Deploy and validate the full AWS staging application

- Implement approved infrastructure/deployment (or adapt existing approved resources), network/security groups, certificates/DNS, secrets, runtime IAM, database TLS, logging/alerts and tested backup retention/restore. Document access/cost ownership.
- Match frontend /api routing and cookie domain/same-site requirements. Migrate required Vercel helper routes/proxies as well as Express; static hosting does not execute api/*.js. Validate PDF extraction/browser dependencies, fonts, native sharp and wallet certificates in the deployment artifact.
- Remove required Supabase env/SDK startup paths only after all replacements exist; test production boot without Supabase URL/key. Retained archive code must not create clients at import or provide reachable alternate authority.
- Configure real email and AI providers using server-only settings. Ensure shared request/auth throttling and worker authentication work across multiple replicas.
- Gate: customer/admin/public acceptance on actual RDS/S3/hosting, provider tests with designated data, correct credit contention across independent PG connections, no active calls to Supabase Auth/PostgREST/Storage/Realtime/Functions except any explicitly approved external CRM integration.

### 6. Rehearse and execute production migration

- Measure dump/transfer/restore/validation duration on representative data and agree downtime. Choose a final freeze-based copy or a separately designed CDC/delta strategy based on size; no assumption of zero downtime.
- Take verified backups and preserve rollback artifacts; pre-copy bulk storage, then stop all writers including admins/jobs/webhooks/auth changes. Reconcile final auth/password/data changes, transfer final object delta and perform final database export/restore.
- Repeat all integrity gates under maintenance; deploy exact tested artifacts/config. Switch domain/routing and new worker scheduling only after target readiness. Preserve one write authority; no blind dual writes.
- Test login and critical read/write/file paths immediately, then reopen writes and monitor errors, latency, delivery, credits and jobs. Record actual go-live evidence.
- Define rollback decision time and authority before enabling target writes. After new writes, restoring old DB/DNS alone loses or forks data; reverse reconciliation/export must be planned. Keep source until retention/link policy and monitoring gates pass, then retire old jobs/keys/services deliberately.

## Deliverables still required

1. Verified live source catalog/function/bucket/job inventory and AWS access matrix.
2. Repeatable schema/auth/data export-transform-restore tooling and reconciliation reports.
3. Active edge/worker Node replacements and scheduled execution configuration.
4. S3 storage adapter, object transfer/checksum manifests and repeat-safe reference rewrite tooling.
5. Approved AWS deployment/configuration, secrets/IAM/TLS/backup/monitoring definitions.
6. Actual staging rehearsal report, production runbook, recovery strategy and completed acceptance report.

## Inputs to collect next

- Are RDS, S3 and application hosting already provisioned, or are we responsible for creating them? Which AWS account/region and role/profile grants access?
- Where is the authoritative production source, what export/function/storage access exists, and where can its deployed tracking function be obtained?
- Approximate DB and bucket sizes, required downtime, retention and external shared-link requirements.

Provide resource names and access availability, not credentials. Store access using the team's approved local profile/secret mechanism. These inputs determine provisioning/transfer choices; read-only inventory and code preparation can continue independently.

## References checked

- Supabase database backups exclude object file bytes: https://supabase.com/docs/guides/platform/backups
- RDS PostgreSQL role privileges differ from standalone superuser: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.PostgreSQL.CommonDBATasks.Roles.rds_superuser.html
- RDS PostgreSQL supported extension management: https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.PostgreSQL.CommonDBATasks.Extensions.html
- EventBridge Scheduler can run ECS tasks: https://docs.aws.amazon.com/AmazonECS/latest/developerguide/tasks-scheduled-eventbridge-scheduler.html
