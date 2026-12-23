-- COORDINATED CUTOVER ONLY, after onboarding/business writes use custom auth.
-- Do not commit while legacy Supabase account creation is still active.
-- Dev dry run: whole file, final ROLLBACK unchanged. No source auth tables are dropped.
BEGIN;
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
ROLLBACK;
