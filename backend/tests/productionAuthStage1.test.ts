import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {expect,it} from 'vitest';
const source=readFileSync(new URL('../../docs/migration/sql/production_stage1_create_auth_tables.sql',import.meta.url),'utf8');
it('adds only two empty custom-auth tables and preserves source data; refuses reapplication',async()=>{
 const db=new PGlite();try{await db.exec(`CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid,email text);CREATE TABLE public.users(id uuid,email text);CREATE TABLE public.profiles(id uuid,credits_remaining int);INSERT INTO auth.users VALUES('11111111-1111-4111-8111-111111111111','source@example.invalid');INSERT INTO public.profiles VALUES('11111111-1111-4111-8111-111111111111',7);`);
 await db.exec(source);expect((await db.query('SELECT * FROM public.auth_users')).rows).toEqual([]);expect((await db.query('SELECT * FROM public.auth_sessions')).rows).toEqual([]);expect((await db.query<any>('SELECT count(*)::int AS n FROM auth.users')).rows[0].n).toBe(1);expect((await db.query<any>('SELECT credits_remaining FROM public.profiles')).rows[0].credits_remaining).toBe(7);
 expect((await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'auth_%' ORDER BY tablename")).rows).toEqual([{tablename:'auth_sessions'},{tablename:'auth_users'}]);
 await expect(db.exec(source)).rejects.toThrow('already exist');await db.exec('ROLLBACK');expect((await db.query('SELECT count(*) FROM public.auth_users')).rows).toHaveLength(1);
 }finally{await db.close();}
});
