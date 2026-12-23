# Final auth bundle — ready for coordinated review, default rollback

File: sql/production_final_auth_bundle.sql. Requires completed additive Stage1 and empty public.auth_users/auth_sessions. Reviewed component hashes are in the .sources.json file. This is the exact combined mapping/reference/function/policy/trigger conversion rehearsed locally; it is not a deployment or scheduler tool.

## Rehearsal evidence

Fresh clone of original production backup, with Stage1 applied locally. Entire default-ROLLBACK bundle executed with ON_ERROR_STOP and exit0. In-transaction assertions checked source/mapped UUID, email, password and restriction fields, original business row counts and credit totals, no copied custom sessions, no old public auth FK/function/policy references, atomic recording marker, account provisioning trigger and CRM cascades.

After rollback:2163 source users,0custom users,0custom sessions,13original auth FKs. Local baseline/production/dev unchanged. Original backup unchanged. This rehearsal complements the prior local committed conversion/public-only restore/service checks; it does not supersede actual RDS/IAM/provider acceptance.

## Production execution boundary

Do not run the whole DDL bundle during ordinary live traffic just because its final statement is ROLLBACK. It takes locks and temporarily changes transaction-local schema/data. The lightweight mapping-only dry run already passed in production. The final bundle should be used in the agreed maintenance/rehearsal window with application/auth/admin writers and relevant jobs paused, current backup verified, fresh source schema checked and target/recovery ready.

Keep final ROLLBACK for any dry run. On error the transaction must roll back; do not bypass assertions or execute fragments. For the actual approved cutover, deliberately replace only the terminal ROLLBACK with COMMIT in the reviewed execution copy, under the cutover runbook. No live COMMIT is authorized by this document. Old Supabase-dependent application remains paused after reference conversion until the selected restored/new backend is accepted. Do not remap over custom credentials if tables are no longer empty.

This bundle does not stop Supabase Auth writes, pause Edge/GitHub/cron calls, create runtime IAM/database grants, configure S3, rewrite URLs, restore RDS, deploy code or reconcile writes that occur after the source snapshot. Those remain explicit steps in PRODUCTION_MIGRATION_RUNBOOK.md.

## Next decision

Confirm cutover/rehearsal target readiness and maintenance window. If AWS is not ready, continue infrastructure and storage preparation without committing live reference changes. Stage1 can remain safely additive while the old application runs. Counts such as2163 are snapshot evidence, not a permanent production invariant; latest preflight must account for new users/password changes before final mapping.
