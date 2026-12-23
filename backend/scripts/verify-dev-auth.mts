/** Explicit dev-only smoke check. Synthetic rows always roll back; no customer passwords or mail. */
import dotenv from 'dotenv';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import express from 'express';
import { hash } from 'bcryptjs';
import { createAuthDatabase } from '../src/config/authDatabase.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
dotenv.config({path:'.env',quiet:true});
let database:ReturnType<typeof createAuthDatabase>|undefined;
let server:Server|undefined;
const prefix=`auth-smoke-${randomUUID()}`;
const email=`${prefix}@example.invalid`;
const company=`${prefix}-company@example.invalid`;
const origin='http://localhost:5173';
const rolledBack=new Error('ROLLBACK_ONLY');
try {
    if(process.env.NODE_ENV==='production') throw new Error('DEV_ONLY');
    database=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);
    const counts=await database.sql.query<{users:number;passwords:number}>(`SELECT count(*)::int AS users,count(password_hash)::int AS passwords FROM public.auth_users`);
    assert.equal(counts.rows[0].users,counts.rows[0].passwords);
    const mismatches=await database.sql.query<{n:number}>(`SELECT count(*)::int AS n FROM public.auth_users u JOIN public.auth_credentials c ON c.user_id=u.id
        WHERE u.password_hash IS DISTINCT FROM c.password_hash OR u.hash_algorithm IS DISTINCT FROM c.hash_algorithm`);
    assert.equal(mismatches.rows[0].n,0);
    let aliasChecks=0;
    await database.sql.transaction(async sql=>{
        await sql.query("SET LOCAL lock_timeout='3s'");
        await sql.query("SET LOCAL statement_timeout='10s'");
        const repository=new AuthRepository(sql);
        // Existing customer records are read only; no password guesses or session creation.
        const examples=await sql.query<{email:string;id:string}>(`WITH source AS (
            SELECT lower(btrim(company_email)) AS email,lower(btrim(email)) AS primary_email,id AS linked_id FROM public.users WHERE nullif(btrim(company_email),'') IS NOT NULL
            UNION ALL SELECT lower(btrim(company_application_email)),lower(btrim(email)),user_id FROM public.digital_resume_by_crm WHERE nullif(btrim(company_application_email),'') IS NOT NULL
        ), grouped AS (SELECT s.email,min(u.id::text) AS id,count(DISTINCT u.id) AS owners,
            bool_or(u.id IS NULL OR (s.linked_id IS NOT NULL AND s.linked_id<>u.id)) AS inconsistent
            FROM source s LEFT JOIN public.auth_users u ON u.email=s.primary_email GROUP BY s.email)
        SELECT g.email,g.id FROM grouped g JOIN public.auth_users u ON u.id=g.id::uuid
        WHERE g.owners=1 AND NOT g.inconsistent AND NOT EXISTS(SELECT 1 FROM public.auth_users p WHERE p.email=g.email)
            AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL AND u.status='active'
            AND (u.disabled_until IS NULL OR u.disabled_until<=now()) LIMIT 3`);
        for(const example of examples.rows){assert.equal((await repository.findLogin(example.email))?.id,example.id);aliasChecks++;}
        const password=randomBytes(24).toString('base64url');const id=randomUUID();
        await sql.query(`INSERT INTO public.auth_users(id,email,status,email_verified_at,password_hash,hash_algorithm)
            VALUES($1,$2,'active',now(),$3,'bcrypt')`,[id,email,await hash(password,4)]);
        // Inspected trigger looks up auth.users by email; this unique synthetic address yields NULL user_id.
        await sql.query('INSERT INTO public.digital_resume_by_crm(email,company_application_email,credits_remaining) VALUES($1,$2,0)',[email,company]);
        await sql.query("INSERT INTO public.crm_admins(email,role) VALUES($1,'admin')",[email]);
        const sent:Array<{email:string;token:string}>=[];
        const service=new CustomAuthService(repository,{async sendPasswordReset(email,token){sent.push({email,token});}});
        const app=express();app.use(express.json());
        app.use('/auth',createCustomAuthRouter(()=>service,{origins:[origin],secureCookies:false}));
        app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
        server=createServer(app);
        await new Promise<void>((resolve,reject)=>{server!.once('error',reject);server!.listen(0,'127.0.0.1',resolve);});
        const address=server.address();assert(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}/auth`;
        const post=(path:string,body:unknown,headers:Record<string,string>={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(body)});
        const login=await post('/login',{email,password});assert.equal(login.status,200);
        const cookie=login.headers.get('set-cookie')!.split(';')[0];const body=await login.json() as any;
        assert.equal(body.data.user.id,id);assert.deepEqual(body.data.user.roles,['user','admin']);
        const upgraded=await sql.query<{hash_algorithm:string}>('SELECT hash_algorithm FROM public.auth_users WHERE id=$1',[id]);assert.equal(upgraded.rows[0].hash_algorithm,'scrypt');
        const alternate=await post('/login',{email:company,password});assert.equal(alternate.status,200);assert.equal((await alternate.json() as any).data.user.id,id);
        assert.equal((await post('/login',{email:company,password:'wrong-password'})).status,401);
        assert.equal((await fetch(base+'/session',{headers:{Cookie:cookie}})).status,200);
        await sql.query("UPDATE public.crm_admins SET role='super_admin' WHERE email=$1",[email]);
        const promoted=await fetch(base+'/session',{headers:{Cookie:cookie}});assert.deepEqual((await promoted.json() as any).data.user.roles,['user','super_admin']);
        assert.equal((await post('/logout',{}, {Cookie:cookie})).status,403);
        assert.equal((await post('/logout',{}, {Cookie:cookie,'X-CSRF-Token':body.data.csrfToken})).status,200);
        assert.equal((await fetch(base+'/session',{headers:{Cookie:cookie}})).status,401);
        assert.equal((await post('/forgot-password',{email})).status,200);assert.equal(sent.length,1);
        const replacement=randomBytes(24).toString('base64url');
        assert.equal((await post('/reset-password',{token:sent[0].token,password:replacement})).status,200);
        assert.equal((await post('/reset-password',{token:sent[0].token,password:replacement})).status,401);
        const alternateCookie=alternate.headers.get('set-cookie')!.split(';')[0];
        assert.equal((await fetch(base+'/session',{headers:{Cookie:alternateCookie}})).status,401);
        const refreshed=await service.login(email,replacement,'192.0.2.1');
        await sql.query("UPDATE public.auth_users SET status='disabled' WHERE id=$1",[id]);
        assert.equal(await service.authenticate(refreshed.token),null);
        throw rolledBack;
    }).catch(error=>{if(error!==rolledBack)throw error;});
    const remaining=await database.sql.query<{n:number}>(`SELECT
        (SELECT count(*) FROM public.auth_users WHERE email=$1)+
        (SELECT count(*) FROM public.digital_resume_by_crm WHERE email=$1)+
        (SELECT count(*) FROM public.crm_admins WHERE email=$1) AS n`,[email]);
    assert.equal(Number(remaining.rows[0].n),0);
    console.log(JSON.stringify({ok:true,users:counts.rows[0].users,passwords:counts.rows[0].passwords,passwordMismatches:0,existingCompanyAliasesChecked:aliasChecks,
        checks:['primary/company password login','bcrypt upgrade','admin/super-admin refresh','HTTP session/cookie/CSRF','logout','reset single-use/session revocation','account disablement'],syntheticRowsPersisted:0,emailsSent:0}));
} catch(error:any) {
    // Never print raw database errors, connection strings, emails, passwords, or tokens.
    console.log(JSON.stringify({ok:false,code:typeof error.code==='string'?error.code:'AUTH_SMOKE_FAILED'}));process.exitCode=1;
} finally {
    if(server?.listening)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await database?.close();
}
