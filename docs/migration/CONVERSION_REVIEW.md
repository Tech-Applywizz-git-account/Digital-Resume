# Conversion review

Review only: no application code, database schema, production configuration, credentials or business data changed during this review. Compared working code with Git HEAD and archived implementations; inspected route wiring, frontend calls, ownership queries and provider boundaries. Git HEAD is a repository baseline, not independently verified deployed production source.

## Findings requiring follow-up

1. **PDF download route is not portable to the Express-only target.** Step1, useCustomScriptFlow, FinalResult and ResumeChatPanel still call same-origin `/api/proxy-pdf`. The handler remains a Vercel function and Vite middleware; there is no corresponding Express route. Local middleware can hide this deployment gap. Vite also retains a generic API proxy to port 4000 while this app uses 4001. Resolve the deployment contract and download transport before AWS acceptance.
2. **Step1 parses failed downloads as PDFs.** Both remote fetch paths call arrayBuffer without checking response.ok. The observed remote 403 therefore becomes a parsing failure instead of an actionable download error. Profile URL presence is displayed as readiness without establishing accessibility. The source of the upstream 403 is not established; do not make buckets public as a workaround.
3. **Password page is not a presentation-preserving translation.** Password.tsx selects a replacement component. Its layout and reset experience differ from the original; browser OTP recovery became server-issued reset links. This needs explicit acceptance and visual parity review rather than a claim of unchanged behavior. Its sidebar logout callback only navigates and does not revoke the session.
4. **Billing restoration remains incomplete parity.** Original layout is largely restored, but CustomBilling hardcodes USD top-up pricing; the original detected GB and displayed GBP. Receipt rendering now uses amount rather than original amount_paid_usd fallback. Checkout remains deliberately disabled and PayPal source is archived. Billing is reportedly unused, so these are lower priority, not reasons to activate payments.
5. **AI needs configuration and schema acceptance.** Azure introduction configuration can return AI_NOT_CONFIGURED/503; the actual reported response body still needs confirmation. The dev database lacks azure_token_usage. Usage logging checks table presence, so this is not proof that it caused the introduction failure; verify logging behavior and production schema separately. Do not hide missing AI setup with fabricated scripts.
6. **CRM worker is not equivalent to the old scheduled sync.** New worker deliberately reports differences without provisioning accounts or granting credits. This follows the manual-onboarding decision but is not a drop-in functional replacement for every action of the old sync function. Confirm production schedule requirements and the real CRM source contract. The required source view belongs in the separate CRM database, not automatically in CareerCast.
7. **SDK independence is not full migration completion.** Existing stored Supabase file URLs, original Deno functions, Vercel proxy handlers/config and external CRM contracts remain. Source-driven file copying, reference rewrites, scheduler cutover, actual AWS permissions and all external-service checks are pending.

## Previously corrected issue

Career Identity admin fallback incorrectly selected recordings.user_id, absent from the actual dev schema. It now joins job_requests for ownership. A regression test reproduces the absent-column schema. The original fixture contained that extra column, demonstrating why fixture-based tests alone did not establish actual schema compatibility.

## Verification evidence and limits

- Full suite: **224 tests in 46 files passed**, including the missing-recording-column regression and Billing rendering/API tests.
- Frontend production build and backend typecheck passed. Frontend build retains existing bundle/dependency warnings.
- Read-only EXPLAIN validation against configured dev PostgreSQL: **105 static SELECT statements checked, 103 passed**. Exceptions: azure_token_usage absent in dev; client_digital_resume_view is queried by the separate CRM source adapter and is absent from the target DB, as expected for an unconfigured separate source.
- EXPLAIN used null bound parameters, no ANALYZE, read-only transaction and per-query savepoints. It validates parsing/planning, not real values, permissions under every application role, results, locking, triggers or performance. Dynamic SQL, writes, stored function internals and adapter-generated queries are not covered by this static scan.
- No new live UI end-to-end test or production-source comparison was performed in this review. Existing focused UI smoke results are narrower evidence. Passing automated tests does not close the findings above.

Recommended order: correct PDF transport/error handling; review password UI and session logout; validate remaining dynamic queries and writes against actual schema/fixtures; configure and test mail/AI/CRM/wallet integrations; complete AWS deployment contract and production migration rehearsal. Make targeted fixes with regressions, preserving the existing application presentation and user workflows.


## Follow-up — backend PDF download implemented

Added GET /api/v1/public/pdf using the storage source allowlist and validated application asset keys. App-owned public assets get short-lived S3 signing; private CI keys remain rejected. Downloads reject redirects, time out, cap streamed bodies at 10 MB and require a PDF signature. Main Step1/script/result/chat external PDF calls now use the configured backend base. Step1 checks failed HTTP responses and shows an inline error. Remote 403/private CRM access is not bypassed; a replacement upload or valid authorized source is still required. No provider permission or production URL was changed.

Four new download tests cover signing/redirect policy, upstream 403, invalid/oversized bodies and rejected source URLs. Frontend/backend builds and targeted tests passed. Historical same-origin proxy URLs and other Vercel deployment dependencies are not all retired by this change. AI configuration, password parity/logout, CRM contract and actual AWS verification remain pending.

PDF follow-up final verification: 228 tests in 47 files passed; both production builds and whitespace checks passed. No live CRM URL/browser retry was performed; source permission and external integration acceptance remain pending.

## Password follow-up

Restored original page/card styling, mobile sidebar access, password visibility controls and requirement hints around the existing server-backed password flow. Sidebar logout now awaits AuthContext.logout before navigation and reports failures without pretending the session ended. Reset-link recovery remains intentionally different from the old OTP flow; real email delivery and browser visual acceptance remain pending. Frontend build passed; targeted presentation/logout and auth tests recorded separately. No backend, schema, mail configuration, production or deployment changes.

Correction after tracing shared Sidebar: it already awaits AuthContext.logout before calling page onLogout. The earlier finding that password logout only navigated was incorrect. Removed duplicate revocation introduced in password/Billing callbacks; callbacks now navigate after Sidebar completion. This supersedes previous statements blaming those callbacks for a missing logout.

Final actual Sidebar browser check passed: logout returned success, revoked session/workspace requests were denied, and temporary account/draft cleanup succeeded.
