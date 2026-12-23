# Production snapshot dependency review

Reviewed local backup careercast-prod-backup-20261221-121943-UeCd26. Snapshot findings are not a new live production read. No database or application changes were made.

## Missing extension decisions

| Object | Snapshot evidence | Migration disposition |
| --- | --- | --- |
| pg_cron / pg_net | Two active cron.job rows use net HTTP POST to sync-crm-users: job9 every minute and job12 every2minutes. | Do not recreate blindly on RDS. Keep source jobs unchanged until coordinated cutover; confirm business behavior and explicitly replace/retire schedules. The read-only reconciliation worker is not equivalent to automatic provisioning. |
| pg_graphql | No direct public references found in dumped public definitions; active target application uses Express/direct PostgreSQL. | Candidate for exclusion from target, subject to clean target restore and confirmation that no other clients use its API. |
| supabase_vault | No direct public references found; backup contains zero vault.secrets rows; these two cron commands do not reference Vault. | Candidate for exclusion from target. This does not establish recoverability or non-use of secrets outside the snapshot. |

No direct net/cron/vault/graphql/graphql_public/storage/extension-schema qualified references were found in dumped public object blocks. This is static source evidence, not proof of absence of unqualified calls, dynamically constructed SQL, external consumers, extension-owned behavior or deployment settings. Existing pgcrypto/uuid-ossp/pg_stat_statements restoration did not produce the missing-extension errors; review their support and use separately instead of treating all extensions as unnecessary.

## Auth conversion required

The source remains in original Supabase form. Public objects reference auth.users, auth.uid and auth.role. The restored copy still needs the reviewed custom-auth conversion; successful row restoration does not mean that conversion already occurred.

- Public foreign keys pointing to auth.users must be mapped/repointed while retaining UUIDs and deletion semantics.
- Public functions include get_admin_influencer_details, get_admin_overview and get_influencer_stats using auth.uid; set_user_id_from_auth reads auth.users.
- Public policies use auth.uid/auth.role/auth.users. Target authorization must use the actual backend/session strategy and database-role model; do not simply delete RLS policies without reviewing access.
- Source auth.users trigger on_auth_user_created_users_table executes public.handle_new_users_table. Its target equivalent must preserve account creation behavior without creating unwanted profiles/credits.
- Do not carry live Supabase sessions/reset tokens into the custom session design or apply development migrations blindly to live production.

## Current decision

The 13 local restore errors do not require installing the whole Supabase platform on RDS. They are not safe to dismiss as irrelevant either: two errors/groups are tied to actual scheduled work. Final exclusion follows a clean target rehearsal with reviewed job behavior and public auth dependencies converted. No deletion from source Supabase is proposed by this review.

## Next implementation batch

Prepare a production-snapshot preflight and isolated custom-auth mapping/cutover rehearsal. Reuse reviewed migration behavior only after comparing production objects, preserving existing public data/passwords/UUIDs and keeping a separately recoverable baseline. Then create a clean public-only target restore with required extensions and custom auth tables; prove no auth-schema references remain and test application operations. Production changes require a coordinated application/job cutover, not a preliminary live schema edit.
