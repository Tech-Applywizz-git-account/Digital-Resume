# Production Stage 1 — additive auth tables

Run only docs/migration/sql/production_stage1_create_auth_tables.sql in the production Supabase SQL editor, after checking the project is qzzbvgdcnkmjargleluy and retaining the verified backup. Select/run the complete file so BEGIN/COMMIT and guards execute together. Do not run unrelated historical/dev SQL. The SQL has a30-second statement timeout and5-second lock timeout; a timeout/failure must be investigated, not bypassed.

Expected outcome: custom_users=0 and custom_sessions=0. Only public.auth_users/auth_sessions and their indexes/constraints/private-table access rules are added. Existing Supabase auth continues serving the old application. Source business tables, passwords, profiles, credits, old policies/functions/triggers/FKs and schedulers are not changed. Application env/code is not switched by this stage. New table RLS is enabled and grants to PUBLIC/anon/authenticated/service_role are revoked as applicable; final backend runtime-role grants need separate review.

If custom tables already exist, the script aborts rather than overwriting or assuming migration state. On any SQL editor failure, run ROLLBACK if the session remains in a failed transaction, preserve the error and inspect before retrying. Do not drop an existing table to bypass the guard.

After success verify:

```sql
SELECT
 (SELECT count(*) FROM public.auth_users) AS custom_users,
 (SELECT count(*) FROM public.auth_sessions) AS custom_sessions;
```

This is NOT account mapping or auth cutover. It is normal for both counts to be zero. Continue using original Supabase auth. Latest production account mapping and references/triggers/policies conversion happen during the coordinated write/job freeze, followed by dump/RDS restore/application switch. Do not apply mapping ahead of source credential changes or run the local rehearsal harness on a production host.
