-- DEVELOPMENT ONLY: coordinated auth/data cutover. Run only with writers stopped.
-- Generated from 005-011; never run on production without a separately reviewed runbook.
-- Defaults to ROLLBACK. Inspect final checks before any deliberate COMMIT.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';


-- SOURCE: 005_repoint_auth_references.sql
-- SHA256: b639f96b5398abaac3d40bae52161a558b80c2a4029504f00cda89ed35c55958
-- COORDINATED CUTOVER ONLY, after onboarding/business writes use custom auth.
-- Do not commit while legacy Supabase account creation is still active.
-- Dev dry run: whole file, final ROLLBACK unchanged. No source auth tables are dropped.

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
SET LOCAL search_path=pg_catalog,public;
DO $migration$
DECLARE fk record; definition text;
BEGIN
    IF EXISTS (SELECT 1 FROM auth.users old LEFT JOIN public.auth_users target ON target.id=old.id WHERE target.id IS NULL) THEN
        RAISE EXCEPTION 'Unmapped Supabase UUIDs remain; finish mapping before repointing references';
    END IF;
    FOR fk IN SELECT c.oid,c.conrelid::regclass AS source_table,c.conname
        FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace
        WHERE c.contype='f' AND c.confrelid='auth.users'::regclass AND n.nspname='public'
        ORDER BY c.conrelid,c.conname
    LOOP
        definition=pg_get_constraintdef(fk.oid);
        definition=replace(definition,'REFERENCES auth.users(', 'REFERENCES public.auth_users(');
        IF definition=pg_get_constraintdef(fk.oid) THEN RAISE EXCEPTION 'Unexpected FK format; review constraint %',fk.conname; END IF;
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',fk.source_table,fk.conname);
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',fk.source_table,fk.conname,definition);
    END LOOP;
END;
$migration$;
-- Preserve the existing trigger binding/signature and lookup behavior. Identity
-- comes from the new account table; this does not create users or grant credits.
CREATE OR REPLACE FUNCTION public.set_user_id_from_auth()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,public
AS $function$
BEGIN
    SELECT id INTO NEW.user_id FROM public.auth_users
    WHERE email=lower(btrim(NEW.email)) LIMIT 1;
    RETURN NEW;
END;
$function$;
SELECT count(*) AS remaining_public_foreign_keys_to_supabase_auth FROM pg_constraint
WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace;
-- Expected zero. Other auth.uid()/auth.role() dependencies are handled by 006.


-- SOURCE: 006_replace_supabase_session_checks.sql
-- SHA256: 65a9bbc5edda0d336132935849d2da613b35561beb8253c8b3cea13b04347183
-- COORDINATED CUTOVER ONLY. Backend business queries must use withAuthSession().
-- Do not commit while browser/PostgREST calls still depend on Supabase JWTs.
-- Preserve policy roles/commands and function business logic; no blanket RLS disable.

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


-- SOURCE: 007_auth_account_provisioning.sql
-- SHA256: 8b67e776b4b8a1d5da51e431197bfb81a38051ed411b1fa33e9a74c87043ffc7
-- COORDINATED CUTOVER, after 005/006 and existing business data are restored.
-- Reproduce auth.users' existing public.users insert side effect on the new table.
-- No profiles, payments or credits are created here. Defaults to ROLLBACK.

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


-- SOURCE: 008_existing_profile_fields.sql
-- SHA256: a265b9f4583879de9f94e6c2b4d400451d3dc55356b277bbfb6ab4a2e0ec3f54
-- Existing Profile UI fields, absent from the inspected dev clone. No new feature/table.
-- Review with the data-migration owner; apply during coordinated dev cutover.

SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS phone text,
    ADD COLUMN IF NOT EXISTS location text,
    ADD COLUMN IF NOT EXISTS job_title text,
    ADD COLUMN IF NOT EXISTS company text,
    ADD COLUMN IF NOT EXISTS bio text;


-- SOURCE: 009_atomic_recording_credits.sql
-- SHA256: 83a4e6f8d27d43102c24eefb8c32f2697a7f1fdc6d37319633c2db2e44150eca
-- Coordinated custom recording cutover. Dry-run by default; do not commit yet.
-- Existing INSERT triggers remain the sole credit writer. Updates/replacements are free.

DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM (VALUES ('public.recordings'::regclass),('public.crm_recordings'::regclass)) AS tables(id)
  WHERE (SELECT count(*) FROM pg_trigger WHERE tgrelid=tables.id
   AND tgfoid='public.consume_credit_on_recording()'::regprocedure AND NOT tgisinternal AND tgtype=7 AND tgenabled IN ('O','A')) <> 1) THEN
  RAISE EXCEPTION 'Expected one enabled BEFORE INSERT credit trigger on each recording table';
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.consume_credit_on_recording()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $function$
DECLARE
 v_user_id uuid;
 v_credits integer;
BEGIN
 IF TG_TABLE_SCHEMA <> 'public' OR TG_OP <> 'INSERT' THEN
  RAISE EXCEPTION 'Unsupported recording credit trigger';
 END IF;
 IF TG_TABLE_NAME = 'crm_recordings' THEN
  v_user_id := NEW.user_id;
  IF v_user_id IS NULL OR NEW.email IS NULL THEN
   RAISE EXCEPTION 'Recording account link is missing';
  END IF;
  IF NEW.job_request_id IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM public.crm_job_requests j WHERE j.id=NEW.job_request_id
    AND (j.user_id=v_user_id OR (j.user_id IS NULL AND lower(btrim(j.email))=lower(btrim(NEW.email))))
  ) THEN RAISE EXCEPTION 'Recording job ownership is inconsistent'; END IF;
  -- Same profile -> CRM lock order as manual admin balance changes and profile sync.
  PERFORM id FROM public.profiles WHERE id=v_user_id FOR UPDATE;
  IF (SELECT count(*) FROM public.digital_resume_by_crm WHERE user_id=v_user_id) <> 1
    OR (SELECT count(*) FROM public.digital_resume_by_crm WHERE lower(btrim(email))=lower(btrim(NEW.email))) <> 1 THEN
   RAISE EXCEPTION 'Ambiguous recording CRM account';
  END IF;
  UPDATE public.digital_resume_by_crm SET credits_remaining=credits_remaining-1,last_sync_at=now()
   WHERE user_id=v_user_id AND email=NEW.email AND credits_remaining>0 RETURNING credits_remaining INTO v_credits;
 ELSIF TG_TABLE_NAME = 'recordings' THEN
  SELECT user_id INTO v_user_id FROM public.job_requests WHERE id=NEW.job_request_id;
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Recording job owner is missing'; END IF;
  UPDATE public.profiles SET credits_remaining=credits_remaining-1,updated_at=now()
   WHERE id=v_user_id AND credits_remaining>0 RETURNING credits_remaining INTO v_credits;
 ELSE
  RAISE EXCEPTION 'Unsupported recording table';
 END IF;
 IF v_credits IS NULL THEN
  RAISE EXCEPTION 'Insufficient recording credits' USING ERRCODE='P0001',DETAIL='RECORDING_CREDITS_REQUIRED';
 END IF;
 RETURN NEW;
END;
$function$;
COMMENT ON FUNCTION public.consume_credit_on_recording() IS 'digital-resume:atomic-recording-credits:v1';


-- SOURCE: 010_script_regeneration.sql
-- SHA256: 07f9332e2a3fcb67625fa3ecb4b79b32ded3c1e3c650ce56e2ef533541d14ce3
-- Fields already read/written by Step2 in the original application.
-- Dry-run only; coordinate commit with the application cutover.

ALTER TABLE public.job_requests ADD COLUMN IF NOT EXISTS regenerate_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.crm_job_requests ADD COLUMN IF NOT EXISTS regenerate_count integer NOT NULL DEFAULT 0;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
   AND table_name IN ('job_requests','crm_job_requests') AND column_name='regenerate_count'
   AND data_type NOT IN ('smallint','integer','bigint')) THEN
  RAISE EXCEPTION 'Existing regenerate_count type needs review; no automatic conversion';
 END IF;
END $$;


-- SOURCE: 011_crm_email_update_cascade.sql
-- SHA256: ca82d9f42f852a99b68f9cafbcbebea0b231edd6c881c87f6b104b1c35765203
-- Email correction must move email-keyed CRM child rows atomically. Dry-run only.

SET LOCAL lock_timeout='5s';
DO $$
DECLARE item record; definition text; email_att smallint;
BEGIN
 SELECT attnum INTO email_att FROM pg_attribute WHERE attrelid='public.digital_resume_by_crm'::regclass AND attname='email' AND NOT attisdropped;
 FOR item IN SELECT oid,conrelid,conname,confkey,confupdtype FROM pg_constraint WHERE contype='f' AND confrelid='public.digital_resume_by_crm'::regclass LOOP
  IF item.confkey<>ARRAY[email_att]::smallint[] THEN RAISE EXCEPTION 'Unexpected CRM foreign key; review before email correction'; END IF;
  IF item.confupdtype='c' THEN CONTINUE; END IF;
  definition:=pg_get_constraintdef(item.oid);
  definition:=regexp_replace(definition,' ON UPDATE (NO ACTION|RESTRICT|SET NULL|SET DEFAULT)','','g');
  definition:=regexp_replace(definition,'(REFERENCES [^(]+\([^)]*\))','\1 ON UPDATE CASCADE');
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.conrelid::regclass,item.conname);
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',item.conrelid::regclass,item.conname,definition);
 END LOOP;
END $$;


-- Acceptance assertions: abort the entire transaction on any mismatch.
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace) THEN
  RAISE EXCEPTION 'Public foreign keys still reference Supabase auth';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.prokind IN ('f','p') AND (p.prosrc ~ 'auth[.]' OR p.prosrc ~ 'request[.]jwt'))
 OR EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND (coalesce(qual,'') ~ 'auth[.]|request[.]jwt' OR coalesce(with_check,'') ~ 'auth[.]|request[.]jwt')) THEN
  RAISE EXCEPTION 'Supabase auth-dependent functions/policies remain';
 END IF;
 IF obj_description('public.consume_credit_on_recording()'::regprocedure,'pg_proc') IS DISTINCT FROM 'digital-resume:atomic-recording-credits:v1' THEN
  RAISE EXCEPTION 'Atomic recording credit function is not installed';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.auth_users'::regclass AND tgname='on_custom_auth_user_created_users_table' AND tgenabled IN ('O','A')) THEN
  RAISE EXCEPTION 'Custom account provisioning trigger is missing';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='public.digital_resume_by_crm'::regclass AND confupdtype<>'c') THEN
  RAISE EXCEPTION 'CRM email cascade setup is incomplete';
 END IF;
END;
$verify$;
SELECT count(*) AS users, count(password_hash) AS passwords FROM public.auth_users;
SELECT 'All cutover assertions passed; transaction is about to ROLLBACK by default' AS result;
ROLLBACK;
