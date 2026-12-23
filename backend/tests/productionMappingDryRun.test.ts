import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {expect,it} from 'vitest';
it('verifies production identity/restriction mapping and rolls back target rows',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid,email text,encrypted_password text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz,created_at timestamptz,updated_at timestamptz);INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111','Test@Example.invalid',NULL,now(),NULL,NULL,now(),now());`);
 await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../../docs/migration/sql/production_stage2_mapping_dry_run.sql',import.meta.url),'utf8'));
 expect((await db.query<any>('SELECT count(*)::int AS n FROM public.auth_users')).rows[0].n).toBe(0);
 expect((await db.query<any>('SELECT count(*)::int AS n FROM auth.users')).rows[0].n).toBe(1);
 }finally{await db.close();}
});
