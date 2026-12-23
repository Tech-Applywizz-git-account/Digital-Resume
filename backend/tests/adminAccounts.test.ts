import express from 'express';
import { createServer } from 'node:http';
import { createCustomAdminAccountsRouter } from '../src/routes/v1/customAdminAccounts.routes.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
import { createBrowserAuthClient } from '../../src/services/browserAuthClient';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it } from 'vitest';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AdminAccountsService } from '../src/services/admin/adminAccounts.service.js';
const migration=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
describe('custom PostgreSQL admin accounts and roles',()=>{
 let db:PGlite;let sql:any;let auth:CustomAuthService;let service:AdminAccountsService;let admin:string;let super1:string;let super2:string;
 beforeEach(async()=>{
  db=new PGlite();await db.exec(migration('schema.sql'));
  await db.exec(`CREATE TABLE public.users(id uuid PRIMARY KEY REFERENCES public.auth_users(id),email text,tier text,created_at timestamptz,last_login timestamptz,company_email text);
   CREATE TABLE public.digital_resume_by_crm(user_id uuid,email text,company_application_email text);
   CREATE TABLE public.crm_admins(email text PRIMARY KEY,role text CHECK(role IN ('admin','super_admin')),created_at timestamptz DEFAULT now(),added_by text);`);
  for(const file of ['006_replace_supabase_session_checks.sql','007_auth_account_provisioning.sql'])await db.exec(migration(file).replace(/ROLLBACK;\s*$/,'COMMIT;'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});sql=adapt(db);
  auth=new CustomAuthService(new AuthRepository(sql));service=new AdminAccountsService(sql);
  for(const [email,role] of [['admin@example.com','admin'],['super1@example.com','super_admin'],['super2@example.com','super_admin']]){
   await auth.createAccount(['admin'],{email,password:'Original-Password!'});await db.query('INSERT INTO public.crm_admins(email,role) VALUES($1,$2)',[email,role]);
  }
  admin=(await auth.login('admin@example.com','Original-Password!','192.0.2.1')).token;
  super1=(await auth.login('super1@example.com','Original-Password!','192.0.2.2')).token;
  super2=(await auth.login('super2@example.com','Original-Password!','192.0.2.3')).token;
 },30000);
 afterEach(async()=>{await db?.close();});
 it('creates an admin account/public user atomically without CRM credits or profiles',async()=>{
  const result=await service.addAccount(admin,{email:' New@Example.com ',password:'Six!12',role:'admin'});
  expect(result).toMatchObject({email:'new@example.com',role:'admin'});expect(result).not.toHaveProperty('password_hash');
  expect((await db.query("SELECT added_by FROM public.crm_admins WHERE email='new@example.com'")).rows).toEqual([{added_by:'admin@example.com'}]);
  expect((await db.query("SELECT tier FROM public.users WHERE email='new@example.com'")).rows).toEqual([{tier:'digital_resume'}]);
  expect((await db.query('SELECT * FROM public.digital_resume_by_crm')).rows).toEqual([]);
  expect((await auth.login('new@example.com','Six!12','192.0.2.4')).user.roles).toContain('admin');
 });
 it('reuses an existing UUID/hash/restrictions even when another password was supplied',async()=>{
  const account=await auth.createAccount(['admin'],{email:'existing@example.com',password:'Existing-Password!'});
  await db.query("UPDATE public.auth_users SET status='disabled' WHERE id=$1",[account.id]);
  const before=(await db.query('SELECT id,password_hash,status FROM public.auth_users WHERE id=$1',[account.id])).rows;
  await service.addAccount(admin,{email:'existing@example.com',password:'Ignored-Password!',role:'admin'});
  expect((await db.query('SELECT id,password_hash,status FROM public.auth_users WHERE id=$1',[account.id])).rows).toEqual(before);
  await expect(service.addAccount(admin,{email:'existing@example.com',role:'admin'})).rejects.toMatchObject({statusCode:409});
 });
 it('allows only a super-admin to grant super-admin access',async()=>{
  await expect(service.addAccount(admin,{email:'blocked@example.com',password:'New-Password!',role:'super_admin'})).rejects.toMatchObject({statusCode:403});
  expect((await db.query("SELECT id FROM public.auth_users WHERE email='blocked@example.com'")).rows).toEqual([]);
  expect(await service.addAccount(super1,{email:'allowed@example.com',password:'New-Password!',role:'super_admin'})).toMatchObject({role:'super_admin'});
 });
 it('rolls back account/public-user creation if the membership insert fails',async()=>{
  await db.exec("ALTER TABLE public.crm_admins ADD CHECK(email<>'rollback@example.com')");
  await expect(service.addAccount(admin,{email:'rollback@example.com',password:'New-Password!',role:'admin'})).rejects.toBeDefined();
  expect((await db.query("SELECT id FROM public.auth_users WHERE email='rollback@example.com'")).rows).toEqual([]);
  expect((await db.query("SELECT id FROM public.users WHERE email='rollback@example.com'")).rows).toEqual([]);
 });
 it('preserves self-demotion/no-op restrictions and immediately refreshes session roles',async()=>{
  await expect(service.changeRole(admin,'super2@example.com','admin')).rejects.toMatchObject({statusCode:403});
  await expect(service.changeRole(super1,'super1@example.com','admin')).rejects.toMatchObject({statusCode:409});
  await expect(service.changeRole(super1,'admin@example.com','admin')).rejects.toMatchObject({statusCode:409});
  await service.changeRole(super1,'admin@example.com','super_admin');expect(await service.getRole(admin)).toBe('super_admin');
  await service.changeRole(super1,'super2@example.com','admin');expect(await service.getRole(super2)).toBe('admin');
 });
 it('serializes competing demotions and never removes the last super-admin',async()=>{
  const results=await Promise.allSettled([service.changeRole(super1,'super2@example.com','admin'),service.changeRole(super2,'super1@example.com','admin')]);
  expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);
  expect((await db.query("SELECT count(*)::int AS n FROM public.crm_admins WHERE role='super_admin'")).rows[0].n).toBe(1);
 });
 it('rejects nonadmins, revoked sessions and company-address provisioning',async()=>{
  const ordinary=await auth.createAccount(['admin'],{email:'ordinary@example.com',password:'Ordinary-Password!'});
  const login=await auth.login(ordinary.email,'Ordinary-Password!','192.0.2.5');
  expect(await service.getRole(login.token)).toBeNull();await expect(service.listAccounts(login.token)).rejects.toMatchObject({statusCode:403});
  await db.exec("UPDATE public.users SET company_email='company@example.com' WHERE email='ordinary@example.com'");
  await expect(service.addAccount(admin,{email:'company@example.com',password:'New-Password!',role:'admin'})).rejects.toMatchObject({statusCode:409});
  await auth.logout(admin);await expect(service.listAccounts(admin)).rejects.toMatchObject({statusCode:401});
 });
 it('uses custom cookies/CSRF on existing URLs, rejects missing custom authority and guards the PG overview',async()=>{
  await db.exec(`ALTER TABLE public.digital_resume_by_crm ADD credits_remaining integer;
   CREATE TABLE public.profiles(id uuid,email text,tier text,credits_remaining integer,career_identity_data jsonb,tier_change_logs jsonb);
   CREATE TABLE public.job_requests(id uuid,user_id uuid,status text,resume_path text);
   CREATE TABLE public.crm_job_requests(id uuid,user_id uuid,email text,application_status text,resume_url text);
   CREATE TABLE public.recordings(id uuid,job_request_id uuid,storage_path text);
   CREATE TABLE public.crm_recordings(id uuid,job_request_id uuid,video_url text);
   CREATE TABLE public.career_identity_projects(id uuid,user_id uuid,pending_submission_id uuid,published_submission_id uuid,clarity_settings jsonb);
   CREATE TABLE public.career_identity_submissions(id uuid,project_id uuid,submitted_at timestamptz,published_at timestamptz);`);
  const options={origins:['http://localhost:5173'],secureCookies:false};let fallback=0;
  const app=express();app.use(express.json());app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));
  app.use('/api/v1/admin',createCustomAdminAccountsRouter(()=>service,()=>auth,options));
  app.use('/api/v1/admin',(_req,res)=>{fallback++;res.json({legacy:true});});
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
  const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const base=`http://127.0.0.1:${address.port}`;
   const cookie=`dr_session_dev=${super1}`;const client=createBrowserAuthClient(path=>base+path,async(input,init={})=>{
    const headers=new Headers(init.headers);headers.set('Cookie',cookie);headers.set('Origin',options.origins[0]);return fetch(input,{...init,headers});
   });
   await client.session();
   const created=await client.fetch('/api/v1/admin/accounts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'http-admin@example.com',password:'HTTP-Password!',role:'admin'})});expect(created.status).toBe(201);
   expect((await created.json() as any).data).toMatchObject({email:'http-admin@example.com',role:'admin'});
   const changed=await client.fetch('/api/v1/admin/accounts/http-admin%40example.com/role',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'super_admin'})});expect(changed.status).toBe(200);
   expect((await client.fetch('/api/v1/admin/accounts')).status).toBe(200);
   const overview=await client.fetch('/api/v1/admin/business-overview');expect(overview.status).toBe(200);expect((await overview.json() as any).data.totals.total).toBe(0);
   expect((await fetch(base+'/api/v1/admin/business-overview',{headers:{Cookie:`dr_session_dev=${admin}`}})).status).toBe(403);
   expect((await fetch(base+'/api/v1/admin/accounts',{method:'POST',headers:{Cookie:cookie,Origin:options.origins[0],'Content-Type':'application/json'},body:JSON.stringify({email:'no-csrf@example.com',password:'Password!'})})).status).toBe(403);
   expect((await fetch(base+'/api/v1/admin/accounts',{headers:{Cookie:'dr_session_dev=invalid','x-admin-email':'super1@example.com'}})).status).toBe(401);
   expect((await client.fetch('/api/v1/admin/ACCOUNTS/')).status).toBe(200);
   expect(fallback).toBe(0);
   expect((await fetch(base+'/api/v1/admin/me')).status).toBe(401);expect(fallback).toBe(0);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

});
