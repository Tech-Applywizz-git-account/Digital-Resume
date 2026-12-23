import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {it,expect} from 'vitest';
const file=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
it('dry-runs fresh mapping and preserves IDs, hashes and account restrictions without business rows',async()=>{
 const db=new PGlite();try{await db.exec(file('schema.sql'));await db.exec('CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid,email text,encrypted_password text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz,created_at timestamptz,updated_at timestamptz);');
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',hash='$2b$10$'+'a'.repeat(53);await db.query("INSERT INTO auth.users VALUES($1,' OWNER@Example.com ',$2,now(),now()+interval '1 day',NULL,now(),now())",[id,hash]);
 await db.exec(file('012_map_supabase_users_into_empty_auth.sql'));expect((await db.query('SELECT count(*)::int AS n FROM public.auth_users')).rows[0].n).toBe(0);
 await db.exec(file('012_map_supabase_users_into_empty_auth.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));expect((await db.query('SELECT id,email,password_hash,status FROM public.auth_users')).rows).toEqual([{id,email:'owner@example.com',password_hash:hash,status:'disabled'}]);expect((await db.query('SELECT * FROM public.auth_sessions')).rows).toEqual([]);
 await expect(db.exec(file('012_map_supabase_users_into_empty_auth.sql'))).rejects.toBeDefined();
 }finally{await db.close();}
});
it('blocks duplicate normalized primary emails rather than merging or partially copying',async()=>{
 const db=new PGlite();try{await db.exec(file('schema.sql'));await db.exec("CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid,email text,encrypted_password text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz,created_at timestamptz,updated_at timestamptz);INSERT INTO auth.users(id,email) VALUES(gen_random_uuid(),'Same@example.com'),(gen_random_uuid(),'same@example.com');");
 await expect(db.exec(file('012_map_supabase_users_into_empty_auth.sql'))).rejects.toBeDefined();await db.exec('ROLLBACK');expect((await db.query('SELECT * FROM public.auth_users')).rows).toEqual([]);
 }finally{await db.close();}
});
