-- COORDINATED CUTOVER ONLY. Backend business queries must use withAuthSession().
-- Do not commit while browser/PostgREST calls still depend on Supabase JWTs.
-- Preserve policy roles/commands and function business logic; no blanket RLS disable.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog,public;
CREATE OR REPLACE FUNCTION public.current_auth_user_id()
RETURNS uuid LANGUAGE sql SECURITY DEFINER
SET search_path=pg_catalog
AS $function$
    SELECT u.id FROM public.auth_sessions s JOIN public.auth_users u ON u.id=s.user_id
    WHERE s.token_hash=nullif(current_setting('app.session_token_hash',true),'')
        AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.idle_expires_at>clock_timestamp()
        AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
        AND (u.disabled_until IS NULL OR u.disabled_until<=clock_timestamp())
        AND (u.status='active' OR (u.status='disabled' AND u.disabled_until IS NOT NULL AND u.disabled_until<=clock_timestamp()))
    LIMIT 1;
$function$;
CREATE OR REPLACE FUNCTION public.current_auth_role()
RETURNS text LANGUAGE sql SECURITY INVOKER
SET search_path=pg_catalog
AS $function$
    -- Service access requires the actual dedicated PostgreSQL worker role.
    -- No request header, supplied user ID or supplied role establishes authority.
    SELECT CASE WHEN current_user='digital_resume_service' THEN 'service_role'
        WHEN public.current_auth_user_id() IS NOT NULL THEN 'authenticated' ELSE 'anon' END;
$function$;
DO $migration$
DECLARE item record; definition text; using_expression text; check_expression text;
BEGIN
    FOR item IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.prokind='f' AND p.prosrc ~ 'auth[.](uid|role)[[:space:]]*[(]'
    LOOP
        definition=pg_get_functiondef(item.oid);
        definition=regexp_replace(definition,'auth[.]uid[[:space:]]*[(][[:space:]]*[)]','public.current_auth_user_id()','g');
        definition=regexp_replace(definition,'auth[.]role[[:space:]]*[(][[:space:]]*[)]','public.current_auth_role()','g');
        EXECUTE definition;
    END LOOP;
    FOR item IN SELECT * FROM pg_policies WHERE schemaname='public'
        AND (coalesce(qual,'') ~ 'auth[.](uid|role)[[:space:]]*[(]' OR coalesce(with_check,'') ~ 'auth[.](uid|role)[[:space:]]*[(]')
    LOOP
        using_expression=regexp_replace(item.qual,'auth[.]uid[[:space:]]*[(][[:space:]]*[)]','public.current_auth_user_id()','g');
        using_expression=regexp_replace(using_expression,'auth[.]role[[:space:]]*[(][[:space:]]*[)]','public.current_auth_role()','g');
        check_expression=regexp_replace(item.with_check,'auth[.]uid[[:space:]]*[(][[:space:]]*[)]','public.current_auth_user_id()','g');
        check_expression=regexp_replace(check_expression,'auth[.]role[[:space:]]*[(][[:space:]]*[)]','public.current_auth_role()','g');
        EXECUTE format('ALTER POLICY %I ON %I.%I%s%s',item.policyname,item.schemaname,item.tablename,
            CASE WHEN using_expression IS NULL THEN '' ELSE ' USING ('||using_expression||')' END,
            CASE WHEN check_expression IS NULL THEN '' ELSE ' WITH CHECK ('||check_expression||')' END);
    END LOOP;
    IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.prokind IN ('f','p') AND (p.prosrc ~ 'auth[.]' OR p.prosrc ~ 'request[.]jwt'))
        OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND
            (coalesce(qual,'') ~ 'auth[.]|request[.]jwt' OR coalesce(with_check,'') ~ 'auth[.]|request[.]jwt')) THEN
        RAISE EXCEPTION 'Unconverted auth dependencies remain; inspect before cutover (apply 005 before 006)';
    END IF;
END;
$migration$;
-- Existing policy TO roles/grants must also be provisioned/reviewed on RDS.
-- digital_resume_service is a dedicated least-privilege DB role, not a Supabase key.
ROLLBACK;
