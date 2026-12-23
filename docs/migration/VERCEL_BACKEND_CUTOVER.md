# Vercel backend cutover

Backend: https://digital-resume-backend.vercel.app
Frontend: https://digital-resume-bice.vercel.app

The frontend /api/v1 forwarding destination now points to the new backend in local configuration. No deployment or database update has been applied. Older migration notes referencing Render are historical until this cutover is completed.

Set server S3_ASSET_BASE_URL=https://digital-resume-backend.vercel.app/api/v1/assets, CORS_ORIGIN=https://digital-resume-bice.vercel.app and AUTH_COOKIE_SECURE=true. Keep verified RDS TLS/runtime credentials and existing server-only provider settings. Local settings remain localhost. Existing database asset URLs still reference Render and require an exact-prefix transactional migration after the destination is verified; do not rewrite unrelated CRM/S3 URLs.

Deployment needs a backend project root of backend and the actual Express entrypoint. Verify /health, /api/v1/auth/session and asset redirects on the deployed build. The current branch has not been deployed or merged.

Upload compatibility is a cutover blocker: existing multipart routes allow 10 MB PDFs and 50 MB recordings. Vercel Functions default to 4.5 MB request bodies; eligible projects can opt into a 20 MiB beta, still below the recording limit. Move larger uploads directly to S3 with server authorization, short-lived upload signatures and a verified finalize operation before reopening recording uploads. Preserve owner checks, validation, idempotency and atomic credit deduction. Review buffered PDF response limits too.

References: https://vercel.com/docs/functions/limitations and https://vercel.com/docs/frameworks/backend/express

## Direct-upload implementation checkpoint

The direct upload flow is now implemented and verified in a real browser against AWS with a 6 MB PDF and 50 MB recording. The upload table/runtime grants, CORS and private staging lifecycle are applied. See DIRECT_S3_UPLOADS.md for evidence and the staging/finalization transfer tradeoff. The earlier upload blocker above is resolved at code/local-AWS level; deployed Vercel acceptance remains pending. Backend API entrypoint/configuration now exist under backend/api/index.ts and backend/vercel.json. No deployment, URL rewrite or merge has been performed in this phase.
