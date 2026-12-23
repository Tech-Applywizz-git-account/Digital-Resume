-- Runtime access for the Claude usage table already included in the production restore.
-- Execute on AWS RDS only; does not create tables or change existing data.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF to_regclass('public.claude_token_usage') IS NULL THEN
  RAISE EXCEPTION 'Restore the existing Claude usage table before granting access';
 END IF;
END $$;
ALTER TABLE public.claude_token_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS digital_resume_backend_access ON public.claude_token_usage;
CREATE POLICY digital_resume_backend_access ON public.claude_token_usage
 FOR ALL TO digital_resume_service USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE ON public.claude_token_usage TO digital_resume_service;
COMMIT;
