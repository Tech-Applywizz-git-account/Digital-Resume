# Production backup local restore rehearsal

Source: local Downloads archive careercast-prod-backup-20261221-121943-UeCd26/database.dump. Source server PostgreSQL 17.6; pg_dump 19.0. Original backup was not modified. Checksum passed before this rehearsal.

Installed PostgreSQL 17.12 for testing. A separate cluster under ignored .migration-local/restore-test was initialized with TCP disabled and a private Unix socket. No production/dev database connection was used. Non-login placeholder roles and --no-owner --no-privileges allowed local structure/data verification; source ownership, privileges and operational Supabase services were not reproduced. PostgreSQL 19 pg_restore read the archive into PostgreSQL 17.

## Results

- Restore exit code 1: **13 errors** from unavailable pg_cron, pg_net, pg_graphql, supabase_vault and associated cron/Vault objects. This was **not a clean full restore**.
- All **66 public/auth/storage table row counts** matched COPY data in the same backup, with zero mismatches. Breakdown from archive inventory: 29 public, 27 auth, 10 storage table-data entries.
- **2,163 auth users** restored. Sorted UUID/encrypted-password pair digests match the source SQL extract; neither passwords nor their hashes are included in this report.
- Storage rows are metadata only, not the actual uploaded objects. Source roles/passwords, service secrets, Vault decryption keys and platform configuration are not established recoverable by this test.
- No application login, trigger/function behavior, grants/RLS equivalence, extension jobs, external provider or production workflow acceptance was performed against this restored dataset. Matching counts/hashes are evidence of data preservation, not complete functional recovery.
- Test PostgreSQL server was stopped afterward. Restricted local restored data/logs remain under ignored .migration-local/restore-test; do not commit/share/upload them. No scheduled service registration, AWS resource, production change or deployment was performed.

## Next

Inventory the original production schema for required extension dependencies and custom functions/triggers. Prepare a reviewed RDS-compatible restore/conversion and non-Supabase job replacements, plus production custom-auth mapping with dry-run validation on this isolated dataset. Do not apply development auth scripts blindly to production. Rehearse clean restore and actual application behavior against the intended target before production writes/cutover.
