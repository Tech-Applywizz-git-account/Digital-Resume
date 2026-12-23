-- Coordinated custom recording cutover. Dry-run by default; do not commit yet.
-- Existing INSERT triggers remain the sole credit writer. Updates/replacements are free.
BEGIN;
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
ROLLBACK;
