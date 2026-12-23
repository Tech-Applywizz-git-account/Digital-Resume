# Production snapshot auth conversion and clean public restore

All actions used the isolated local PostgreSQL snapshot; no live production/dev connection. Original archive and restored baseline careercast_backup_verify are unchanged. Created separate careercast_auth_rehearsal clone and careercast_public_target empty target. Server stopped after verification; restricted data/logs retained under ignored .migration-local/restore-test.

## Mapping and conversion

Source preflight: 2163 users, zero missing primary emails, zero duplicate normalized email groups, zero unsupported nonempty password hashes. Used current two-table schema.sql and mapping012, not historical seven-table setup. Default mapping transaction boundaries were replaced only inside the guarded local harness; migration originals retain their boundaries. Harness refuses network hosts, ignores DATABASE_URL and checks exact local database name.

First rehearsal rolled back: production openai_usage_logs policy directly referenced auth.users, which the dev session-conversion script did not cover. Added narrow snapshot-specific production_snapshot_usage_policy.sql between005/006. Preserves SELECT roles and CRM-admin membership predicate, changes identity relation only;006 replaces auth.uid afterward. Regression test verifies roles/predicate and fails on unexpected/reapplied source. Source Supabase policy was not changed.

Retried rollback rehearsal passed and removed all new auth tables/changes. A subsequent commit applied only to local clone. Applied005–011 behavior, including auth references/session helpers, account trigger, profile fields, atomic recording credits, script regeneration and CRM email cascades.

Checks: 2163 mapped users/passwords, exact source UUID/normalized-email/password preservation, zero copied sessions. All29 original public table counts and profile/CRM credit sums unchanged. Public foreign keys/functions/policies referencing Supabase auth all zero. These counts do not prove full row-content equivalence, runtime grants or all account workflows. Source auth schema retained in rehearsal clone for comparison.

## Clean target restore

Dumped only converted public schema/data, with --no-owner --no-privileges. Initial --exit-on-error attempt stopped at redundant CREATE SCHEMA public. Retried with only that TOC entry excluded, retaining PostgreSQL's empty public schema. Clean target restore exit0, with no missing Supabase extension errors.

All31 public table counts match the converted clone:29 original tables plus auth_users/auth_sessions. UUID/password-pair digests match. Target has2163 users, zero sessions and neither auth nor storage schema. No pg_cron/pg_net/pg_graphql/Vault platform setup was needed for this structural restore. Non-login placeholder roles exist at cluster level; this does not establish least-privilege RDS runtime access.

Five targeted mapping/reference/production-policy tests passed. No production mutation, job disable, Git commit/push or deployment.

## Remaining gates

This is a successful local structure/data conversion rehearsal, not an AWS or functional acceptance result. Still required: actual RDS extension/role/grant/TLS setup, application tests against converted data with appropriate test identities, row-level/business invariants beyond counts, provider acceptance, production scheduler replacement/retirement, S3 copy and URL rewrite, fresh-source drift checks, final backup and coordinated writer/application cutover. Production scripts/runbook require explicit target guards and current schema preflight; do not run the local harness against production or treat archived local dumps as final up-to-date production transfers.
