-- TARGET ONLY, before final restore. Never run on source Supabase.
-- Draft until runtime-role rehearsal passes. No LOGIN/password enabled here.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $roles$
DECLARE name text;
BEGIN
 IF to_regclass('auth.users') IS NOT NULL OR to_regclass('public.auth_users') IS NOT NULL THEN
  RAISE EXCEPTION 'Expected empty target before final restore';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='public') THEN RAISE EXCEPTION 'Target contains application tables'; END IF;
 FOREACH name IN ARRAY ARRAY['digital_resume_owner','digital_resume_service','anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=name) THEN
   IF name IN ('digital_resume_owner','digital_resume_service') OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=name AND (rolcanlogin OR rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls)) THEN RAISE EXCEPTION 'Role already exists/unsafe: %, inspect before applying',name; END IF;
   CONTINUE;
  END IF;
  EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT',name);
 END LOOP;
 EXECUTE format('GRANT digital_resume_owner TO %I WITH ADMIN OPTION',current_user);
 EXECUTE format('GRANT CONNECT ON DATABASE %I TO digital_resume_owner,digital_resume_service',current_database());
END;
$roles$;
ALTER SCHEMA public OWNER TO digital_resume_owner;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO digital_resume_service;
COMMIT;
