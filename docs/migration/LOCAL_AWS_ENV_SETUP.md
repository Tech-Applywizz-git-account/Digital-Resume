# Run the app locally with production AWS

The ignored root .env and backend/.env are configured locally. Credentials are not committed. The previous values are backed up privately under .migration-local/local-env-backup-*.

Open http://localhost:5174/auth. Use localhost consistently for the browser origin and cookies. The backend runs on http://localhost:4001 and the Vite /api proxy forwards to it.

Local backend settings: NODE_ENV=development, PORT=4001, AUTH_PROVIDER=custom, STORAGE_PROVIDER=s3, DATABASE_URL using digital_resume_service against AWS RDS postgres, DATABASE_SSL_MODE=verify-full, DATABASE_CA_CERT with PEM contents, S3_REGION=us-east-2 and S3_BUCKET=digitalresume-s3. Local S3 emulator settings have been removed. CORS_ORIGIN=http://localhost:5174, AUTH_COOKIE_SECURE=false, AUTH_LOGIN_URL=http://localhost:5174/auth, AUTH_RESET_URL=http://localhost:5174/password and S3_ASSET_BASE_URL=http://localhost:4001/api/v1/assets.

S3_ASSET_SOURCE_BASE_URL=https://digital-resume-5d10.onrender.com/api/v1/assets enables development-only response/PDF URL mapping for migrated records. This mapping never changes stored database URLs and is disabled in production. Historical Supabase links are not silently repaired. A sampled non-PDF CRM reference was correctly rejected by the PDF route; a PDF reference passed.

Frontend settings: VITE_AUTH_PROVIDER=custom and an empty VITE_API_BASE_URL use the same-origin Vite proxy. Supabase variables and server secrets under VITE_ names were removed. Existing Microsoft Graph settings were copied to server-only TENANT_ID, CLIENT_ID, CLIENT_SECRET and SENDER_EMAIL; their live delivery is not yet verified. Wallet credentials were preserved.

## Complete AI configuration

Add the existing production Anthropic credentials to backend/.env only:

```dotenv
ANTHROPIC_API_KEY=<existing-server-key>
ANTHROPIC_WORKSPACE_ID=<existing-workspace-id>
```

Keep AI_PROVIDER=anthropic. Copy ANTHROPIC_MODEL from the deployment if explicitly configured there; otherwise current main's default is preserved. Do not put these secrets in root .env with a VITE_ prefix or in chat. Restart the backend after changing .env; tsx watch may not reload environment-file changes.

## Starting again

Terminal 1, repository root:

```bash
cd backend
npm run dev
```

Terminal 2, repository root:

```bash
npm run dev -- --host 127.0.0.1
```

If these ports are already running, use the existing servers instead of launching duplicates.

## Manual checks and deployment order

This local instance writes to production AWS. Use a designated test account for profile edits/uploads. Check sign-in, reload/logout, profile, existing PDF/video, resume/recording workflow and admin pages. AI requires the server credentials above. Do not create real customers or trigger recovery/credential mail merely to test navigation.

After local acceptance, commit/push the development-only mapping changes and open the development-main to main PR. Coordinate environment changes and merge/deploy while maintenance remains active; do not switch the old Supabase build to the new environment. Use RENDER_AWS_ENVIRONMENT_CHECKLIST.md and FINAL_DEPLOYMENT_HANDOVER.md. Render uses NODE_ENV=production, AUTH_COOKIE_SECURE=true and the real frontend URLs; omit S3_ASSET_SOURCE_BASE_URL. Private deployment files .migration-local/render-aws.env and vercel-aws.env are prepared, but platform values remain unchanged. Preserve existing server-side Anthropic/mail/parser/CRM/wallet settings. Configure S3 CORS for the deployed frontend and verify real proxy/cookie/upload limits and external integrations before reopening access.

## Verification of the saved environment

Both builds and 245 tests across 56 files passed. Read-only checks returned frontend/API health 200, unauthenticated proxy session 401, migrated PDF 200, recording range 206 and a public-resume response with local asset URLs. `backend/scripts/verify-saved-local-env.mts --saved-aws-local` passed actual company-email browser sign-in, cookie reload and profile UI; the temporary account was removed and counts returned to 2,165 users and zero sessions. Local-only mapping changes remain uncommitted pending manual acceptance.
