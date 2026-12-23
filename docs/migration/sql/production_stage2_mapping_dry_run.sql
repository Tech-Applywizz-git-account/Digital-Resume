-- PRODUCTION MAPPING DRY RUN ONLY.
-- Verify CareerCast production project qzzbvgdcnkmjargleluy before running the WHOLE file.
-- Requires successful additive Stage1 and empty custom-auth tables.
-- Reads/locks source auth.users, temporarily inserts target users, then ROLLBACK.
-- A SHARE lock can briefly block account/password writes; lock timeout is5seconds.
-- Does not switch references/policies/triggers or pause/change jobs. No session/token/credit copies.
-- DATA-MIGRATION OWNER: fresh two-table target only, after schema.sql.
-- NEVER run on the already mapped dev database or after custom password changes.
-- No sessions/reset tokens/profiles/credits/roles/aliases are copied or created.
-- Stop source auth writes for the actual copy. Inspect this default dry run first.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
LOCK TABLE auth.users IN SHARE MODE;
LOCK TABLE public.auth_users,public.auth_sessions IN EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.auth_users) OR EXISTS(SELECT 1 FROM public.auth_sessions) THEN
  RAISE EXCEPTION 'Target auth must be empty; never overwrite mapped or newer credentials';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.auth_users'::regclass AND NOT tgisinternal AND tgenabled<>'D') THEN
  RAISE EXCEPTION 'Map identities before installing account-provisioning triggers';
 END IF;
 IF EXISTS(SELECT 1 FROM auth.users WHERE email IS NULL OR btrim(email)='') THEN
  RAISE EXCEPTION 'Review non-email identities before mapping; no users were skipped';
 END IF;
 IF EXISTS(SELECT lower(btrim(email)) FROM auth.users GROUP BY lower(btrim(email)) HAVING count(*)>1) THEN
  RAISE EXCEPTION 'Primary email normalization conflicts need review; accounts must not be merged';
 END IF;
END $$;
WITH source AS (
 SELECT u.*,encrypted_password ~ '^[$]2[aby][$](0[4-9]|1[0-4])[$][./A-Za-z0-9]{53}$' AS password_ok FROM auth.users u
)
INSERT INTO public.auth_users(id,email,password_hash,hash_algorithm,status,email_verified_at,disabled_until,deleted_at,created_at,updated_at)
SELECT id,lower(btrim(email)),CASE WHEN password_ok THEN encrypted_password ELSE NULL END,
 CASE WHEN password_ok THEN 'bcrypt' ELSE NULL END,
 CASE WHEN deleted_at IS NOT NULL THEN 'disabled' WHEN email_confirmed_at IS NULL THEN 'pending_verification'
      WHEN banned_until>now() THEN 'disabled' WHEN NOT coalesce(password_ok,false) THEN 'requires_recovery' ELSE 'active' END,
 email_confirmed_at,banned_until,deleted_at,coalesce(created_at,now()),coalesce(updated_at,created_at,now())
FROM source;
SELECT count(*) AS mapped_users,count(password_hash) AS passwords,
 count(*) FILTER(WHERE status='requires_recovery') AS requires_recovery,
 count(*) FILTER(WHERE status='pending_verification') AS pending_verification
FROM public.auth_users;

-- Validate exact mapping and restriction fields before rolling back.
DO $verify$
BEGIN
 IF EXISTS (
  SELECT 1 FROM auth.users s FULL JOIN public.auth_users t ON t.id=s.id
  WHERE s.id IS NULL OR t.id IS NULL OR t.email IS DISTINCT FROM lower(btrim(s.email))
   OR t.password_hash IS DISTINCT FROM nullif(s.encrypted_password,'')
   OR t.email_verified_at IS DISTINCT FROM s.email_confirmed_at
   OR t.disabled_until IS DISTINCT FROM s.banned_until
   OR t.deleted_at IS DISTINCT FROM s.deleted_at
   OR t.status IS DISTINCT FROM CASE
     WHEN s.deleted_at IS NOT NULL THEN 'disabled'
     WHEN s.email_confirmed_at IS NULL THEN 'pending_verification'
     WHEN s.banned_until>now() THEN 'disabled'
     WHEN nullif(s.encrypted_password,'') IS NULL THEN 'requires_recovery'
     ELSE 'active' END
 ) THEN RAISE EXCEPTION 'Identity/password/restriction mapping mismatch; nothing will be saved'; END IF;
 IF EXISTS(SELECT 1 FROM public.auth_sessions) THEN
  RAISE EXCEPTION 'Unexpected custom sessions; nothing will be saved';
 END IF;
END;
$verify$;
SELECT (SELECT count(*) FROM auth.users) AS source_users,
 count(*) AS mapped_users,
 count(password_hash) AS mapped_passwords,
 (SELECT count(*) FROM public.auth_sessions) AS custom_sessions,
 'Checks passed; all mapped rows will now be rolled back' AS result
FROM public.auth_users;

ROLLBACK;
