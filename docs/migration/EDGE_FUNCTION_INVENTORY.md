# CRM worker checkpoint — 17 December 2026

A one-shot, Supabase-SDK-free PostgreSQL CRM reconciliation worker now exists. It preserves manual onboarding/credits and reports differences without account/password/credit writes. See [CRM_WORKER.md](CRM_WORKER.md). Fixture/local dev verification is available; real CRM source transport/credentials and actual scheduling remain unconfigured. It does not port legacy automatic account creation/password resetting and is not a write-enabled drop-in replacement. Earlier "worker not implemented" statements below are historical; external/deployed-source and scheduler acceptance gates still apply.

# Edge and scheduler conversion inventory — 17 December 2026

## Source correction

The earlier review searched supabase-functions and the unavailable Downloads attachment. The current repository also contains tracked sources in supabase/functions, including track-resume-session, track-resume-click, resume-chat and career-identity-profile. Tracking source is now found; prior missing-source statements are superseded. Whether these sources exactly match deployed revisions still requires deployed configuration/log verification.

## Caller and conversion matrix

| Function | Repository caller/evidence | Target status |
| --- | --- | --- |
| track-resume-session | src/utils/tracking.ts used by public resume, chat and CI pages | Converted in custom mode to POST /api/v1/public/tracking, direct PostgreSQL |
| track-resume-click | Source present; no current executable frontend caller found | Preserve source; do not enable an extra writer. Its legacy table has a DB trigger updating sessions |
| career-identity-profile | Source present; custom frontend CI service uses SQL Node APIs | Custom replacement already implemented; deployed outside callers still need inventory |
| resume-chat | Both source folders contain legacy versions; custom chat panel calls public Node chat API | Existing custom Node conversion retained |
| create-order / capture-order | Legacy billing/signup/PayPal paths | Dormant preserved; custom paid signup is blocked as requested |
| send-credentials-email | Legacy signup invokes it only in default-provider paid signup; source not identified in the inspected function folders | Custom manual onboarding uses server Graph mail; verify deployed outside callers before retirement |
| sync-crm-users | Unrouted AdminSync page, GitHub workflow, user-reported pg_cron jobs | Node worker conversion pending; do not transplant password-reset behavior |
| fresh-crm-sync | Source present; no routed frontend caller found | Preserve until external/manual usage confirmed; not a candidate to run automatically without a contract |

## Schedulers requiring coordination

- .github/workflows/sync-crm-users.yml schedules every five minutes and has workflow_dispatch. Actual GitHub workflow enablement/execution has not been queried. It targets a different project URL than the previously supplied database job definitions.
- Previously supplied active pg_cron jobs ran every one and two minutes. Do not assume a repo YAML edit disables either database job.
- Historical schedule_crm_sync.sql additionally describes a ten-minute schedule. Source SQL does not prove this job exists now.
- Last committed dev cutover found no matching active dev cron jobs to pause. This says nothing about current production/GitHub schedules.

Existing workflow/function sources include hardcoded credentials, including a service-role token and mail secret. Do not reproduce them in the new worker or migration reports. Rotate exposed credentials with their owning services and use server-side secret configuration before deployment. No credentials were changed/revoked and no live scheduler was modified in this tracking phase.

## Tracking implementation

Files: backend/src/services/analytics/publicTracking.service.ts, trackingCountry.ts, publicTrackingRuntime.ts; routes/v1/publicTracking.routes.ts; src/utils/tracking.ts; associated PostgreSQL/HTTP/client/country tests.

The six original events map to existing resume_sessions columns: page_load creates a view, play_intro/video_clicked, lets_talk/chat_opened, portfolio_click/portfolio_clicked, pdf_download/pdf_downloaded, session_end/duration_seconds + ended_at. Non-UUID synthetic resume names remain skipped. Country/device support retained; trusted server req.ip replaces arbitrary forwarded headers. Geo providers fail gracefully, private/local IPs are not sent externally, and a bounded process-local cache limits repeated lookups. No remote country-provider request was made by the localhost smoke.

Intentional retry/correctness fixes: one atomic UPSERT against the existing UNIQUE(session_id); engagement is retained if it arrives before page_load; flags are monotonic; shorter end retries do not decrease duration; a session cannot mutate a different resume. Frontend custom mode now keeps a separate session/start time per resume within a tab. No auth cookie, bearer credential or Supabase apikey is sent by the public custom tracking request. Default provider retains the old edge endpoint.

Dev catalog audit confirmed the required existing columns and unique session_id index. resume_click_tracking has an AFTER INSERT sync_tracking_to_sessions trigger, while resume_sessions has no application trigger. The new endpoint writes directly to resume_sessions only, matching the active source's aggregate behavior; it does not manufacture per-click events or double-write through that trigger. No tracking DDL or new tables were applied.

Public endpoint inherits global API rate limiting and checks configured browser origins when supplied. Process-local throttling/cache are not shared across replicas; deployment protection remains an operational gate. Runtime PostgreSQL role must have the required session-aggregate permissions; dev owner access does not establish RDS runtime grants.

Verification: 210 tests across 41 files passed; both builds and whitespace check passed. A real anonymous request sequence through the running Node endpoint against dev PostgreSQL passed all six events, repeat/duration/IP/identity checks; synthetic row deleted. Client transport tests failed on the original edge path and shared-session behavior, then passed after conversion. Embedded PostgreSQL tests cover aggregate semantics, conflicting resume bindings, malformed input, out-of-order events and failed writes; HTTP test covers anonymous access/origin and forged IP/identity handling. This does not claim a live deployed edge replacement or full private-asset/browser/provider acceptance.

## Next worker work

Preserve the user's manual onboarding/credit approval workflow and existing account passwords. The old sync source automatically provisions paid-view users and resets existing passwords to a shared default; porting it verbatim would contradict that requirement. Determine the intended ongoing synchronization fields and authoritative CRM transport independently of manual provisioning. Do not silently add automatic credits, overwrite account hashes or merge identities.

The source currently reads an external Supabase CRM view; a completely Supabase-free worker needs an approved equivalent CRM API or direct source connection (or an explicitly accepted external CRM exception). This is distinct from the application's migrated RDS connection. Implement fixture-based dry-run reconciliation before source-connected writes; then add distributed locking, retry/checkpoint semantics and one approved scheduler. Preserve raw edge sources as reference; no worker or scheduler activation is claimed here.
