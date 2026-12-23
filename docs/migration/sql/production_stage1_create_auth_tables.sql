-- PRODUCTION STAGE 1 ONLY: additive custom-auth tables, no account mapping/cutover.
-- Run in the correct PRODUCTION Supabase SQL editor after backup verification.
-- Verify project ref qzzbvgdcnkmjargleluy in the dashboard; this SQL cannot verify the dashboard project.
-- All statements must execute together. Existing custom tables cause an atomic abort.
-- No Supabase auth/public account data, old triggers/policies/FKs/jobs are modified.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$
BEGIN
 IF to_regclass('auth.users') IS NULL OR to_regclass('public.users') IS NULL OR to_regclass('public.profiles') IS NULL THEN
  RAISE EXCEPTION 'Expected source tables missing; verify project and source schema';
 END IF;
 IF to_regclass('public.auth_users') IS NOT NULL OR to_regclass('public.auth_sessions') IS NOT NULL THEN
  RAISE EXCEPTION 'Custom-auth tables already exist; inspect state, do not recreate or overwrite';
 END IF;
END;
$preflight$;
-- NEW/EMPTY databases only. Existing seven-table dev setup: use 003_consolidate_auth.sql instead.

CREATE TABLE public.auth_users (
    id uuid PRIMARY KEY,
    password_hash text,
    hash_algorithm text CHECK (hash_algorithm IN ('bcrypt','scrypt')),
    password_changed_at timestamptz,
    reset_token_hash text UNIQUE CHECK (reset_token_hash ~ '^[0-9a-f]{64}$'),
    reset_expires_at timestamptz,
    CHECK ((reset_token_hash IS NULL) = (reset_expires_at IS NULL)),
    CHECK ((password_hash IS NULL) = (hash_algorithm IS NULL)),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    status text NOT NULL CHECK (status IN ('active','disabled','pending_verification','requires_recovery')),
    email_verified_at timestamptz,
    disabled_until timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.auth_sessions (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    idle_expires_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (idle_expires_at <= expires_at)
);
CREATE INDEX auth_sessions_user ON public.auth_sessions(user_id);
CREATE INDEX auth_sessions_expiry ON public.auth_sessions(expires_at);
DO $permissions$
DECLARE table_name text; role_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['auth_users','auth_sessions'] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',table_name);
        FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
                EXECUTE format('REVOKE ALL ON public.%I FROM %I',table_name,role_name);
            END IF;
        END LOOP;
    END LOOP;
END;
$permissions$;
-- Configure explicit backend PostgreSQL runtime grants/policies before deployment.

-- Postconditions: two empty private tables and no provisioning trigger.
DO $verify$
BEGIN
 IF EXISTS(SELECT 1 FROM public.auth_users) OR EXISTS(SELECT 1 FROM public.auth_sessions) THEN
  RAISE EXCEPTION 'Unexpected custom-auth data';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.auth_users'::regclass AND NOT tgisinternal) THEN
  RAISE EXCEPTION 'Unexpected custom-auth trigger';
 END IF;
END;
$verify$;
SELECT 'Stage 1: empty custom-auth tables created; existing Supabase auth remains active' AS result,
 (SELECT count(*) FROM public.auth_users) AS custom_users,
 (SELECT count(*) FROM public.auth_sessions) AS custom_sessions;
COMMIT;
