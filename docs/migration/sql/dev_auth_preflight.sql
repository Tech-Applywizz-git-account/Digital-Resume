-- READ ONLY. Run on the same development database before and after cutover.
BEGIN READ ONLY;
SELECT current_database() AS database_name, current_user AS sql_role;
SELECT count(*) AS users,count(password_hash) AS passwords FROM public.auth_users;
SELECT count(*) AS source_users,
 count(*) FILTER(WHERE target.id IS NULL) AS unmapped_source_users
FROM auth.users source LEFT JOIN public.auth_users target ON target.id=source.id;
-- UUID matches alone do not prove mapped credentials are current. No secrets are returned.
SELECT count(*) AS source_target_identity_differences
FROM auth.users source JOIN public.auth_users target ON target.id=source.id
WHERE lower(btrim(source.email)) IS DISTINCT FROM target.email;
SELECT count(*) AS source_target_bcrypt_differences
FROM auth.users source JOIN public.auth_users target ON target.id=source.id
WHERE source.encrypted_password ~ '^[$]2[aby][$]'
 AND source.encrypted_password IS DISTINCT FROM target.password_hash;
SELECT role,count(*) AS members FROM public.crm_admins GROUP BY role ORDER BY role;
SELECT count(*) AS public_foreign_keys_to_supabase_auth FROM pg_constraint
WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace;
SELECT count(*) AS public_functions_with_old_auth_references FROM pg_proc p
JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind IN ('f','p') AND (p.prosrc ~ 'auth[.]' OR p.prosrc ~ 'request[.]jwt');
SELECT count(*) AS public_policies_with_old_auth_references FROM pg_policies
WHERE schemaname='public' AND (coalesce(qual,'') ~ 'auth[.]|request[.]jwt' OR coalesce(with_check,'') ~ 'auth[.]|request[.]jwt');
SELECT tablename,policyname,roles FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT table_name,column_name,data_type FROM information_schema.columns
WHERE table_schema='public' AND
 ((table_name='profiles' AND column_name IN ('phone','location','job_title','company','bio'))
 OR (table_name IN ('job_requests','crm_job_requests') AND column_name='regenerate_count'))
ORDER BY table_name,column_name;
SELECT obj_description('public.consume_credit_on_recording()'::regprocedure,'pg_proc') AS recording_credit_version;
SELECT conrelid::regclass AS referencing_table,conname,pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE contype='f' AND confrelid='public.digital_resume_by_crm'::regclass;
SELECT to_regclass('public.azure_token_usage') AS azure_usage_table;
ROLLBACK;
