# Deployed external integration acceptance

Inventory established from active frontend/backend code. No external calls, messages, pass creation, payments or deployed data changes were performed for this inventory. All checks below are pending on the selected deployed build.

## Identify the build before testing

Record frontend URL, backend URL, branch/commit, environment, database and storage target. A pass on the old deployed Supabase application is baseline evidence only; it does not verify the new custom-auth/PostgreSQL/S3 implementation. Prefer an isolated deployed migration build and designated test account/mailbox. Do not assume development-main has been deployed. No automatic deployment was performed.

## Required integrations

| Integration | Used by | Configuration names (no values) | Deployed acceptance |
| --- | --- | --- | --- |
| Azure OpenAI | Introduction generation and public resume chat | AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY, AZURE_OPENAI_API_VERSION, AZURE_OPENAI_DEPLOYMENT, AZURE_MAX_TOKENS, AZURE_OPENAI_MODEL; VITE_USE_MOCK_AI must not substitute for real acceptance | Generate from a synthetic PDF; rerecord/regenerate; ask a public chat question. Confirm real responses and correct usage attribution; diagnose errors without logging prompts or secrets. Check usage-table availability. |
| Microsoft Graph / Entra | Reset links, onboarding and notifications | TENANT_ID, CLIENT_ID, CLIENT_SECRET, SENDER_EMAIL, AUTH_LOGIN_URL, AUTH_RESET_URL, ADMIN_NOTIFICATION_EMAIL | Send only to agreed test mailboxes. Confirm sender/delivery and correct deployed HTTPS links. Verify reset expiry, single use and old-session revocation. Test Add User notification without real customer email. |
| CRM HTTP API | Admin Add User enrichment/refresh, resume and portfolio fallback, avatar/gender enrichment | CRM_BASE_URL | Use a designated CRM test identity; compare response fields, linked UUID, primary/company email behavior, resume accessibility and portfolio. Repeated refresh must not duplicate credits or reset passwords. Download denial remains a source-access problem. |
| CRM PostgreSQL source | Read-only reconciliation worker | CRM_DATABASE_URL and source TLS/CA settings in worker documentation | Validate separate public.client_digital_resume_view contract and fixture/report comparisons. Read-only worker does not create accounts/credits. Confirm required production schedule and policy before replacing old jobs. |
| ApplyWizard resume parser | Career Identity admin resume autofill | RESUME_PARSER_API_URL | Upload a synthetic PDF and invoke autofill. Verify mapped name, experience, education and skills; preserve manually edited data/conflict checks. Confirm timeout/error behavior. |
| Google Wallet | Save published Career Identity card | GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_CLASS_ID or suffix, GOOGLE_WALLET_SERVICE_ACCOUNT_JSON/KEY, BACKEND_PUBLIC_URL and public frontend URL settings | Generate from a published test profile, confirm HTTPS images/links and eligibility for designated test Google account, verify save and revoked-publication behavior. Do not claim acceptance from link generation alone. |
| Apple Wallet | Download signed .pkpass | APPLE_PASS_TYPE_IDENTIFIER, APPLE_TEAM_IDENTIFIER, APPLE_PASS_SIGNER_CERT_BASE64, APPLE_PASS_SIGNER_KEY_BASE64, APPLE_WWDR_CERT_BASE64, optional key passphrase | Download for published test profile and add on supported Apple device. Confirm identity, graphics, links and signing validity. No credential material in reports. |
| Microsoft Clarity | Career Identity analytics with account/client consent workflow | Stored project configuration and consent settings | Check actual script/network behavior only for intended page/consent states. Confirm correct project and publication/consent revocation behavior. Do not treat script loading as event ingestion proof. |
| S3 / existing remote resume hosts | PDFs, recordings, wallet assets and private CI submissions | S3_REGION, S3_BUCKET/MAPPING, S3_ASSET_BASE_URL, optional endpoint; IAM role preferred; STORAGE_ALLOWED_SOURCE_ORIGINS | Upload/download/HEAD, video ranges, private denial and authorized signing, signature expiry and links across deployed origins. Test existing migrated records separately. Verify actual IAM/TLS/CORS and stable URLs; local emulator passes are not AWS evidence. |

## Supporting browser/network dependencies

- PDF.js worker currently loads from unpkg.com. Confirm CSP/network permits the exact worker and actual PDF extraction works. It can be self-hosted later as a separate deliberate change.
- Browser country lookup uses ipapi.co; tracking has server-side ip-api.com/ipapi.co/freeipapi.com fallbacks. Confirm failure degrades safely without blocking core workflows. Avoid replaying real visitor IPs merely to test.
- Landing imagery includes externally hosted images. Verify essential page assets and any frontend fonts/CDN/browser media dependencies in the deployed browser.
- Neatpass-named PNG card renderer is implemented locally; its name alone does not indicate a hosted Neatpass API integration.
- PayPal checkout is disabled, with historical implementation archived. Do not activate or execute payments as part of this migration acceptance.
- HR directory and scheduling/notification tables are application features, not proof of a calendar provider integration. Test the actual stored behavior; do not promise external calendar invitations.

## Evidence to record

For each check: deployed build identity, test account identifier (private report), action, expected/actual outcome, HTTP status/error code, timestamp and pass/fail/pending. Use synthetic resumes and designated test recipients. Do not put credentials, signed URLs, reset links, customer PDFs or private contact details in shared reports. Separate configuration failures, inaccessible source assets and code regressions.

Outstanding input: deployed frontend/backend URL and confirmation of which build is deployed. After that, start with read-only health/configuration/network checks, then carry out agreed test-account actions. No successful provider acceptance is claimed by this checklist.
