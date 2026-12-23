# Render migration environment — prepared, do not apply to old live build

Confirmed AWS destination: digitalresume-s3/us-east-2. RDS database postgres. Final backend/frontend origins are recorded below. Existing running Supabase application is unchanged; do not save environment changes that trigger a deployment before coordinated cutover.

## Server-only settings

```dotenv
NODE_ENV=production
AUTH_PROVIDER=custom
STORAGE_PROVIDER=s3
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<existing-server-only-Anthropic-key>
ANTHROPIC_WORKSPACE_ID=<existing-workspace-id>
ANTHROPIC_MODEL=<existing-primary-model-or-default>
ANTHROPIC_MAX_TOKENS=800
DATABASE_URL=postgresql://digital_resume_service:<url-encoded-runtime-password>@<rds-endpoint>:5432/postgres
DATABASE_SSL_MODE=verify-full
DATABASE_CA_CERT=<PEM contents of the current AWS RDS CA bundle>
CORS_ORIGIN=https://<actual-frontend-domain>
AUTH_COOKIE_SECURE=true
AUTH_LOGIN_URL=https://<actual-frontend-domain>/auth
AUTH_RESET_URL=https://<actual-frontend-domain>/password
S3_REGION=us-east-2
S3_BUCKET=digitalresume-s3
S3_FORCE_PATH_STYLE=false
S3_ASSET_BASE_URL=https://<actual-render-backend>/api/v1/assets
S3_ACCESS_KEY_ID=<designated-AWS-access-key>
S3_SECRET_ACCESS_KEY=<matching-AWS-secret>
```

PEM contents are not a file path. Store multiline certificate as a Render secret/env value or configure the application appropriately before using a secret file. The runtime role now has LOGIN and its credentials are saved privately in .migration-local/rds-runtime.env; its read access has been verified against RDS. Do not use the RDS master credentials for Render. Keep source Supabase service-role credentials only in migration tooling, not final runtime configuration.

Unset the local emulator S3_ENDPOINT, dummy credentials and unintended stale S3_SESSION_TOKEN. S3_BUCKET_MAPPING can stay unset for the six default prefixes. Review STORAGE_ALLOWED_SOURCE_ORIGINS for approved existing external assets rather than widening to arbitrary hosts. Review TRUSTED_PROXY_CIDRS against the actual hosting chain. Keep Render's PORT behavior appropriate to the service; do not hardcode local development4001 in production.

Copy/review existing provider settings server-side from DEPLOYED_INTEGRATION_CHECKLIST.md: Azure, Graph mail, CRM, parser and wallets. Do not replace absent providers with mock output. Ensure VITE_USE_MOCK_AI is not enabled for deployed real acceptance.

## Frontend build settings

VITE_AUTH_PROVIDER=custom. Use the implemented same-origin /api/v1 forwarding; production code ignores an absolute VITE_API_BASE_URL. No database password, AWS key or Supabase service key in VITE variables. Check secure cookie/SameSite behavior for the actual split domains.

## Connectivity and file delivery

RDS must accept the actual Render outbound network ranges or approved private path, with verified TLS. Allowing the Mac alone is not sufficient. Do not open5432to the whole Internet. S3 should remain private; give only backend/migration identities the reviewed operations. For browser cross-origin PDF/video fetches, configure exact frontend origins and required GET/HEAD/Range CORS behavior, then test signed URLs and private routes. Backend PDF proxy downloads server-side and does not need bucket CORS for that server request.

## Final order

Complete object transfer/reconciliation, RDS permission preparation, approved fresh source mapping/dump and one final restore, destination URL rewrite, service/functional checks and deployed provider verification. Enable new config/build together during the coordinated window. Keep old application paused after reference conversion. No environment variables or deployment were changed by preparing this document.

## User-confirmed deployment origins

Backend: https://digital-resume-5d10.onrender.com
Frontend: https://digital-resume-bice.vercel.app

Prepared values (not applied to Render):

```dotenv
S3_ASSET_BASE_URL=https://digital-resume-5d10.onrender.com/api/v1/assets
CORS_ORIGIN=https://digital-resume-bice.vercel.app
AUTH_LOGIN_URL=https://digital-resume-bice.vercel.app/auth
AUTH_RESET_URL=https://digital-resume-bice.vercel.app/password
```

Frontend/backend are cross-site on vercel.app/onrender.com: test cookie behavior/SameSite and browser third-party-cookie policies before claiming login acceptance. Confirm the deployed build identity separately; URLs alone do not establish deployment of the migration branch.

## Confirmed cookie deployment blocker

Current customAuth.routes cookie is SameSite=Lax. Direct credentialed calls from digital-resume-bice.vercel.app to digital-resume-5d10.onrender.com are cross-site, so this is not a production-ready direct split-origin cookie configuration. Preferred resolution is same-origin /api reverse proxy or shared-site custom frontend/API domains. SameSite=None;Secure alone is subject to third-party-cookie blocking and needs explicit CSRF/origin review. Do not merely deploy the absolute VITE_API_BASE_URL settings above and claim login works; those are candidate values until the cookie transport is chosen and tested.

## Same-origin routing implementation

Production frontend builds now use relative /api/v1 URLs regardless of a stale VITE_API_BASE_URL. Vercel routes forward /api/v1/* to https://digital-resume-5d10.onrender.com/api/v1/* before filesystem/SPA handling. Existing legacy proxy paths are retained in the same routes array. Keep AUTH_COOKIE_SECURE=true and CORS_ORIGIN=https://digital-resume-bice.vercel.app. S3_ASSET_BASE_URL remains the HTTPS Render asset origin for public delivery. Deployment requires real browser verification of cookies, Origin/CSRF, session reload/logout, PDF and recording uploads (including proxy transfer limits), and signed downloads. Local build and auth tests do not establish Vercel proxy behavior.

## Newer main-branch AI compatibility

The migration runtime defaults to Anthropic, preserving current main's model discovery, fallback and thinking compatibility. Keep the existing deployment's ANTHROPIC settings server-side. Azure remains available only when AI_PROVIDER=azure is intentionally selected. The existing Claude usage table is included in the restored archive. Supplemental sql/rds/003_claude_usage.sql grants restricted runtime access; verify-claude-usage.mts checks source/target fields before applying those permissions. Provider credentials and real AI requests remain part of deployed acceptance.
