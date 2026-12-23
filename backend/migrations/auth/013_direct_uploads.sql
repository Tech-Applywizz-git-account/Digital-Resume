-- Apply to the converted application database before enabling direct uploads.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS public.direct_uploads (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('resume','recording','admin_resume')),
 metadata jsonb NOT NULL,
 context jsonb NOT NULL,
 staging_key text NOT NULL UNIQUE,
 bytes integer NOT NULL CHECK(bytes>0 AND bytes<=52428800),
 content_type text NOT NULL,
 checksum_sha256 text NOT NULL,
 expires_at timestamptz NOT NULL,
 result jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS direct_uploads_owner_created_idx ON public.direct_uploads(owner_id,created_at);
ALTER TABLE public.direct_uploads ENABLE ROW LEVEL SECURITY;
COMMIT;
