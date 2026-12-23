# Digital Resume — final production cutover handover

## Ready

AWS RDS postgres in us-east-2 is reachable over verified TLS. The converted public schema has been restored under digital_resume_owner: all 31 table counts and 2,165 user UUID/password pairs matched the source extract; sessions are empty. Backend permissions were applied and digital_resume_service login was verified without BYPASSRLS. Its credentials are saved privately in .migration-local/rds-runtime.env for the deployment owner. S3 digitalresume-s3 has 2,813 verified objects and two unavailable source objects. The final RDS URL plan contains 2,556 changed fields and 77 approved historical exceptions; its transactional application committed successfully. Post-update runtime verification confirms 2,165 accounts/password hashes and zero sessions. Final read-only URL rescan passed: zero remaining changes and the same 77 approved historical exceptions. Deployment code is on development-main locally; Render/Vercel have not been switched.

## Coordinate the maintenance window with the Render/Vercel owner

Pause frontend access/writes, backend writers, Supabase auth/account changes and all CRM schedulers. Confirm recovery access and deployment commit before applying production DDL. Take a fresh untouched backup using backend/scripts/backup/backup-production.sh. Refresh source storage inventory and copy final deltas. Check current schema and auth counts against rehearsal; do not assume old counts are final.

Run docs/migration/sql/production_final_auth_bundle.sql in full with its default ROLLBACK during the freeze. Review output. For the coordinated final cutover use a separately reviewed execution copy with only the final ROLLBACK replaced by COMMIT. Supabase remains paused after conversion. Run the backup script again to export the converted database into a distinct dated folder. Keep both archives.

## Restore once to RDS

From backend directory, using the guarded AWS settings and AWS CA already saved locally:

```bash
node --import tsx scripts/migration/restore-final-rds.mts --restore-final /absolute/path/to/converted/database.dump
```

The script preflights empty target and owner, checks archive auth table entries, restores public objects only under digital_resume_owner in a transaction, skipping redundant public schema creation. The final restore and initial count/credential verification are complete; do not rerun the restore against this populated target. Backend permissions and runtime login are also provisioned. Complete application operation and access-boundary checks before switching traffic. Never give Render the migration admin password.

Run URL plan on the restored RDS:

```bash
node --import tsx scripts/migration/rewrite-rds-storage.mts --dry-run
```

Review private .migration-local/storage-migration/rds-url-plan.json. Historical exact approved exceptions are retained; any new or changed unresolved reference requires review. Run --apply-reviewed only when the fresh plan is accepted. Verify URLs, S3 objects, public links and private access boundaries.

## Deployment owner settings

Render backend https://digital-resume-5d10.onrender.com; Vercel frontend https://digital-resume-bice.vercel.app. Use RENDER_AWS_ENVIRONMENT_CHECKLIST.md. Deploy both migration builds with coordinated environment changes. Production frontend uses same-origin /api/v1 forwarding through Vercel; keep cookie secure and exact frontend CORS origin. Test the actual forwarding, cookies, CSRF and large recording uploads. Keep provider configuration server-side. Confirm Render outbound connectivity to RDS. Enable only reviewed CRM replacement scheduling. Current read-only reconciliation does not implement automatic provisioning.

Run DEPLOYED_INTEGRATION_CHECKLIST.md with designated test accounts before reopening writes. Review recovery plan before accepting new target writes. Do not delete the source or protected backups. Historical unavailable links remain a recorded recovery backlog.
