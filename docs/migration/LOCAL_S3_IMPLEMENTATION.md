# Local S3 implementation — 17 December 2026

## Current result

Custom-mode uploads and asset delivery now support S3 using AWS SDK v3. Local development is configured to use a loopback-only S3 emulator and the already converted development PostgreSQL database. No production objects, buckets, database references or AWS resources were migrated/created in this phase.

Files: backend/src/services/storage/s3Storage.service.ts and storage.service.ts; routes/v1/assets.routes.ts; careerIdentity/assetReferences.ts and custom runtimes/admin core; config/environment.ts; lazy legacy base repository and frontend client; custom ResumeWorkspace video URLs. The old provider is preserved for default/legacy mode. Supabase npm dependencies and legacy implementations still exist; removal/archive remains a separate final cleanup. Custom auth + S3 can boot without Supabase environment values, and accidental frontend legacy SDK access fails explicitly in custom mode.

## Local service

Start from backend:

```sh
npm run storage:local
```

This runs S3rver only on 127.0.0.1:9100, creates bucket careercast-local, and stores synthetic files under ignored .migration-local/s3-data. Credentials S3RVER / S3RVER are public dummy credentials for this local tool only. The emulator is a development dependency and must never host real production data or be included as a production service. Its behavior does not prove AWS IAM/bucket-policy enforcement.

Docker Desktop was started with authorization, but both attempted MinIO registries denied image pulls. No MinIO container or working compose configuration was retained. Docker is not needed for the Node emulator.

Configured local backend values (no production secrets):

```dotenv
AUTH_PROVIDER=custom
STORAGE_PROVIDER=s3
S3_REGION=us-east-1
S3_BUCKET=careercast-local
S3_ENDPOINT=http://127.0.0.1:9100
S3_FORCE_PATH_STYLE=true
S3_ASSET_BASE_URL=http://localhost:4001/api/v1/assets
S3_ACCESS_KEY_ID=S3RVER
S3_SECRET_ACCESS_KEY=S3RVER
```

API http://localhost:4001; frontend http://localhost:5174. Local env files remain ignored. Restart backend after local env changes. Frontend custom flag remains VITE_AUTH_PROVIDER=custom with API base http://localhost:4001.

## Mapping and access

Default mapping stores six logical buckets as distinct prefixes in one physical S3 bucket:

| Logical bucket | Default prefix | Delivery |
| --- | --- | --- |
| resumes | resumes/ | Public application asset route |
| recordings | recordings/ | Public application asset route |
| CRM_users_resumes | CRM_users_resumes/ | Public application asset route |
| CRM_users_recordings | CRM_users_recordings/ | Public application asset route |
| wallet-cards | wallet-cards/ | Public application asset route |
| career-identity-submissions | career-identity-submissions/ | Authorized private signing only |

Mixed-case logical names remain key prefixes, not AWS bucket names. Source keys remain nested keys; segments are encoded separately in URLs. Control characters, traversal/empty segments, unknown logical buckets and oversized keys are rejected. Private/public prefixes cannot overlap in the same physical bucket.

S3_BUCKET_MAPPING may override logical mappings using JSON, for example:

```json
{"career-identity-submissions":{"bucket":"careercast-private","prefix":"retained"}}
```

Unspecified logical buckets retain the default mapping. Confirm production layout before file transfer. Do not choose prefixes allowing generic public routes to address private objects.

Upload APIs remain authenticated/CSRF/ownership checked and retain existing PDF/WebM limits and atomic recording-credit behavior. Their compensation deletes only newly generated objects. PutObject returns a key; database URLs are stable application URLs, such as:

```text
https://<api-domain>/api/v1/assets/recordings/<owner>/<filename>.webm
```

GET and HEAD on that route validate the logical public bucket/key and temporarily redirect to a fresh signed S3 request (five-minute expiry, no-store). HTTP Range downloads are supported through the redirect. Raw S3 origin need not be public. No expiring URL is persisted for new uploads.

The generic route denies career-identity-submissions. Existing owner/publication-checked CI APIs call the private helper, preserving the prior one-hour signature lifetime. Custom CI helpers no longer import the legacy submissions database service merely for signing. Wallet asset uploads use the common storage facade. Actual wallet provider signing/rendering still needs its wider acceptance checks.

STORAGE_ALLOWED_SOURCE_ORIGINS controls explicitly trusted external source URLs; default preserves the previously approved external CRM S3 origin https://applywizz-prod.s3.us-east-2.amazonaws.com. Same-host backend paths outside the application asset route are never authorized by that list. No automatic Supabase URL rewrite happens here. Existing full URLs in dev data may still point to their old services; dev data is disposable, not a source for production migration.

## Actual AWS configuration later

Use the real AWS region/bucket/mapping, production HTTPS asset/API origin and IAM role credentials via the default SDK provider chain. Leave S3_ENDPOINT unset for AWS and normally disable path-style mode. Explicit S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY/S3_SESSION_TOKEN are server-only optional overrides; never use VITE_ keys or copy dummy emulator credentials. Do not replace existing AWS profiles/system credentials for local testing.

Configure private origin/IAM prefixes, CORS for the real frontend, certificates/DNS, encryption/KMS policy if required, lifecycle/backups and delivery monitoring as infrastructure work. Verify real AWS signatures, expired links, browser CORS, range seeking and role policies; local emulator results do not establish these.

## Verification and known limits

- Unit tests: stable URL/key encoding, signer mapping/expiry, private generic-route denial, traversal/unknown keys, source URL boundaries and private/public prefix isolation.
- Local SDK integration: actual PutObject/GetObject/DeleteObject, stable API redirects, HEAD, byte ranges, MIME/bytes and private signature flow. Temporary emulator instances/files are removed by tests.
- Backend startup test: custom auth + S3 with no Supabase environment and no eager legacy client. Frontend boundary tests: import works without Supabase values; accidental legacy access fails in custom mode; legacy mode retains its configuration validation.
- Real app smoke (scripts/verify-dev-s3-app.mts): actual auth/API/dev PostgreSQL plus local S3; synthetic PDF/WebM upload, stable references, HEAD/ranges, workspace resolution, one credit deduction and private signing. All synthetic DB rows and objects removed. Minimal WebM bytes test transport only, not camera capture/codec playback.
- Actual browser/dev smoke rerun with S3 mode: company login, profile, drafts/history/billing/analytics, cookies/CSRF/logout and no Supabase Auth/PostgREST/Realtime calls in exercised flows. Temporary account/draft removed.
- Dependencies still include legacy Supabase packages; remaining archival/removal and complete flow audit are pending. Production old DB/JSON/PDF/QR/bookmark links still require actual object transfer/reference reconciliation; stable DB rewrites do not redirect a Supabase-owned hostname.
- npm install reported dependency advisories, including development emulator transitive packages. Do not deploy the emulator; dependency audit/remediation remains a pre-production gate. No forced broad dependency updates were applied.

Verification commands:

```sh
npm test -- --maxWorkers=2
npm run build
node --import tsx scripts/verify-dev-s3-app.mts
node --import tsx scripts/verify-live-dev-custom-app.mts
```

Run the last two only against development with the local API/frontend/emulator running. They create then clean up test-only rows/files. Frontend build also tested with VITE_AUTH_PROVIDER=custom and blank Supabase settings. Final test/build results are recorded in IMPLEMENTATION_PLAN.md.

Final results: **231 tests in 47 files**, both builds, custom frontend build with blank Supabase settings, real browser smoke and real local S3/dev database pipeline passed. AWS signatures can expire before the configured maximum when underlying temporary credentials expire; this must be checked with the actual runtime role. See [AWS presigned URL documentation](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html).
