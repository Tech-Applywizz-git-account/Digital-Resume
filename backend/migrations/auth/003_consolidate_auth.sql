-- EXISTING development seven-table setup only. Review results; default is ROLLBACK.
-- Run while custom-auth writes are stopped. Does not modify Supabase auth or business data.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
LOCK TABLE public.auth_users, public.auth_credentials, public.auth_login_emails,
    public.auth_action_tokens, public.auth_user_roles IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM public.auth_users u WHERE NOT EXISTS
        (SELECT 1 FROM public.auth_login_emails e WHERE e.user_id=u.id AND e.source='primary'
            AND e.email_normalized=u.email)) OR EXISTS
        (SELECT 1 FROM public.auth_users u JOIN public.auth_login_emails e ON e.user_id=u.id AND e.source='primary'
            WHERE e.email_normalized<>u.email OR (u.email_verified_at IS NOT NULL AND
            u.deleted_at IS NULL AND (u.disabled_until IS NULL OR u.disabled_until<=now())
            AND (u.status='active' OR (u.status='disabled' AND u.disabled_until<=now()))
            AND (NOT e.login_enabled OR e.verified_at IS NULL))) THEN
        RAISE EXCEPTION 'Primary login eligibility differs; review before consolidation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.auth_login_emails WHERE source<>'primary' AND login_enabled) THEN
        RAISE EXCEPTION 'Enabled aliases require explicit review before consolidation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.auth_action_tokens WHERE consumed_at IS NULL AND expires_at>now()) THEN
        RAISE EXCEPTION 'Wait for active legacy action tokens to expire before consolidation';
    END IF;
    IF EXISTS (SELECT 1 FROM public.auth_user_roles r JOIN public.auth_users u ON u.id=r.user_id
        WHERE r.role IN ('admin','super_admin') AND NOT EXISTS
        (SELECT 1 FROM public.crm_admins a WHERE lower(btrim(a.email))=u.email AND a.role=r.role)) THEN
        RAISE EXCEPTION 'Mapped admin roles disagree with existing crm_admins; review before proceeding';
    END IF;
END $$;
ALTER TABLE public.auth_users
    ADD COLUMN IF NOT EXISTS password_hash text,
    ADD COLUMN IF NOT EXISTS hash_algorithm text CHECK (hash_algorithm IN ('bcrypt','scrypt')),
    ADD COLUMN IF NOT EXISTS password_changed_at timestamptz,
    ADD COLUMN IF NOT EXISTS reset_token_hash text UNIQUE CHECK (reset_token_hash ~ '^[0-9a-f]{64}$'),
    ADD COLUMN IF NOT EXISTS reset_expires_at timestamptz;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM public.auth_users u JOIN public.auth_credentials c ON c.user_id=u.id
        WHERE u.password_hash IS NOT NULL AND (u.password_hash IS DISTINCT FROM c.password_hash
        OR u.hash_algorithm IS DISTINCT FROM c.hash_algorithm)) THEN
        RAISE EXCEPTION 'Credentials already differ: do not overwrite a newer password';
    END IF;
END $$;
UPDATE public.auth_users u SET password_hash=c.password_hash,hash_algorithm=c.hash_algorithm,
    password_changed_at=c.password_changed_at
FROM public.auth_credentials c WHERE u.id=c.user_id AND u.password_hash IS NULL;
ALTER TABLE public.auth_users ADD CONSTRAINT auth_users_password_pair
    CHECK ((password_hash IS NULL)=(hash_algorithm IS NULL));
ALTER TABLE public.auth_users ADD CONSTRAINT auth_users_reset_pair
    CHECK ((reset_token_hash IS NULL)=(reset_expires_at IS NULL));
SELECT count(*) AS users,count(password_hash) AS passwords FROM public.auth_users;
-- Company emails stay in existing business tables. Report only; no copies or merges.
-- Ambiguous aliases fail that login, not the entire account mapping.
CREATE TEMP TABLE auth_company_candidates(email text,primary_email text,linked_id uuid) ON COMMIT DROP;
DO $$ BEGIN
    IF to_regclass('public.users') IS NOT NULL THEN
        EXECUTE $query$INSERT INTO auth_company_candidates SELECT lower(btrim(company_email)),lower(btrim(email)),id
            FROM public.users WHERE nullif(btrim(company_email),'') IS NOT NULL$query$;
    END IF;
    IF to_regclass('public.digital_resume_by_crm') IS NOT NULL THEN
        EXECUTE $query$INSERT INTO auth_company_candidates SELECT lower(btrim(company_application_email)),lower(btrim(email)),user_id
            FROM public.digital_resume_by_crm WHERE nullif(btrim(company_application_email),'') IS NOT NULL$query$;
    END IF;
END $$;
WITH aliases AS (
    SELECT c.email, count(DISTINCT u.id) AS owners,
        bool_or(u.id IS NULL OR (c.linked_id IS NOT NULL AND c.linked_id<>u.id)) AS inconsistent
    FROM auth_company_candidates c LEFT JOIN public.auth_users u ON u.email=c.primary_email GROUP BY c.email
), classified AS (
    SELECT CASE WHEN p.id IS NOT NULL THEN 'primary_account_takes_precedence'
        WHEN a.inconsistent OR a.owners<>1 THEN 'company_login_needs_ownership_review'
        ELSE 'company_login_resolves_to_one_account' END AS result
    FROM aliases a LEFT JOIN public.auth_users p ON p.email=a.email
)
SELECT result,count(*) AS company_emails FROM classified GROUP BY result ORDER BY result;

-- Old tables remain until code/tests are verified. Replace ONLY this final ROLLBACK with COMMIT to apply.
ROLLBACK;
