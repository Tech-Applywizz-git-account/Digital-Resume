# Local application acceptance against production AWS

The actual local frontend and Node backend passed the disposable AWS check using the restricted RDS runtime login and digitalresume-s3 in us-east-2. Run from backend with `node --import tsx scripts/verify-aws-local-app.mts --aws-disposable` only when synthetic production writes are authorized.

Verified company-email sign-in, cookie/session restoration, profile updates, CSRF rejection, workspace/history/billing/analytics, Career Identity tier/admin boundaries and admin listing, PDF upload/download/HEAD/proxy, WebM upload/range delivery, idempotent single credit deduction, private signing and generic-route denial, and logout. The browser issued no Supabase Auth/PostgREST/Realtime requests. Disposable records/files were removed; before/after counts were 2,165 auth users and zero sessions.

Both application production builds passed and the full backend suite passed 240 tests across 54 files. Browser warnings about dependency metadata and bundle size are still present. This does not establish deployed Vercel proxy/upload-limit behavior, secure production cookies, or paid/external provider acceptance. Render/Vercel settings remain unchanged.

Before pushing the final PR, reconcile newer main-branch Anthropic changes and rerun affected checks. The local verification intentionally disables external mail, CRM and AI provider calls.
