import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll,afterAll,describe,expect,it } from 'vitest';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { withAuthSession } from '../src/config/authQueryContext.js';
const migration=readFileSync(new URL('../migrations/auth/006_replace_supabase_session_checks.sql',import.meta.url),'utf8');
const commit=migration.replace(/ROLLBACK;\s*$/,'COMMIT;');
describe('PostgreSQL session checks without Supabase JWTs',()=>{
    let db:PGlite;let sql:any;let service:CustomAuthService;let token:string;let owner:string;
    beforeAll(async()=>{
        db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
        await db.exec(`CREATE SCHEMA auth;
            CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
            CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT 'anon'::text $$;
            CREATE TABLE public.owned(user_id uuid,content text);ALTER TABLE public.owned ENABLE ROW LEVEL SECURITY;
            CREATE POLICY owner_access ON public.owned FOR ALL USING(auth.uid()=user_id) WITH CHECK(auth.uid()=user_id);
            CREATE TABLE public.worker_data(content text);ALTER TABLE public.worker_data ENABLE ROW LEVEL SECURITY;
            CREATE POLICY worker_access ON public.worker_data FOR ALL USING(auth.role()='service_role');
            CREATE FUNCTION public.legacy_owner_rpc() RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT auth.uid() $$;
            CREATE ROLE app_client;CREATE ROLE digital_resume_service;
            GRANT USAGE ON SCHEMA public TO app_client,digital_resume_service;
            GRANT SELECT,INSERT ON public.owned TO app_client;
            GRANT SELECT ON public.worker_data TO app_client,digital_resume_service;
            INSERT INTO public.worker_data VALUES('worker-only');`);
        sql={query:(text:string,values?:unknown[])=>db.query(text,values),transaction:(work:any)=>db.transaction((tx:any)=>work({query:(text:string,values?:unknown[])=>tx.query(text,values),transaction:(nested:any)=>nested(sql)}))};
        service=new CustomAuthService(new AuthRepository(sql));
        owner=(await service.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'})).id;
        const other=(await service.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;
        token=(await service.login('owner@example.com','Owner-Password!','192.0.2.1')).token;
        await db.query("INSERT INTO public.owned VALUES($1,'own'),($2,'other')",[owner,other]);
        await db.exec(migration);
        expect((await db.query("SELECT to_regprocedure('public.current_auth_user_id()') AS helper")).rows[0].helper).toBeNull();
        await db.exec(commit);
    },30000);
    afterAll(async()=>{await db?.close();});
    it('uses the real session for rewritten functions and RLS; context does not leak',async()=>{
        await withAuthSession(sql,token,async tx=>{
            expect((await tx.query('SELECT public.legacy_owner_rpc() AS id')).rows).toEqual([{id:owner}]);
            await tx.query('SET LOCAL ROLE app_client');
            expect((await tx.query('SELECT content FROM public.owned')).rows).toEqual([{content:'own'}]);
        });
        expect((await db.query('SELECT public.current_auth_user_id() AS id')).rows).toEqual([{id:null}]);
        await db.exec('SET ROLE app_client');
        expect((await db.query('SELECT content FROM public.owned')).rows).toEqual([]);
        expect((await db.query('SELECT content FROM public.worker_data')).rows).toEqual([]);
        await db.exec('RESET ROLE');
    });
    it('preserves owner write checks and rolls back transaction context on failure',async()=>{
        await expect(withAuthSession(sql,token,async tx=>{
            await tx.query('SET LOCAL ROLE app_client');
            await tx.query("INSERT INTO public.owned VALUES('00000000-0000-0000-0000-000000000000','forbidden')");
        })).rejects.toThrow();
        expect((await db.query('SELECT public.current_auth_user_id() AS id')).rows).toEqual([{id:null}]);
    });
    it('requires the actual dedicated DB worker role for service access',async()=>{
        await db.exec('SET ROLE digital_resume_service');
        expect((await db.query('SELECT content FROM public.worker_data')).rows).toEqual([{content:'worker-only'}]);
        await db.exec('RESET ROLE');
    });
    it('rejects forged and revoked sessions without running business work',async()=>{
        let called=false;
        await expect(withAuthSession(sql,'A'.repeat(43),async()=>{called=true;})).rejects.toMatchObject({statusCode:401});
        expect(called).toBe(false);
        await service.logout(token);
        await expect(withAuthSession(sql,token,async()=>{called=true;})).rejects.toMatchObject({statusCode:401});
        expect(called).toBe(false);
    });
});
