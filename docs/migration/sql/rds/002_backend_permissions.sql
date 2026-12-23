-- TARGET ONLY, after restore under digital_resume_owner; never source Supabase.
-- Trusted server credential: per-user authorization remains in backend services.
-- Dedicated role is NOT owner/superuser/BYPASSRLS and gets no DDL/role administration.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $grants$
DECLARE item record; rel regclass; seq record; f record;
BEGIN
 IF to_regclass('auth.users') IS NOT NULL THEN RAISE EXCEPTION 'Supabase source schema detected'; END IF;
 IF to_regclass('public.auth_users') IS NULL THEN RAISE EXCEPTION 'Restore converted public tables first'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='digital_resume_service' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN RAISE EXCEPTION 'Unsafe runtime role flags'; END IF;
 IF pg_has_role('digital_resume_service','digital_resume_owner','MEMBER') THEN RAISE EXCEPTION 'Runtime must not inherit owner'; END IF;
 FOR item IN SELECT * FROM (VALUES
 ('auth_users','SELECT,INSERT,UPDATE'),('auth_sessions','SELECT,INSERT,UPDATE'),
 ('users','SELECT,INSERT,UPDATE'),('profiles','SELECT,INSERT,UPDATE'),
 ('crm_admins','SELECT,INSERT,UPDATE'),('digital_resume_by_crm','SELECT,INSERT,UPDATE'),
 ('crm_dashboard_stats','SELECT,INSERT,UPDATE'),('crm_job_requests','SELECT,INSERT,UPDATE'),
 ('crm_recordings','SELECT,INSERT,UPDATE'),('crm_resumes','SELECT,INSERT,UPDATE'),
 ('job_requests','SELECT,INSERT,UPDATE'),('recordings','SELECT,INSERT,UPDATE'),
 ('portfolio_settings','SELECT,INSERT,UPDATE'),('azure_token_usage','SELECT,INSERT,UPDATE'),
 ('resume_sessions','SELECT,INSERT,UPDATE'),('scheduled_calls','SELECT,INSERT,UPDATE'),
 ('notifications','SELECT,INSERT,UPDATE'),('payment_details','SELECT,UPDATE'),
 ('users_by_form','SELECT,UPDATE'),('scripts','SELECT'),('HR_emails','SELECT'),
 ('resume_click_tracking','SELECT'),('openai_usage_logs','SELECT'),
 ('career_identity_projects','SELECT'),('career_identity_submissions','SELECT')
 ) AS permissions(table_name,operations) LOOP
  rel=to_regclass(format('public.%I',item.table_name));
  IF rel IS NULL THEN RAISE EXCEPTION 'Required application table missing: %',item.table_name; END IF;
  IF EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=item.table_name AND policyname='digital_resume_backend_access') THEN RAISE EXCEPTION 'Backend policy already exists; inspect state'; END IF;
  EXECUTE format('GRANT %s ON TABLE %s TO digital_resume_service',item.operations,rel);
  -- Specific backend-only policy. Table GRANT still limits available SQL commands.
  EXECUTE format('CREATE POLICY digital_resume_backend_access ON %s FOR ALL TO digital_resume_service USING(true) WITH CHECK(true)',rel);
  FOR seq IN SELECT DISTINCT s.oid::regclass AS name FROM pg_class s JOIN pg_depend d ON d.objid=s.oid AND d.classid='pg_class'::regclass WHERE s.relkind='S' AND d.refobjid=rel AND d.refclassid='pg_class'::regclass LOOP
   EXECUTE format('GRANT USAGE,SELECT ON SEQUENCE %s TO digital_resume_service',seq.name);
  END LOOP;
 END LOOP;
 -- PostgreSQL row-lock clauses require UPDATE privilege on at least one column.
 -- CI writes remain through the checked RPCs; grant only id for required row locking.
 GRANT UPDATE(id) ON public.career_identity_projects,public.career_identity_submissions TO digital_resume_service;
 -- Restrict direct execution to session helpers and application RPC entry points.
 REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('current_auth_user_id','current_auth_role','ci_submit','ci_update_appearance','ci_update_consent','ci_withdraw_submission','ci_admin_save') LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO digital_resume_service',f.signature);
 END LOOP;
END;
$grants$;
COMMIT;
