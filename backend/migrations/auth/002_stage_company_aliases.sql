-- HISTORICAL seven-table design. Do not use for new installs; see schema.sql and IMPLEMENTATION_PLAN.md.
-- MANUAL DEV DRY RUN. The final ROLLBACK saves nothing.
-- After review, replace ONLY the final ROLLBACK with COMMIT to stage disabled aliases.
-- This does not verify mailbox ownership, enable login, reset passwords, or change credits.
-- Recovery remains addressed to the user's primary email, not a staged alias.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

-- Stable ownership snapshot and no concurrent login-email reassignment during staging.
LOCK TABLE public.users, public.digital_resume_by_crm, public.auth_users IN SHARE MODE;
LOCK TABLE public.auth_login_emails IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE dr_auth_alias_review ON COMMIT DROP AS
WITH candidates AS (
    SELECT id AS user_id, lower(btrim(email)) AS source_primary_email,
        lower(btrim(company_email)) AS alias_email
    FROM public.users
    WHERE nullif(btrim(company_email),'') IS NOT NULL
    UNION ALL
    SELECT user_id, lower(btrim(email)), lower(btrim(company_application_email))
    FROM public.digital_resume_by_crm
    WHERE nullif(btrim(company_application_email),'') IS NOT NULL
), grouped AS (
    SELECT c.alias_email,
        min(c.user_id::text)::uuid AS user_id,
        min(u.email) AS mapped_primary_email,
        count(DISTINCT c.user_id) AS owner_count,
        bool_or(u.id IS NULL OR c.source_primary_email IS DISTINCT FROM u.email) AS uncertain_owner
    FROM candidates c
    LEFT JOIN public.auth_users u ON u.id=c.user_id
    GROUP BY c.alias_email
)
SELECT g.alias_email,g.user_id,
    CASE
        WHEN length(g.alias_email)>254 OR g.alias_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
            THEN 'invalid_email'
        WHEN g.uncertain_owner OR g.owner_count<>1 THEN 'ownership_review_required'
        WHEN e.user_id IS NOT NULL AND e.user_id<>g.user_id THEN 'existing_login_collision'
        WHEN g.alias_email=g.mapped_primary_email THEN 'already_primary'
        WHEN e.user_id IS NOT NULL THEN 'already_mapped'
        ELSE 'stage_disabled'
    END AS decision
FROM grouped g
LEFT JOIN public.auth_login_emails e ON e.email_normalized=g.alias_email;

INSERT INTO public.auth_login_emails(email_normalized,user_id,source,verified_at,login_enabled)
SELECT alias_email,user_id,'legacy_company_alias_staged',NULL,false
FROM pg_temp.dr_auth_alias_review
WHERE decision='stage_disabled';

-- Counts only; no identifying emails, password hashes or tokens are returned.
SELECT decision,count(*) AS alias_emails
FROM pg_temp.dr_auth_alias_review
GROUP BY decision ORDER BY decision;

SELECT source,login_enabled,count(*) AS login_email_rows
FROM public.auth_login_emails
GROUP BY source,login_enabled ORDER BY source,login_enabled;

DO $report$
DECLARE staged_count integer;
BEGIN
    SELECT count(*) INTO staged_count FROM pg_temp.dr_auth_alias_review WHERE decision='stage_disabled';
    RAISE NOTICE 'Company aliases staged in this transaction: %. All remain disabled; no mailbox verification was inferred.',staged_count;
END;
$report$;

-- Keep this for the first run. Change to COMMIT only after reviewing the dry run.
ROLLBACK;
