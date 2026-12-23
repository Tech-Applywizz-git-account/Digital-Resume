-- Fields already read/written by Step2 in the original application.
-- Dry-run only; coordinate commit with the application cutover.
BEGIN;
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
ROLLBACK;
