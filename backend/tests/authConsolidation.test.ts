import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it } from 'vitest';
import { AuthRepository } from '../src/repositories/auth.repository.js';
const sql=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
const commit=(text:string)=>text.replace(/ROLLBACK;\s*$/,'COMMIT;');
const id='755849fa-3a17-49d3-b546-1b2f865800e6';
describe('seven-table to two-table development migration',()=>{
    let db:PGlite;
    beforeEach(async()=>{
        db=new PGlite();await db.exec(sql('001_auth.sql'));
        await db.exec(`CREATE TABLE public.crm_admins(email text,role text);
            CREATE TABLE public.profiles(id uuid,credits integer);
            INSERT INTO public.auth_users(id,email,status,email_verified_at) VALUES('${id}','owner@example.com','active',now());
            INSERT INTO public.auth_credentials(user_id,password_hash,hash_algorithm) VALUES('${id}','fixture-only','bcrypt');
            INSERT INTO public.auth_login_emails(email_normalized,user_id,source,verified_at,login_enabled)
                VALUES('owner@example.com','${id}','primary',now(),true);
            INSERT INTO public.auth_user_roles(user_id,role) VALUES('${id}','user'),('${id}','admin');
            INSERT INTO public.crm_admins VALUES('owner@example.com','admin');
            INSERT INTO public.profiles VALUES('${id}',17);`);
    },30000);
    afterEach(async()=>{await db?.close();});
    it('dry-runs without changing schema or data; commits without changing IDs, passwords or credits',async()=>{
        await db.exec(sql('003_consolidate_auth.sql'));
        expect((await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='auth_users' AND column_name='password_hash'")).rows).toEqual([]);
        await db.exec(commit(sql('003_consolidate_auth.sql')));
        const repo=new AuthRepository({query:(text:string,values?:unknown[])=>db.query(text,values)} as any);
        expect(await repo.findLogin('owner@example.com')).toMatchObject({id,password_hash:'fixture-only',hash_algorithm:'bcrypt'});
        expect((await db.query('SELECT credits FROM public.profiles')).rows).toEqual([{credits:17}]);
        await db.exec(sql('004_retire_unused_auth_tables.sql'));
        expect((await db.query("SELECT to_regclass('public.auth_credentials') AS name")).rows[0].name).not.toBeNull();
        await db.exec(commit(sql('004_retire_unused_auth_tables.sql')));
        expect((await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'auth_%' ORDER BY tablename")).rows).toEqual([{tablename:'auth_sessions'},{tablename:'auth_users'}]);
        expect(await repo.findLogin('owner@example.com')).toMatchObject({id,password_hash:'fixture-only'});
    });
    it('retains existing company email values and resolves login after consolidation and retirement',async()=>{
        await db.exec(`CREATE TABLE public.users(id uuid,email text,company_email text);
            CREATE TABLE public.digital_resume_by_crm(user_id uuid,email text,company_application_email text);
            INSERT INTO public.users VALUES('${id}','owner@example.com','work@example.com');
            INSERT INTO public.digital_resume_by_crm VALUES('${id}','owner@example.com','crm@example.com');`);
        await db.exec(commit(sql('003_consolidate_auth.sql')));
        await db.exec(commit(sql('004_retire_unused_auth_tables.sql')));
        const repo=new AuthRepository({query:(text:string,values?:unknown[])=>db.query(text,values)} as any);
        for(const email of ['work@example.com','crm@example.com']) expect(await repo.findLogin(email)).toMatchObject({id,password_hash:'fixture-only'});
        expect((await db.query('SELECT company_email FROM public.users')).rows).toEqual([{company_email:'work@example.com'}]);
    });
    it('rejects inconsistent admin permissions before altering the schema',async()=>{
        await db.exec('DELETE FROM public.crm_admins');
        await expect(db.exec(commit(sql('003_consolidate_auth.sql')))).rejects.toThrow('Mapped admin roles disagree');
        await db.exec('ROLLBACK');
        expect((await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='auth_users' AND column_name='password_hash'")).rows).toEqual([]);
    });
    it('does not enable a deliberately disabled primary login',async()=>{
        await db.exec('UPDATE public.auth_login_emails SET login_enabled=false');
        await expect(db.exec(commit(sql('003_consolidate_auth.sql')))).rejects.toThrow('Primary login eligibility');
        await db.exec('ROLLBACK');
    });
    it('does not discard live recovery tokens',async()=>{
        await db.query(`INSERT INTO public.auth_action_tokens(id,user_id,token_hash,purpose,expires_at)
            VALUES($1,$1,$2,'reset_password',now()+interval '15 minutes')`,[id,'a'.repeat(64)]);
        await expect(db.exec(commit(sql('003_consolidate_auth.sql')))).rejects.toThrow('active legacy action tokens');
        await db.exec('ROLLBACK');
    });
});
