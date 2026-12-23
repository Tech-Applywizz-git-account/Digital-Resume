import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { hash as bcryptHash } from 'bcryptjs';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';

describe('custom auth against PostgreSQL', () => {
    let db: PGlite; let service: CustomAuthService;
    beforeAll(async () => {
        db = new PGlite();
        await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
            ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
        await db.exec(readFileSync(new URL('../migrations/auth/schema.sql', import.meta.url), 'utf8'));
        const adapt = (client: any): any => ({
            query: (text: string, values?: unknown[]) => client.query(text, values),
            transaction: (work: any) => client.transaction((tx: any) => work(adapt(tx))),
        });
        service = new CustomAuthService(new AuthRepository(adapt(db)));
    }, 30000);
    afterAll(async () => { await db?.close(); });

    it('requires an admin to create an account and never creates business tables or credits', async () => {
        await expect(service.createAccount([], { email: 'blocked@example.com', password: 'Long-Test-Password!' })).rejects.toMatchObject({ statusCode: 403 });
        const user = await service.createAccount(['admin'], { email: ' Person@Example.com ', password: 'Long-Test-Password!' });
        expect(user).toMatchObject({ email: 'person@example.com', roles: ['user'] });
        expect(user).not.toHaveProperty('password_hash');
        const tables = await db.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname='public'");
        expect(tables.rows.some(row => row.tablename === 'profiles' || row.tablename === 'payment_details')).toBe(false);
    });
    it('logs in using a server session and stores only the token digest', async () => {
        const result = await service.login('PERSON@example.com', 'Long-Test-Password!', '127.0.0.1');
        expect(result.user).toMatchObject({ email: 'person@example.com' });
        const session = await db.query<{ token_hash: string }>('SELECT token_hash FROM public.auth_sessions');
        expect(session.rows[0].token_hash).not.toBe(result.token);
        expect(session.rows[0].token_hash).toMatch(/^[a-f0-9]{64}$/);
        expect(await service.authenticate(result.token)).toMatchObject({ email: 'person@example.com' });
        await service.logout(result.token);
        expect(await service.authenticate(result.token)).toBeNull();
    });
    it('does not overwrite existing accounts or credentials on duplicate creation', async () => {
        await expect(service.createAccount(['admin'], { email: 'person@example.com', password: 'Replacement-Password!' })).rejects.toMatchObject({ statusCode: 409 });
        const result = await service.login('person@example.com', 'Long-Test-Password!', '127.0.0.2');
        expect(result.user.email).toBe('person@example.com');
    });
    it('returns the same invalid-login error for missing, incorrect and disabled accounts', async () => {
        for (const [email, password] of [['missing@example.com', 'bad'], ['person@example.com', 'bad']]) {
            await expect(service.login(email, password, '127.0.0.3')).rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password.' });
        }
        await db.query("UPDATE public.auth_users SET status='disabled' WHERE email='person@example.com'");
        await expect(service.login('person@example.com', 'Long-Test-Password!', '127.0.0.4')).rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password.' });
        await db.query("UPDATE public.auth_users SET status='active' WHERE email='person@example.com'");
    });
    it('denies expired sessions and immediate account disablement', async () => {
        const first = await service.login('person@example.com', 'Long-Test-Password!', '127.0.0.5');
        await db.query("UPDATE public.auth_users SET deleted_at=now(), status='disabled' WHERE email='person@example.com'");
        expect(await service.authenticate(first.token)).toBeNull();
        await db.query("UPDATE public.auth_users SET deleted_at=NULL, status='active' WHERE email='person@example.com'");
        await db.query("UPDATE public.auth_sessions SET idle_expires_at=now()-interval '1 second'");
        expect(await service.authenticate(first.token)).toBeNull();
    });
    it('authenticates migrated bcrypt credentials with an unchanged UUID', async () => {
        const id = '755849fa-3a17-49d3-b546-1b2f865800e6';
        const hash = await bcryptHash('Migrated-Password!', 4);
        await db.query("INSERT INTO public.auth_users(id,email,status,email_verified_at) VALUES ($1,'migrated@example.com','active',now())", [id]);
        await db.query("UPDATE public.auth_users SET password_hash=$2,hash_algorithm='bcrypt' WHERE id=$1", [id, hash]);
        const result = await service.login('migrated@example.com', 'Migrated-Password!', '127.0.0.6');
        expect(result.user.id).toBe(id);
        const upgraded = await db.query<{ hash_algorithm: string }>('SELECT hash_algorithm FROM public.auth_users WHERE id=$1', [id]);
        expect(upgraded.rows[0].hash_algorithm).toBe('scrypt');
    });
    it('enforces login attempt limits', async () => {
        for (let i = 0; i < 10; i++) {
            await expect(service.login('limited@example.com', 'bad', '192.0.2.1')).rejects.toMatchObject({ statusCode: 401 });
        }
        await expect(service.login('limited@example.com', 'bad', '192.0.2.1')).rejects.toMatchObject({ statusCode: 429 });
    });
    it('consumes reset tokens once, changes the password and revokes existing sessions', async () => {
        const sent: Array<{ email: string; token: string }> = [];
        const adapt = (client: any): any => ({ query: (text: string, values?: unknown[]) => client.query(text, values), transaction: (work: any) => client.transaction((tx: any) => work(adapt(tx))) });
        const resetService = new CustomAuthService(new AuthRepository(adapt(db)), {
            async sendPasswordReset(email, token) { sent.push({ email, token }); },
        });
        await resetService.createAccount(['admin'], { email: 'reset@example.com', password: 'Original-Password!' });
        const login = await resetService.login('reset@example.com', 'Original-Password!', '192.0.2.2');
        expect(await resetService.requestPasswordReset('reset@example.com', '192.0.2.2')).toEqual({ success: true });
        expect(await resetService.requestPasswordReset('not-present@example.com', '192.0.2.3')).toEqual({ success: true });
        expect(sent).toHaveLength(1);
        const stored = await db.query<{ token_hash: string }>("SELECT reset_token_hash AS token_hash FROM public.auth_users WHERE reset_token_hash IS NOT NULL");
        expect(stored.rows[0].token_hash).not.toBe(sent[0].token);
        await resetService.resetPassword(sent[0].token, 'Changed-Password!');
        expect(await resetService.authenticate(login.token)).toBeNull();
        await expect(resetService.resetPassword(sent[0].token, 'Another-Password!')).rejects.toMatchObject({ statusCode: 401 });
        await expect(resetService.login('reset@example.com', 'Original-Password!', '192.0.2.4')).rejects.toMatchObject({ statusCode: 401 });
        expect((await resetService.login('reset@example.com', 'Changed-Password!', '192.0.2.4')).user.email).toBe('reset@example.com');
    });
    it('rejects expired reset tokens without modifying the account', async () => {
        let token = '';
        const adapt = (client: any): any => ({ query: (text: string, values?: unknown[]) => client.query(text, values), transaction: (work: any) => client.transaction((tx: any) => work(adapt(tx))) });
        const resetService = new CustomAuthService(new AuthRepository(adapt(db)), { async sendPasswordReset(_email, value) { token = value; } });
        await resetService.requestPasswordReset('reset@example.com', '192.0.2.5');
        await db.query("UPDATE public.auth_users SET reset_expires_at=now()-interval '1 second' WHERE reset_token_hash IS NOT NULL");
        await expect(resetService.resetPassword(token, 'New-Invalid-Password!')).rejects.toMatchObject({ statusCode: 401 });
        expect((await resetService.login('reset@example.com', 'Changed-Password!', '192.0.2.5')).user.email).toBe('reset@example.com');
    });
    it('allows two correct concurrent first logins while upgrading a migrated bcrypt hash', async () => {
        const id='855849fa-3a17-49d3-b546-1b2f865800e6'; const hash=await bcryptHash('Concurrent-Password!',4);
        await db.query("INSERT INTO public.auth_users(id,email,status,email_verified_at) VALUES ($1,'concurrent@example.com','active',now())",[id]);
        await db.query("UPDATE public.auth_users SET password_hash=$2,hash_algorithm='bcrypt' WHERE id=$1",[id,hash]);
        const results=await Promise.allSettled([
            service.login('concurrent@example.com','Concurrent-Password!','192.0.2.6'),
            service.login('concurrent@example.com','Concurrent-Password!','192.0.2.7'),
        ]);
        expect(results.map(result=>result.status)).toEqual(['fulfilled','fulfilled']);
    });
    it('uses exactly two auth tables and resolves permissions only from existing CRM admins', async () => {
        const tables=await db.query<{tablename:string}>("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'auth_%'");
        expect(tables.rows.map(row=>row.tablename).sort()).toEqual(['auth_sessions','auth_users']);
        await db.exec("CREATE TABLE crm_admins(email text,role text); INSERT INTO crm_admins VALUES ('PERSON@EXAMPLE.COM','super_admin');");
        const session=await service.login('person@example.com','Long-Test-Password!','192.0.2.12');
        expect(session.user.roles).toEqual(['user','super_admin']);
        await db.exec("DELETE FROM crm_admins;");
        expect((await service.authenticate(session.token))?.roles).toEqual(['user']);
    });
    it('revokes inherited default Data API grants even for a bypass-RLS service role',async()=>{
        for(const role of ['anon','authenticated','service_role']) {
            const access=await db.query<{allowed:boolean}>("SELECT has_table_privilege($1,'public.auth_users','SELECT') AS allowed",[role]);
            expect(access.rows[0].allowed).toBe(false);
        }
    });
    it('keeps long bcrypt passwords compatible without binding a previously ignored suffix',async()=>{
        const id='955849fa-3a17-49d3-b546-1b2f865800e6';const password='é'.repeat(40);
        const hash=await bcryptHash(password,4);
        await db.query("INSERT INTO public.auth_users(id,email,status,email_verified_at) VALUES ($1,'long@example.com','active',now())",[id]);
        await db.query("UPDATE public.auth_users SET password_hash=$2,hash_algorithm='bcrypt' WHERE id=$1",[id,hash.replace('$2b$','$2y$')]);
        expect((await service.login('long@example.com',password,'192.0.2.8')).user.id).toBe(id);
        const row=await db.query<{hash_algorithm:string}>("SELECT hash_algorithm FROM public.auth_users WHERE id=$1",[id]);
        expect(row.rows[0].hash_algorithm).toBe('bcrypt');
    });
    it('invalidates an older reset link when another is issued',async()=>{
        const tokens:string[]=[];
        const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        const resetService=new CustomAuthService(new AuthRepository(adapt(db)),{async sendPasswordReset(_email,token){tokens.push(token);}});
        await resetService.createAccount(['admin'],{email:'rotate@example.com',password:'Rotate-Password!'});
        await resetService.requestPasswordReset('rotate@example.com','192.0.2.9');
        await resetService.requestPasswordReset('rotate@example.com','192.0.2.9');
        await expect(resetService.resetPassword(tokens[0],'New-Rotate-Password!')).rejects.toMatchObject({statusCode:401});
        expect(await resetService.resetPassword(tokens[1],'New-Rotate-Password!')).toEqual({success:true});
    });
    it.each(['disabled','banned','deleted','unverified'])('does not reset an account restricted after token issuance: %s',async restriction=>{
        let token='';const email=`restricted-${restriction}@example.com`;
        const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        const resetService=new CustomAuthService(new AuthRepository(adapt(db)),{async sendPasswordReset(_email,value){token=value;}});
        const user=await resetService.createAccount(['admin'],{email,password:'Restricted-Password!'});
        await resetService.requestPasswordReset(email,'192.0.2.10');
        const before=await db.query<{password_hash:string}>('SELECT password_hash FROM public.auth_users WHERE id=$1',[user.id]);
        const updates:Record<string,string>={disabled:"status='disabled'",banned:"disabled_until=now()+interval '1 day'",deleted:'deleted_at=now()',unverified:'email_verified_at=NULL'};
        await db.query(`UPDATE public.auth_users SET ${updates[restriction]} WHERE id=$1`,[user.id]);
        await expect(resetService.resetPassword(token,'Changed-Restricted!')).rejects.toMatchObject({statusCode:401});
        const after=await db.query<{password_hash:string}>('SELECT password_hash FROM public.auth_users WHERE id=$1',[user.id]);
        expect(after.rows[0].password_hash).toBe(before.rows[0].password_hash);
    });
    it('verifies current password, updates atomically, invalidates reset links and revokes sessions',async()=>{
        let token='';const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        const changing=new CustomAuthService(new AuthRepository(adapt(db)),{async sendPasswordReset(_email,value){token=value;}});
        await changing.createAccount(['admin'],{email:'change@example.com',password:'Original-Password!'});
        const first=await changing.login('change@example.com','Original-Password!','192.0.2.20');
        const second=await changing.login('change@example.com','Original-Password!','192.0.2.21');
        await changing.requestPasswordReset('change@example.com','192.0.2.20');
        await expect(changing.changePassword(first.token,'Wrong-Password!','Next-Password!','192.0.2.20')).rejects.toMatchObject({statusCode:422});
        expect(await changing.authenticate(first.token)).not.toBeNull();
        await changing.changePassword(first.token,'Original-Password!','Next-Password!','192.0.2.20');
        expect(await changing.authenticate(first.token)).toBeNull();expect(await changing.authenticate(second.token)).toBeNull();
        await expect(changing.resetPassword(token,'Reset-Password!')).rejects.toMatchObject({statusCode:401});
        expect((await changing.login('change@example.com','Next-Password!','192.0.2.22')).user.email).toBe('change@example.com');
    });
    it('returns server-derived display and tier metadata without exposing profile credentials',async()=>{
        await db.exec(`CREATE TABLE public.profiles(id uuid,first_name text,last_name text,full_name text,tier text);
            INSERT INTO public.profiles SELECT id,'Person','Example','Person Example','career_identity' FROM public.auth_users WHERE email='person@example.com';`);
        const result=await service.login('person@example.com','Long-Test-Password!','192.0.2.23');
        expect(result.user).toMatchObject({firstName:'Person',lastName:'Example',name:'Person Example',tier:'career_identity',isCrm:false});
        expect(result.user).not.toHaveProperty('password_hash');
    });
    it('caps sliding session idle expiry and rejects the absolute expiry',async()=>{
        const session=await service.login('person@example.com','Long-Test-Password!','192.0.2.11');
        await db.query("UPDATE public.auth_sessions SET expires_at=now()+interval '5 minutes',idle_expires_at=now()+interval '1 minute' WHERE user_id=$1",[session.user.id]);
        expect(await service.authenticate(session.token)).toMatchObject({id:session.user.id});
        const expiry=await db.query<{capped:boolean}>('SELECT bool_and(idle_expires_at<=expires_at) AS capped FROM public.auth_sessions WHERE user_id=$1',[session.user.id]);
        expect(expiry.rows[0].capped).toBe(true);
        await db.query("UPDATE public.auth_sessions SET idle_expires_at=now()-interval '1 second',expires_at=now()-interval '1 second' WHERE user_id=$1",[session.user.id]);
        expect(await service.authenticate(session.token)).toBeNull();
    });
    it('records login activity only after successful login and keeps activity failure nonfatal',async()=>{
        const {recordCustomLogin}=await import('../src/services/auth/loginActivity.js');
        const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        const sql=adapt(db);await db.exec(readFileSync(new URL('../migrations/auth/006_replace_supabase_session_checks.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
        await db.exec('CREATE TABLE public.users(id uuid PRIMARY KEY,last_login timestamptz)');
        const account=await service.createAccount(['admin'],{email:'activity@example.com',password:'Activity-Password!'});await db.query('INSERT INTO public.users(id) VALUES($1)',[account.id]);
        const tracked=new CustomAuthService(new AuthRepository(sql),undefined,token=>recordCustomLogin(sql,token));
        await expect(tracked.login(account.email,'Wrong-password!','192.0.2.90')).rejects.toMatchObject({statusCode:401});expect((await db.query('SELECT last_login FROM public.users')).rows[0].last_login).toBeNull();
        await tracked.login(account.email,'Activity-Password!','192.0.2.91');expect((await db.query('SELECT last_login FROM public.users')).rows[0].last_login).not.toBeNull();
        await db.exec('DROP TABLE public.users');await expect(tracked.login(account.email,'Activity-Password!','192.0.2.92')).resolves.toHaveProperty('token');
    });

});
