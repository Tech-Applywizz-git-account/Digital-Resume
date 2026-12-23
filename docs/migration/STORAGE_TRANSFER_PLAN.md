# Supabase Storage → digitalresume-s3 and RDS references

Destination confirmed by user: digitalresume-s3, us-east-2; backend Render. User chose one final RDS data restore, not an earlier dated snapshot restore into RDS. RDS connectivity preflight is read-only and target public schema was empty. No production object transfer, database restore or URL rewrite has run.

## Backup snapshot inventory

2813 storage.objects entries: resumes70; recordings89; CRM_users_recordings1327; CRM_users_resumes1325; wallet-cards2. Combined metadata size39975294040bytes (~39.98GB decimal). No career-identity-submissions objects present in this snapshot; retain its configured destination/private access rules and check fresh source inventory. Metadata counts/sizes do not establish that every object is downloadable or unchanged since backup.

Supabase URL-bearing row counts by field: crm_job_requests.resume_url838; crm_recordings.video_url931; crm_resumes.resume_url691; job_requests.resume_path95; profiles.career_identity_data2; recordings.storage_path75. A row/JSON can contain multiple occurrences, so counts differ from URL occurrence totals.

URL hosts: qzzbvgdcnkmjargleluy.supabase.co2594occurrences; cqxkkjpdzuzgcfrnujpz.supabase.co38occurrences. The second project is an unresolved source/access requirement; do not assume its URLs belong to the main bucket inventory or rewrite them to nonexistent destination objects. The earlier mrsm URL example is not evidence that its files are in this production snapshot.

Detailed object keys and field inventory are restricted/ignored under .migration-local/storage-migration. No customer paths or credentials are included in this public report.

## Required source access

Configure ignored .migration-local/supabase-storage.env privately with SOURCE_S3_ENDPOINT, SOURCE_S3_REGION, SOURCE_S3_ACCESS_KEY_ID and SOURCE_S3_SECRET_ACCESS_KEY, copied from production Supabase Storage S3 settings. These differ from AWS destination credentials. Official guide: https://supabase.com/docs/guides/storage/s3/authentication . Source keys can bypass RLS and must stay server/local-only. Do not paste them in chat or frontend config. Restrict file mode600. Other-project access remains separate.

## Object copy design

Keep source unchanged. Enumerate fresh source buckets/objects with pagination and compare the snapshot inventory. Map <source-bucket>/<source-key> to digitalresume-s3/<source-bucket>/<source-key>. Preserve original object key bytes and content type. Include private objects through authorized source credentials; no public-access workaround.

Transfer with bounded concurrency/retries and resumable private reports. Avoid loading the whole bucket into memory or overwriting unrelated target keys. Verify source/destination sizes and content/checksums where available; multipart/provider ETags are not universally comparable. Report missing, failed, changed and orphan/unreferenced objects. Do not delete source files. ~40GB may incur provider egress/storage/transfer costs; snapshot is approximate, not a charge estimate.

Initial copying can precede final DB cutover, but account for new/replaced/deleted files. During agreed writer/job freeze, enumerate and copy final deltas and reconcile against final DB references. Do not delete target objects just because absent from an earlier list.

## RDS URL updates

Use final stable HTTPS backend asset origin: https://<actual-render-backend>/api/v1/assets, not signed S3 URLs. Only rewrite verified source host/bucket/key references whose destination copy is confirmed. Do not change source Supabase database URLs during ordinary operation. User selected final Supabase-conversion/dump → RDS restore; apply verified asset-reference rewrites in RDS before opening target writes.

Pure helper backend/scripts/migration/storageReferences.ts supports allowlisted full Supabase object URLs and nested JSON values. Unknown hosts, private CI refs and malformed paths require review. Four unit tests pass. This helper is not a complete DB updater; it does not mutate SQL strings, establish successful copying, rewrite all embedded prose/HTML/PDF/QR links or authorize public exposure. CI snapshot refs and private access need field-specific handling. Full-text/embedded links require inventory before declaring old host retirement.

Prepare dry-run field-level reports and row identity/original-value checks, then transactional updates with rollback/recovery data. Preserve source→target manifest for audit. Include FK/public links/resume and video playback/Range, wallet images and private CI signing in deployed acceptance. Leave approved external CRM/S3/Blob URLs unchanged unless separately migrated and verified.

## Remaining blockers and execution order

1. Main source S3 credentials and endpoint/region; second project ownership/access decision; actual deployed backend asset origin.
2. Fresh source inventory and resumable copy/verification tooling; confirm IAM needs (application policy lacks bucket listing; a dedicated migration identity may need scoped ListBucket, without widening backend grants).
3. RDS owner/runtime-role setup and final restore procedure. Do not give Render the master role or silently bypass auth-table RLS.
4. Controlled final source auth conversion/dump and object deltas; one final RDS restore, verified URL rewrite and role/application/provider acceptance before Render cutover.

Block Public Access should remain enabled on destination; actual destination policy/public-state checks are still needed. No production migration, scheduler change, Render/env switch or source object deletion occurred in this preparation.

## Live source inventory verified

Read-only Storage API listing completed with822requests:2813objects across all6configured buckets; CI submissions empty. Total count matches the backup, but2keys are new and2snapshot keys are now absent. Shared keys have no size changes. This demonstrates why final source/delta reconciliation is required. API source credentials work; no bytes copied, no source/target deletions or database URL changes. Inventory does not prove source file contents are unchanged when keys/sizes match, nor resolve the38other-project URL references. Private manifest stored under ignored .migration-local/storage-migration. Next bounded resumable main-source copy/verification, then final delta/reconciliation and RDS reference update.

## Copy attempt blocked at AWS authentication

Prepared bounded3-worker resumable copy script with private ledger, temporary per-file spooling, source/destination full-content SHA256 verification and conditional writes preventing silent overwrite. Explicit three-object canary attempted; all3failed with AWS SignatureDoesNotMatch403, zero objects verified. Adding explicit upload checksum did not resolve it. Independent small Buffer PUT using the same configured credentials also returned SignatureDoesNotMatch, isolating the issue from streaming. Source download access works. Transfer stopped; user must privately verify current AWS access-key/secret pairing/configuration before retry. Earlier successful connectivity check does not establish the current edited configuration still authenticates. No source deletion, DB rewrite or Render switch.

## Full copy started after successful retry

Saved-settings connectivity retry passed and3source files verified via canary. Earlier signature failure no longer reproduced; no cause asserted. Full transfer is now active with3workers and resumable ledger. Status/ledger files, not this static document, determine current progress. Do not run concurrent copies. No database URL changes or source deletion. Preliminary backup exact-URL scan:2556occurrences match live main manifest,38main-project occurrences not matched,38other-project occurrences. Investigate and reconcile with fresh DB/object state before rewrites; do not infer all unmatched references are valid missing objects from this text scan alone.

## Completed bulk transfer and reconciliation

All 2813 inventory entries processed, 2811 verified by source/destination SHA256 and size (39965796538 bytes), two SOURCE_OBJECT_NOT_FOUND exceptions. Refreshed live inventory completed with the same key set and source size/update fingerprints (zero additions/removals/changes). A final freeze-time inventory is still required. Neither failed object matched an exact public URL in the backup text scan; fresh final RDS scan is required before concluding they are unreferenced. Historical unresolved reference scan contained 37 unique main-project keys (38 occurrences) and 38 second-project keys. Public HEAD requests returned HTTP400 for the main keys and fetch TypeError for all second-project keys; availability of the latter was not established. Reports are private under .migration-local/storage-migration. No customer keys or secrets in this document. Resolve or explicitly approve retaining unavailable historical references before committing URL updates. The RDS updater defaults to dry run and blocks unresolved references on apply.

## Live reference audit

Read-only REST audit of eight known reference fields completed after copy. 2555 references are eligible for rewrite against verified ledger;77 unresolved rows:39 main project (36 destination not verified,2 invalid keys,1 embedded/unsupported reference) and38 second project. Neither failed copy object matches the audited exact URL strings. Full final restored RDS scan remains necessary. Private live-reference-audit.json contains individual row IDs/values and reasons. Historical unresolved URLs require recovery or an explicit approved retention decision. No live URLs changed.
