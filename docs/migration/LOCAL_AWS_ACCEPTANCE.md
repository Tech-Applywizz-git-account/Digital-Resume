# Local application acceptance against production AWS

The actual local frontend and Node backend passed the disposable AWS check using the restricted RDS runtime login and digitalresume-s3 in us-east-2. Run from backend with `node --import tsx scripts/verify-aws-local-app.mts --aws-disposable` only when synthetic production writes are authorized.

Verified company-email sign-in, cookie/session restoration, profile updates, CSRF rejection, workspace/history/billing/analytics, Career Identity tier/admin boundaries and admin listing, PDF upload/download/HEAD/proxy, WebM upload/range delivery, idempotent single credit deduction, private signing and generic-route denial, and logout. The post-merge rerun also confirmed actual restricted-role Claude usage writes with synthetic metadata and no provider request. The browser issued no Supabase Auth/PostgREST/Realtime requests. Disposable records/files were removed; before/after counts were 2,165 auth users and zero sessions.

Both application production builds passed and the full backend suite passed 242 tests across 55 files, plus nine preserved Anthropic fallback scenarios. Browser warnings about dependency metadata and bundle size are still present. This does not establish deployed Vercel proxy/upload-limit behavior, secure production cookies, or paid/external provider acceptance. Render/Vercel settings remain unchanged.

Newer main-branch Anthropic changes have been reconciled in the Node backend, with PostgreSQL usage attribution. The 23 existing Claude usage rows matched source field-for-field; restricted runtime permissions were applied without changing data. The local verification intentionally disables external mail, CRM and AI provider calls.

S3 configuration check: anonymous access to a disposable object in the private prefix returned 403 and the object was removed. Bucket public-access-block flags are currently false; no bucket policy or CORS configuration exists. Configure reviewed frontend GET/HEAD/Range CORS before deployed cross-origin delivery acceptance; review public-access-block settings during cutover.
