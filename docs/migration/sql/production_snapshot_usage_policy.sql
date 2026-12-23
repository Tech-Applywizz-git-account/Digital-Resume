-- Snapshot-specific adjustment, between 005 and 006, inside the coordinated transaction.
-- Verified source policy: openai_usage_logs / Admins can view all usage logs.
-- Keeps the SELECT policy roles and CRM-admin membership predicate; changes identity source only.
DO $policy$
DECLARE item record;
BEGIN
 SELECT * INTO item FROM pg_policies WHERE schemaname='public'
 AND tablename='openai_usage_logs' AND policyname='Admins can view all usage logs';
 IF NOT FOUND THEN RAISE EXCEPTION 'Expected production usage-log policy missing; review source drift'; END IF;
 IF item.cmd<>'SELECT' OR item.qual NOT LIKE '%auth.users%' OR item.qual NOT LIKE '%crm_admins%' THEN
  RAISE EXCEPTION 'Production usage-log policy differs; review before migration';
 END IF;
 EXECUTE 'ALTER POLICY "Admins can view all usage logs" ON public.openai_usage_logs USING (EXISTS (SELECT 1 FROM public.crm_admins WHERE crm_admins.email = (SELECT users.email FROM public.auth_users users WHERE users.id = auth.uid())::text))';
END;
$policy$;
