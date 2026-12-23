-- COORDINATED CUTOVER, after 005/006 and existing business data are restored.
-- Reproduce auth.users' existing public.users insert side effect on the new table.
-- No profiles, payments or credits are created here. Defaults to ROLLBACK.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.handle_custom_auth_user_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $function$
BEGIN
    INSERT INTO public.users(id,email,tier,created_at,last_login)
    VALUES(NEW.id,NEW.email,'digital_resume',now(),NULL)
    ON CONFLICT(id) DO NOTHING;
    RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.handle_custom_auth_user_created() FROM PUBLIC;
DROP TRIGGER IF EXISTS on_custom_auth_user_created_users_table ON public.auth_users;
CREATE TRIGGER on_custom_auth_user_created_users_table AFTER INSERT ON public.auth_users
FOR EACH ROW EXECUTE FUNCTION public.handle_custom_auth_user_created();
ROLLBACK;
