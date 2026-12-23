-- Existing Profile UI fields, absent from the inspected dev clone. No new feature/table.
-- Review with the data-migration owner; apply during coordinated dev cutover.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS phone text,
    ADD COLUMN IF NOT EXISTS location text,
    ADD COLUMN IF NOT EXISTS job_title text,
    ADD COLUMN IF NOT EXISTS company text,
    ADD COLUMN IF NOT EXISTS bio text;
ROLLBACK;
