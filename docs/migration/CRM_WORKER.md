# CRM reconciliation worker

## Purpose and current boundary

This worker preserves the user's confirmed manual account/credit approval flow. It is **reconciliation only**: reports differences between paid CRM records and the local PostgreSQL account links. It does not automatically create users, reset passwords, reactivate accounts, grant credits, update metadata or send mail. This deliberately does not port the old edge function's automatic account/password mutation behavior. It is not a drop-in write-enabled replacement for that function.

New paid candidates appear as needs_admin_add; an administrator uses the existing converted Add User/manual credit workflow. Stale/missing/contradictory links, company-email ownership and duplicate source email groups go to review. Restrictions remain intact. No account merges occur.

## Code and executable

- src/services/crm/crmReconciliation.service.ts: bounded snapshot comparison in a repeatable-read, READ ONLY transaction with transaction-scoped PostgreSQL advisory lock.
- src/workers/crmReconcile.ts: one-shot CLI, source/config selection, safe summary/private report output and failure exit status.
- src/workers/crmReconciliationSupport.ts: complete JSON fixture and fixed-view direct PostgreSQL source adapters; bounded transient retries.
- tests/crmReconciliation.test.ts, tests/crmWorker.test.ts: real embedded DB comparisons, credential/credit invariants, duplicate/alias/restriction classifications, bounds, lock and retry behavior.
- scripts/verify-dev-crm-reconciliation.mts: two independent real dev PostgreSQL connections, overlapping-worker exclusion and post-failure lock release; no writes.

No Supabase SDK, API endpoint, key or auth session is required by this worker. It uses a PostgreSQL connection to the target and optionally a separate direct PostgreSQL connection to the CRM source. This does not make the rest of the application Supabase-free yet.

## Local fixture execution

From backend, with the existing local DATABASE_URL configured:

```sh
npm run crm:reconcile -- --fixture ../.migration-local/crm-reconciliation-fixture.json
```

The local verification fixture contains only synthetic emails and paid/unpaid values. For a new fixture, use a complete JSON array:

```json
[
  {"email":"customer@example.invalid","digital_resume_sale_value":100},
  {"email":"not-paid@example.invalid","digital_resume_sale_value":0}
]
```

## Direct CRM PostgreSQL execution (not configured/tested against the actual CRM yet)

Configure server-only values locally or in the scheduler's secret store:

- DATABASE_URL, DATABASE_SSL_MODE, DATABASE_CA_CERT: application target.
- CRM_DATABASE_URL, CRM_DATABASE_SSL_MODE, CRM_DATABASE_CA_CERT: distinct authoritative CRM source.
- NODE_ENV=production enforces verified TLS for both connections. Source SSL defaults to verify-full even in dev; never copy the temporary target-dev bypass to production.

```sh
npm run crm:reconcile -- --source-postgres
```

The fixed read-only source query reads only email and digital_resume_sale_value from public.client_digital_resume_view where sale value is positive. This follows the view and paid filter in the existing edge source. The actual source view/permissions/version must be confirmed; these credentials are not assumed to equal the target DATABASE_URL. If the CRM team supplies an HTTP API instead, add and contract-test an adapter; do not guess a paid-customer API or silently fall back to Supabase REST.

A production build includes the same worker:

```sh
npm run build
npm run crm:reconcile:prod -- --source-postgres
```

Do not run build on every scheduled tick; deploy the tested compiled artifact.

## Bounds, reports and behavior

- Default maximum: 5,000 source rows; --max-records supports 1–10,000. The source query requests one extra row, then fails the whole run if the bound is exceeded. A fixture file must be a regular JSON file at most 10 MiB. Never silently truncate; add a tested complete pagination strategy before using larger snapshots.
- Invalid email or malformed/nonfinite sale value: invalid_record. Zero/negative sale value: not_paid. Only unambiguous paid rows reach account comparison.
- Duplicate normalized source emails: one duplicate_source_email entry per group; never arbitrarily choose a source record. Counts classify groups plus invalid rows and may not sum to received source rows.
- Existing account/CRM link: already_linked. Missing account or CRM provisioning: needs_admin_add. Restrictions: restricted_account. Aliases, stale primary-email links and inconsistent UUID ownership: needs_review.
- stdout contains aggregate counts/status only. --report /path/to/new-file.json writes detailed email-containing results with mode 0600 and exclusive creation; it never overwrites an existing report. Protect that path/parent and retention appropriately; reports/dumps do not belong in Git.
- Another worker holding the same target lock: already_running; source is not fetched. Transient transaction/connection failures retry at most three times with backoff; invalid snapshots/policy errors fail without retries. No partial report is returned on failure.
- No persisted checkpoint is needed for this read-only full-snapshot mode; repeated runs do not mutate business state. A future approved write sync would require its own atomic checkpoints/idempotency/outbox design and tests.
- This is a one-shot process with no public unauthenticated trigger route and no timer inside the API. A future scheduler invokes the CLI using a dedicated DB/secret identity; exit 1 indicates failure.

## Scheduling and outstanding gates

No scheduler was activated, changed or disabled by this worker implementation. The old GitHub five-minute job and user-reported database cron definitions still need live inventory and coordinated retirement. The lock only coordinates the new worker; old edge code does not honor it. Do not assume it prevents old/new overlap.

Before scheduling: configure and verify the real CRM source, inspect real read-only reports, confirm expected classifications with the admin workflow, test the intended least-privilege runtime role and confirm source snapshot size. RDS/source grants must permit the selected columns under the actual RLS rules; owner-role dev tests do not prove those permissions. Wire failure monitoring and private report retention. Automatic provisioning/password/credit writes remain disabled; if the team requires them, approve their exact business rules first.

## Verified checkpoint — 17 December 2026

219 tests in 43 files passed, including six embedded-PostgreSQL reconciliation tests and three worker/source/retry tests. Frontend and backend builds and whitespace checks passed. A stale-primary-email classification regression failed first, then passed after correction. Real dev verification used two PostgreSQL connections: an overlapping worker skipped, source failure released the lock, and auth credential digests/credit totals remained unchanged. The compiled worker ran using the synthetic fixture with every Supabase setting removed from its child environment and dotenv reload disabled; it completed with writes=0. The actual external CRM connection/view and production runtime role remain untested. No account or job/scheduler changes, production writes, git commit/push or deployment occurred in this phase.
