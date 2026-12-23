# AWS target setup — pending account/region decision

No AWS resources were created or modified. The current Mac has no aws/terraform executable found on PATH and no ~/.aws/config/default region. No credentials were read or requested in chat. Resource names below are placeholders, not existing resources or cost estimates.

## Inputs before provisioning

- Confirm AWS account/profile, region, whether this is an isolated rehearsal target or final production, and allowed spend.
- Inventory existing VPC/subnets/security groups, RDS, S3 and hosting before creating duplicates.
- Choose backend hosting and frontend domain/origin. API runs Node22 on Express; requires PostgreSQL connectivity and outbound access to configured providers. No specific hosting service has been selected.
- Choose RDS instance/storage/availability/backup retention using actual production size and workload. Do not assume Supabase Micro is equivalent to an arbitrary RDS class. Review costs before resource creation.
- Establish AWS SSO/profile locally or use the team's approved access method. Never post secret keys/passwords. After CLI setup verify sts get-caller-identity and the selected region before any mutation.

## RDS rehearsal target

Use PostgreSQL17 compatible with the rehearsed source schema, subject to availability in the chosen region. Create an isolated target, not an overwrite of an existing database. Enable storage encryption and automated backups; production deletion protection and availability choices must be explicit. Prefer private networking: backend security group to database5432, approved VPN/SSM/bastion path for migration. No broad Internet ingress to PostgreSQL. A private endpoint needs a migration connectivity path before restore.

Download the AWS RDS CA bundle; configure DATABASE_URL, DATABASE_SSL_MODE=verify-full and DATABASE_CA_CERT through server secrets. The source backup's optional require-mode workflow is not production runtime TLS configuration.

Provision separate migration/owner and backend runtime roles. Local rehearsal used superuser/placeholder roles; review SECURITY DEFINER owners, table/sequence/function access, RLS and default privileges. Determine narrow privileges for required operations and verify real login/transactions using the runtime role. Never run the deployed app with the RDS master account.

Restore the converted, reviewed public schema/data, omitting only redundant CREATE SCHEMA public as rehearsed. Do not restore Supabase auth/storage/platform extensions or cluster roles blindly. Validate required supported extensions individually. The existing local export is a dated rehearsal artifact; final migration requires fresh-source drift checks and data/delta strategy.

## S3 rehearsal target

Create private bucket(s) with Block Public Access and encryption. One bucket with the six logical prefixes is supported: resumes, recordings, CRM_users_resumes, CRM_users_recordings, wallet-cards and career-identity-submissions. Private CI prefix must not overlap public-delivery prefixes. Confirm whether separate buckets are required by the team.

Grant backend IAM role only required S3 operations on configured prefixes (upload/read/delete and any explicitly required discovery); use a separate bounded migration identity for object copy/inventory. Do not grant public bucket access or embed credentials in frontend. Default AWS credential provider chain is supported. Configure lifecycle/versioning/retention intentionally; do not automatically delete production objects.

Set S3_REGION, S3_BUCKET or S3_BUCKET_MAPPING, S3_ASSET_BASE_URL=https://<backend>/api/v1/assets. AWS endpoint normally stays unset and S3_FORCE_PATH_STYLE=false. Restrict any browser CORS rules to actual frontend origins and required methods/headers; verify PDF access/HEAD and video Range. Persist stable API asset URLs, not expiring signed URLs.

## Hosting and secrets

Frontend VITE_API_BASE_URL is compiled at build time. Configure actual HTTPS API origin or same-origin /api forwarding before SPA fallback. Backend needs NODE_ENV=production, AUTH_PROVIDER=custom, STORAGE_PROVIDER=s3, database config, exact CORS origins, secure cookies, trusted proxy ranges and correctly deployed auth login/reset URLs. Validate cookie behavior across the chosen domains. Source allowlist must include only approved existing/migrated asset origins.

Store provider secrets server-side: Azure AI, Graph mail, CRM, parser and wallet config from DEPLOYED_INTEGRATION_CHECKLIST.md. Configure the CRM worker separately only after agreeing source contract and job policy. The read-only worker cannot silently replace auto-provisioning jobs. Do not copy old inline scheduler tokens or secrets into deployment files.

## Acceptance sequence

1. Verify account/region/resource identities and access paths.
2. Restore the rehearsal dataset and compare all table counts, auth identity/hash pairs, restrictions, admin membership, foreign keys and credit totals.
3. Test runtime-role reads/writes and actual RDS TLS before deploying the app.
4. Upload synthetic S3 files, verify private access/signing/ranges and stable references; clean up designated test fixtures.
5. Deploy isolated migration build and run functional and external-integration checklist. Old production site is baseline only.
6. Rehearse source object copy/rewrite using approved production-source access; local dev data is never promoted.
7. Review final cutover, fresh backups, write freeze, source drift, schedules and recovery plan. Open target writes only after acceptance.

No successful AWS connection, restore, IAM validation, provider acceptance or deployment is claimed by this document.

References: [AWS RDS PostgreSQL TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html), [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html).
