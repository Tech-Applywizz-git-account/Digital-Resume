-- HISTORICAL seven-table design. Do not use for new installs; see schema.sql and IMPLEMENTATION_PLAN.md.
-- Apply once on an approved development database; no live database is changed by adding this file.
-- These tables do not create profiles or grant credits.
BEGIN;
CREATE TABLE public.auth_users (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
    status text NOT NULL CHECK (status IN ('active','disabled','pending_verification','requires_recovery')),
    email_verified_at timestamptz,
    disabled_until timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.auth_credentials (
    user_id uuid PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
    password_hash text NOT NULL,
    hash_algorithm text NOT NULL CHECK (hash_algorithm IN ('bcrypt','scrypt')),
    password_changed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.auth_login_emails (
    email_normalized text PRIMARY KEY CHECK (email_normalized = lower(btrim(email_normalized))),
    user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    source text NOT NULL,
    verified_at timestamptz,
    login_enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (NOT login_enabled OR verified_at IS NOT NULL)
);
CREATE INDEX auth_login_emails_user ON public.auth_login_emails(user_id);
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
CREATE TABLE public.auth_action_tokens (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password','invite','change_email')),
    target_email text,
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    CHECK (expires_at > created_at),
    CHECK (purpose <> 'change_email' OR target_email IS NOT NULL)
);
CREATE INDEX auth_action_tokens_user ON public.auth_action_tokens(user_id);
CREATE TABLE public.auth_user_roles (
    user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    role text NOT NULL CHECK (role IN ('user','admin','super_admin')),
    granted_by uuid REFERENCES public.auth_users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id,role)
);
-- Shared across API instances. Keys are digests, not emails or IP addresses.
CREATE TABLE public.auth_rate_limits (
    key_hash text PRIMARY KEY CHECK (key_hash ~ '^[0-9a-f]{64}$'),
    attempts integer NOT NULL CHECK (attempts > 0),
    resets_at timestamptz NOT NULL
);
CREATE INDEX auth_rate_limits_expiry ON public.auth_rate_limits(resets_at);

DO $permissions$
DECLARE table_name text; role_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['auth_users','auth_credentials','auth_login_emails','auth_sessions','auth_action_tokens','auth_user_roles','auth_rate_limits'] LOOP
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
COMMIT;
