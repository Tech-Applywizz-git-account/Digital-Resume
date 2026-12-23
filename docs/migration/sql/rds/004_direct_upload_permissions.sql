-- Apply after backend/migrations/auth/013_direct_uploads.sql on RDS.
BEGIN;
ALTER TABLE public.direct_uploads OWNER TO digital_resume_owner;
DROP POLICY IF EXISTS digital_resume_backend_access ON public.direct_uploads;
CREATE POLICY digital_resume_backend_access ON public.direct_uploads FOR ALL
 TO digital_resume_service USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE ON public.direct_uploads TO digital_resume_service;
COMMIT;
