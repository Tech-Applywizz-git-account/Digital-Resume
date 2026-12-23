# Supabase dependency audit — 2026-12-07

Scope: custom authentication and PostgreSQL data access on development-main. Storage and edge conversion remain deferred. This is a source/route audit with integration-test evidence, not a production network trace.

## Reviewed application flows

| Flow / source | Custom mode behavior | Legacy dependency retained |
| --- | --- | --- |
| AuthContext, Auth, DigitalResumeLogin, SignInRoute, Dashboard, signInDestination | Cookie session, custom login/reset/password APIs; server resolves company-email login | Supabase Auth and legacy email RPC are behind default-provider branches |
| Profile, Password | SQL owner profile and custom password APIs | Legacy components and profile SDK paths remain in default mode |
| Step1, Step2, Record | SQL job/resume/script/recording APIs and atomic credit consumption | Legacy CRUD is bypassed; backend storage still uses Supabase |
| ResumeWorkspace, subscriptionService, crmHelpers | Owner workspace/plan/history APIs | Legacy database reads and Realtime channels bypassed |
| FinalResult, landing, ChatPage, recordingHelpers | Public SQL resume resolver; owner portfolio API | Legacy resolver/helper database calls are reached only by legacy branches |
| ResumeAnalytics, AnalyticsPanel | Session-owned SQL analytics reads | Visitor event collection remains the deferred edge integration |
| ResumeChatPanel, aiHelpers | Backend public chat / authenticated introductions and SQL usage logging | Old Vercel AI handlers retired when server AUTH_PROVIDER=custom |
| ResumeManagementConsole, adminTierService, adminApi, BusinessOverview | SQL customer/credit/account/role/overview/tier/usage/refresh/PDF APIs | Legacy admin SDK paths bypassed |
| Career Identity owner/admin/public pages and service | SQL owner/submission/profile/admin routes; public scheduling writes call + notification atomically | Legacy CI services remain for default mode; asset storage signing retained |
| Wallet links and metadata | SQL metadata and existing rendering/providers | Supabase storage remains; old wallet metadata resolver bypassed by custom routes |
| Billing, SignupPage | SQL history/credits; manual administrator provisioning; checkout unavailable | PayPal and signup SDK implementation retained, not mounted by custom wrapper |
| hr_email, HrEmailDetails | Authenticated SQL directory endpoint | Legacy HR_emails SDK reads bypassed |
| EmailCorrection | SQL AWL ID + phone verification and atomic identity/contact update | Old Vercel handler retired in server custom mode |
| AdminSync | No import or route found in App.tsx | Dormant legacy sync page retained; scheduled external calls are independent |

The old `/auth/resolve-email` endpoint was an uncovered PostgREST fallback. It now returns 410 in custom-only mode; custom login performs its own email resolution. `/auth/me` uses the shared authentication middleware, whose exclusive mode requires a custom cookie.

The separate Vercel `/api/v1/resumes/[...path]` and `/api/v1/subscription/me` handlers used `lib/supabaseAuth.js`. That shared helper now returns 410 before checking Supabase tokens whenever AUTH_PROVIDER=custom. Tests cover custom retirement and default-mode rejection. These handlers are not replacements for the Node backend.

## Realtime and scheduled jobs

Realtime subscription code does exist: ResumeWorkspace listens for profile/CRM credit updates and legacy Billing listens for profile credit updates. Custom mode bypasses these subscriptions, using backend refresh on timers/focus instead (workspace 30 seconds, billing 60 seconds). A missing dashboard publication does not mean the source has no subscriptions.

The user supplied two active pg_cron definitions calling sync-crm-users every one and two minutes. Repository UI reachability does not deactivate those jobs. The migration owner must inventory the actual cron configuration and determine the sync contract, destination and duplicate scheduling before the final AWS cutover. No cron jobs were changed here. Do not copy credentials from historical job SQL into documentation or source.

## Dependencies deliberately still active

- Supabase Storage: uploads, deletes/compensation, public URL construction, private CI asset signing and wallet assets. Both frontend and backend Supabase environment values remain necessary at this stage.
- `src/utils/tracking.ts`: direct track-resume-session edge-function calls; analytics reads are SQL but new visitor-event ingestion still depends on this deferred service.
- External CRM, mail, AI, PDF proxy, wallet signing/providers: retain their integrations and require separate configuration/testing; replacing the database does not prove these services work on AWS.
- Legacy API server and Vercel handlers stay in source for default mode. Apply server AUTH_PROVIDER consistently to every deployed legacy API runtime.

## Deployment routing and acceptance

1. Keep custom mode disabled until the coordinated SQL changes and dev acceptance are ready. Existing mapped dev accounts must not be remapped.
2. Set backend AUTH_PROVIDER=custom and frontend VITE_AUTH_PROVIDER=custom together. VITE flags are build-time values; rebuild the frontend.
3. Route frontend /api/v1 calls to the Node backend using the configured API base or a reverse proxy. The current Vercel files must not intercept these requests. Review vercel.json/hosting rewrites; do not assume they deploy the separate backend.
4. Verify cookie/CORS configuration for the deployed frontend/backend origin arrangement. Prefer same-site routing; cookies and CSRF require a working deployment topology.
5. Run the browser acceptance matrix against real dev services: login/company login, logout/password reset/change, admin accounts/Add User/manual credits, profile/resume/recording, public links/chat, CI/admin/publication/wallet, HR, billing and email correction. Inspect browser network requests: no active custom auth/data flow should request Supabase /auth/v1, /rest/v1 or /realtime/v1. Storage and deferred /functions/v1 calls remain expected.
6. Verify runtime grants/RLS and production schema parity. Dev lacks azure_token_usage; its actual DDL/data/grants remain a migration-owner dependency. Validate production TLS and shared rate limits.
7. Complete deferred storage/edge/scheduler migration before claiming full AWS independence.

No environment mode switch, live SQL commit, deployment, bucket move or cron mutation was performed by this audit.

## Verification result

Full backend suite: 200 tests in 38 files passed. Backend typecheck/build and whitespace checks passed. The new resolver and serverless-auth regressions failed before their fixes and passed afterward. No frontend code changed in this audit. Real deployed network/UI acceptance remains pending.
