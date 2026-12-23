# Frontend / API routing contract

The active frontend calls Express via apiUrl and VITE_API_BASE_URL. Configure this value at frontend build time for split hosting, including AWS. Use the backend origin without a trailing /api suffix. For same-origin hosting leave it empty and configure the ingress/CDN to forward /api/* to Express before the SPA fallback. Changing a runtime environment variable after compiling the static frontend does not update its embedded API origin.

Local Vite now defaults to port 5174, fails if occupied, and forwards /api to VITE_API_BASE_URL or http://localhost:4001. The custom middleware that directly called CRM, fetched arbitrary PDFs and returned a hardcoded AI introduction was removed. Development therefore exercises Express behavior. Local configured absolute frontend requests and the relative proxy both target the same backend.

PDF callers use /api/v1/public/pdf with the backend source allowlist. Private or expired upstream files remain denied; do not change bucket visibility to bypass that. Backend S3 region, bucket/prefix mapping, asset base URL, frontend CORS origin, secure cookie mode and trusted proxy settings must be configured for the actual AWS target. Use HTTPS in production. Split origins also require testing cookies in the chosen browser/domain setup.

The existing vercel.json and archived serverless handlers remain historical/current-host configuration and were not removed or deployed. They do not configure AWS. Some old persisted /proxy-* or /api/proxy-pdf references can still pass through legacy frontend helper branches; inventory and normalize production stored URLs during migration rather than claiming universal retirement of those references. New normal PDF requests use the backend.

No AWS ingress, DNS, credentials, production service or scheduler was changed. Verification of this contract locally does not replace an actual AWS deployment rehearsal.

## User-confirmed deployment origins

Backend: https://digital-resume-5d10.onrender.com
Frontend: https://digital-resume-bice.vercel.app

Prepared values (not applied to Render):

```dotenv
S3_ASSET_BASE_URL=https://digital-resume-5d10.onrender.com/api/v1/assets
CORS_ORIGIN=https://digital-resume-bice.vercel.app
AUTH_LOGIN_URL=https://digital-resume-bice.vercel.app/auth
AUTH_RESET_URL=https://digital-resume-bice.vercel.app/password
VITE_API_BASE_URL=https://digital-resume-5d10.onrender.com
```

Frontend/backend are cross-site on vercel.app/onrender.com: test cookie behavior/SameSite and browser third-party-cookie policies before claiming login acceptance. Confirm the deployed build identity separately; URLs alone do not establish deployment of the migration branch.

## Same-origin routing implementation

Production frontend builds now use relative /api/v1 URLs regardless of a stale VITE_API_BASE_URL. Vercel routes forward /api/v1/* to https://digital-resume-5d10.onrender.com/api/v1/* before filesystem/SPA handling. Existing legacy proxy paths are retained in the same routes array. Keep AUTH_COOKIE_SECURE=true and CORS_ORIGIN=https://digital-resume-bice.vercel.app. S3_ASSET_BASE_URL remains the HTTPS Render asset origin for public delivery. Deployment requires real browser verification of cookies, Origin/CSRF, session reload/logout, PDF and recording uploads (including proxy transfer limits), and signed downloads. Local build and auth tests do not establish Vercel proxy behavior.
