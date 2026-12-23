# Direct S3 uploads for Vercel

POST /api/v1/uploads/authorize accepts small JSON metadata through existing cookie/CSRF checks. The backend checks owner/admin access, saves a 15-minute authorization in public.direct_uploads and issues a 60-second create-only S3 PUT URL bound to exact size, content type and SHA-256. Browser PUT uses credentials: omit and never sends auth cookies or CSRF headers to S3. Staging keys live under the private career-identity-submissions/_direct-uploads/ prefix.

POST /api/v1/uploads/finalize accepts the upload ID. It rechecks session/ownership, locks that authorization row, verifies stored bytes and calls the established resume/recording/admin save service. File validation and atomic credit deduction remain authoritative. The result and business updates commit in the same transaction; retries return the durable result. Staging is deleted only after commit acknowledgement. Lost acknowledgements remain retryable. Uncertain PUT/finalization responses are retried using the same authorization; PUT 412 only leads to server verification, never automatic acceptance.

Finalization reads the bounded staging file and writes the final immutable object through the existing upload service. It avoids large inbound Vercel requests but still uses backend memory and S3 transfer. Limits remain 10 MB PDF and 50 MB WebM. PDF proxy responses now stream to avoid large buffered function responses. Real Vercel memory/duration/streaming behavior still needs deployed acceptance.

Owner resume uploads, admin customer replacements and recordings use this flow. Legacy multipart endpoints remain for compatibility/tests, with hosting inbound limits; no silent multipart fallback is used.

## Setup

Apply backend/migrations/auth/013_direct_uploads.sql and docs/migration/sql/rds/004_direct_upload_permissions.sql to converted RDS. Runtime gets SELECT/INSERT/UPDATE only. The guarded setup command, from backend, is:

```bash
node --import tsx scripts/migration/configure-direct-uploads.mts --configure-direct-uploads
```

It backs up CORS/lifecycle and preserves unrelated rules. CORS allows GET/HEAD/PUT for the production frontend and localhost:5174/5181, with content-type, checksum, if-none-match and range headers. A one-day lifecycle rule expires only new staging keys, never final files. Existing private-prefix IAM Put/Get/Delete access covers staging. Old authorization rows can be pruned by a separately managed maintenance operation; runtime DELETE is not required.

This setup was applied to actual RDS/S3, without rewriting existing files or data rows. Private .migration-local reports record AWS acceptance results. Upload tests do not call external AI/mail/CRM/wallet providers.

## Deployment

Use backend as the Vercel project root. backend/api/index.ts exports Express without opening a listener, with maxDuration=300; backend/vercel.json routes requests to it. Frontend API forwarding uses https://digital-resume-backend.vercel.app. Configure verified RDS TLS/runtime/S3 credentials and preserve provider settings. Stored Render asset references still need their separately reviewed URL migration.

Before reopening access verify deployed cookies/CSRF, large PDF/recording uploads, PDF streaming, range playback, ownership and retries. Local acceptance does not establish Vercel packaging, network access, resource limits or provider acceptance.

## Verification result

The focused real-browser run passed against AWS: 6,291,456-byte PDF and 52,428,800-byte recording, two browser S3 PUTs, maximum API JSON body 259 bytes, recovery after a simulated lost finalization response, one recording credit deduction, streamed PDF download and recording range response. Cleanup removed two final objects plus the disposable owner/session/authorization rows; auth totals returned to 2,165 users and six existing sessions. The files are synthetic transport fixtures; this does not validate decoding arbitrary video/PDF content or deployed Vercel behavior.

The full suite passed 262 tests across 60 files; final focused admin/direct-upload checks and both builds passed. Typechecking the Vercel handler also passed after making the existing parser Blob construction compatible with DOM typings. Early signing and harness failures were corrected, and crash cleanup restored the test baseline.
