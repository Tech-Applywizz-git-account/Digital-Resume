# Supabase runtime retirement — 17 December 2026

The active frontend and Express backend now require custom auth, direct PostgreSQL and S3. Both package manifests and lockfiles no longer install Supabase packages. The dependency boundary tests check active source imports, direct edge invocation strings and both lockfiles. Backend builds clear generated output first so deleted modules cannot survive in dist.

Original implementations are preserved under `legacy-reference/supabase-runtime-2026-12-17/` as `.reference` snapshots, outside compilation. Its manifest records source paths, original hashes and whether secret redaction changed a snapshot. Dormant PayPal implementations remain in the archived SignupPage and Billing snapshots. Retired provider tests are archived alongside their sources; active custom-auth/application tests remain. The old FinalResult temporary source is archived too.

The original Deno source folders `supabase/functions/` and `supabase-functions/` remain historical references. Do not deploy them as part of the new runtime or copy their historical credentials. Previously exposed credentials require rotation before production cutover. Archives are references, not fallback services.

Legacy serverless auth/AI/resume endpoints return 410; the frontend uses the Express API. The old GitHub CRM workflow has no schedule or HTTP invocation in this checkout. This does not disable a workflow already deployed from another branch or any external/database scheduler. The replacement CRM worker is read-only reconciliation, preserving manual onboarding; real source configuration and scheduling remain pending.

The Render template now declares custom auth, database and S3 settings. It has not been deployed; actual AWS deployment, IAM roles, TLS, origins, mail/provider secrets and scheduling must be configured for the chosen target. On AWS use the SDK credential provider chain with an IAM role rather than setting long-lived S3 access keys.

Existing stored Supabase URLs are intentionally unchanged. Runtime SDK independence does not make those objects independent of Supabase. Production source inventory, copying objects, rewriting database references, checking private access and validating existing links remain required before shutdown. Dev data is disposable and will not be promoted.

Remaining acceptance includes real recovery email, external CRM/provider integrations, camera/codecs and wallet credentials, plus AWS IAM/CORS/TLS and production data reconciliation. Local emulator testing does not establish those results. No production mutation, deployment, commit or push was performed.
