-- OPTIONAL, after 003 is committed and the two-table backend has been tested.
-- Stop old/new auth writers, take a backup, and review before committing.
-- No CASCADE: unexpected dependent objects stop this transaction.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
LOCK TABLE public.auth_users,public.auth_credentials,public.auth_login_emails,
    public.auth_action_tokens,public.auth_user_roles,public.auth_rate_limits IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM public.auth_credentials c LEFT JOIN public.auth_users u ON u.id=c.user_id
        WHERE u.id IS NULL OR u.password_hash IS NULL OR u.hash_algorithm IS NULL) THEN
        RAISE EXCEPTION 'Credentials have not been consolidated';
    END IF;
    IF EXISTS (SELECT 1 FROM public.auth_action_tokens WHERE consumed_at IS NULL AND expires_at>now()) THEN
        RAISE EXCEPTION 'Active old action tokens remain';
    END IF;
    IF EXISTS (SELECT 1 FROM public.auth_login_emails WHERE source<>'primary' AND login_enabled) THEN
        RAISE EXCEPTION 'Enabled aliases remain';
    END IF;
END $$;
DROP TABLE public.auth_credentials,public.auth_login_emails,public.auth_action_tokens,
    public.auth_user_roles,public.auth_rate_limits;
SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'auth_%';
-- Review; replace ONLY the final ROLLBACK with COMMIT when ready.
ROLLBACK;
