import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll,afterAll,describe,expect,it } from 'vitest';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
describe('company-email login through existing business tables',()=>{
    let db:PGlite;let service:CustomAuthService;let repository:AuthRepository;let owner:string;let other:string;
    beforeAll(async()=>{
        db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
        await db.exec(`CREATE TABLE public.users(id uuid PRIMARY KEY,email text,company_email text);
            CREATE TABLE public.digital_resume_by_crm(user_id uuid,email text,company_application_email text);`);
        const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        repository=new AuthRepository(adapt(db));service=new CustomAuthService(repository);
        owner=(await service.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'})).id;
        other=(await service.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;
        await db.query("INSERT INTO public.users VALUES($1,'owner@example.com','Work@Example.com')",[owner]);
        await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'owner@example.com','crm@example.com')",[owner]);
    },30000);
    afterAll(async()=>{await db?.close();});
    it('logs in with company emails using the primary account password and UUID',async()=>{
        for(const email of [' WORK@example.com ','crm@example.com']) {
            expect((await service.login(email,'Owner-Password!','192.0.2.1')).user).toMatchObject({id:owner,email:'owner@example.com'});
        }
        await expect(service.login('work@example.com','Other-Password!','192.0.2.2')).rejects.toMatchObject({statusCode:401});
    });
    it('rejects cross-source ambiguity without blocking either primary login',async()=>{
        await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'other@example.com','work@example.com')",[other]);
        expect(await repository.findLogin('work@example.com')).toBeNull();
        expect((await repository.findLogin('owner@example.com'))?.id).toBe(owner);
        expect((await repository.findLogin('other@example.com'))?.id).toBe(other);
        await db.query("DELETE FROM public.digital_resume_by_crm WHERE email='other@example.com'");
    });
    it('keeps a distinct primary account when another record uses its email as an alias',async()=>{
        await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'owner@example.com','other@example.com')",[owner]);
        expect((await service.login('other@example.com','Other-Password!','192.0.2.3')).user.id).toBe(other);
        await expect(service.login('other@example.com','Owner-Password!','192.0.2.3')).rejects.toMatchObject({statusCode:401});
    });
    it('rejects contradictory or unknown ownership and accepts duplicate rows for one owner',async()=>{
        await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'owner@example.com','crm@example.com')",[owner]);
        expect((await repository.findLogin('crm@example.com'))?.id).toBe(owner);
        await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'owner@example.com','wrong@example.com')",[other]);
        expect(await repository.findLogin('wrong@example.com')).toBeNull();
        await db.exec("INSERT INTO public.digital_resume_by_crm VALUES(NULL,'missing@example.com','crm@example.com')");
        expect(await repository.findLogin('crm@example.com')).toBeNull();
    });
    it('allows legacy email-only CRM linkage but still checks account restrictions',async()=>{
        await db.exec("INSERT INTO public.digital_resume_by_crm VALUES(NULL,'owner@example.com','legacy@example.com')");
        expect((await repository.findLogin('legacy@example.com'))?.id).toBe(owner);
        await db.query("UPDATE public.auth_users SET status='disabled' WHERE id=$1",[owner]);
        expect(await repository.findLogin('legacy@example.com')).toBeNull();
        await db.query("UPDATE public.auth_users SET status='active' WHERE id=$1",[owner]);
    });
    it('does not redirect password recovery to an unverified company mailbox',async()=>{
        expect(await repository.issueReset('work@example.com','b'.repeat(64))).toBeNull();
    });
});
