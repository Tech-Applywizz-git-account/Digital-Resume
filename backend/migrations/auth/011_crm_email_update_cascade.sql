-- Email correction must move email-keyed CRM child rows atomically. Dry-run only.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE item record; definition text; email_att smallint;
BEGIN
 SELECT attnum INTO email_att FROM pg_attribute WHERE attrelid='public.digital_resume_by_crm'::regclass AND attname='email' AND NOT attisdropped;
 FOR item IN SELECT oid,conrelid,conname,confkey,confupdtype FROM pg_constraint WHERE contype='f' AND confrelid='public.digital_resume_by_crm'::regclass LOOP
  IF item.confkey<>ARRAY[email_att]::smallint[] THEN RAISE EXCEPTION 'Unexpected CRM foreign key; review before email correction'; END IF;
  IF item.confupdtype='c' THEN CONTINUE; END IF;
  definition:=pg_get_constraintdef(item.oid);
  definition:=regexp_replace(definition,' ON UPDATE (NO ACTION|RESTRICT|SET NULL|SET DEFAULT)','','g');
  definition:=regexp_replace(definition,'(REFERENCES [^(]+\([^)]*\))','\1 ON UPDATE CASCADE');
  EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',item.conrelid::regclass,item.conname);
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',item.conrelid::regclass,item.conname,definition);
 END LOOP;
END $$;
ROLLBACK;
