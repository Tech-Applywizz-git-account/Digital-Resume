import express from 'express';
import { createServer } from 'node:http';
import { createCustomCustomersRouter } from '../src/routes/v1/customCustomers.routes.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
import { createBrowserAuthClient } from '../../src/services/browserAuthClient';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it,vi } from 'vitest';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { AdminCustomersService } from '../src/services/admin/adminCustomers.service.js';
const file=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
describe('transactional custom admin onboarding and credits',()=>{
 let db:PGlite;let sql:any;let auth:CustomAuthService;let service:AdminCustomersService;let token:string;let actor:string;
 const name=vi.fn();const mail=vi.fn();
 beforeEach(async()=>{
  db=new PGlite();await db.exec(file('schema.sql'));
  await db.exec(`CREATE TABLE public.users(id uuid PRIMARY KEY REFERENCES public.auth_users(id),email text,tier text,created_at timestamptz,last_login timestamptz,company_email text);
   CREATE TABLE public.crm_admins(email text PRIMARY KEY,role text,added_by text,created_at timestamptz DEFAULT now());
   CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES public.auth_users(id),email text,full_name text,tier text,tier_change_logs jsonb,credits_remaining integer DEFAULT 0,updated_at timestamptz DEFAULT now());
   CREATE TABLE public.digital_resume_by_crm(email text PRIMARY KEY,user_id uuid UNIQUE REFERENCES public.auth_users(id),company_application_email text,credits_remaining integer NOT NULL,added_by text,lead_name text,is_active boolean,user_created_at timestamptz DEFAULT now(),last_sync_at timestamptz DEFAULT now());
   CREATE TABLE public.crm_dashboard_stats(email text UNIQUE REFERENCES public.digital_resume_by_crm(email),user_id uuid,total_applications integer,total_recordings integer,total_resumes integer,total_views integer);
   CREATE TABLE public.crm_resumes(email text,resume_url text,resume_name text,created_at timestamptz);
   CREATE TABLE public.crm_job_requests(email text,id uuid,created_at timestamptz);
   CREATE FUNCTION public.sync_credit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE public.digital_resume_by_crm SET credits_remaining=NEW.credits_remaining WHERE user_id=NEW.id; RETURN NEW; END $$;
   CREATE TRIGGER sync_crm_credits AFTER UPDATE OF credits_remaining ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.sync_credit();`);
  await db.exec(file('006_replace_supabase_session_checks.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  await db.exec(file('007_auth_account_provisioning.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
  sql=adapt(db);auth=new CustomAuthService(new AuthRepository(sql));
  actor=(await auth.createAccount(['admin'],{email:'admin@example.com',password:'Admin-Password!'})).id;
  await db.exec("INSERT INTO public.crm_admins(email,role) VALUES('admin@example.com','admin')");
  token=(await auth.login('admin@example.com','Admin-Password!','192.0.2.1')).token;
  name.mockReset().mockResolvedValue('External CRM Name');mail.mockReset().mockResolvedValue(undefined);
  service=new AdminCustomersService(sql,{lookupName:name,sendAccessEmail:mail});
 },30000);
 afterEach(async()=>{await db?.close();});
 it('creates one account/public user, four CRM credits and zeroed stats; no profile or payment',async()=>{
  const result=await service.addCustomer(token,' Person@Example.com ');
  expect(result).toMatchObject({email:'person@example.com',isNewUser:true,emailStatus:'accepted'});
  const row=(await db.query<any>("SELECT user_id,credits_remaining,added_by,lead_name FROM public.digital_resume_by_crm")).rows[0];
  expect(row).toMatchObject({credits_remaining:4,added_by:'admin@example.com',lead_name:'External CRM Name'});
  expect((await db.query("SELECT id,tier,last_login FROM public.users WHERE email='person@example.com'")).rows).toEqual([{id:row.user_id,tier:'digital_resume',last_login:null}]);
  expect((await db.query('SELECT total_views FROM public.crm_dashboard_stats')).rows).toEqual([{total_views:0}]);
  expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);
  expect(mail).toHaveBeenCalledWith('person@example.com',expect.any(String));
  await expect(service.addCustomer(token,'person@example.com')).rejects.toMatchObject({statusCode:409});
  expect((await db.query('SELECT credits_remaining FROM public.digital_resume_by_crm')).rows).toEqual([{credits_remaining:4}]);expect(mail).toHaveBeenCalledTimes(1);
 });
 it('reuses the existing UUID/hash and sends an existing-password notification',async()=>{
  const account=await auth.createAccount(['admin'],{email:'existing@example.com',password:'Original-Password!'});
  const before=(await db.query('SELECT password_hash FROM public.auth_users WHERE id=$1',[account.id])).rows;
  const result=await service.addCustomer(token,'existing@example.com');expect(result.isNewUser).toBe(false);
  expect((await db.query('SELECT password_hash FROM public.auth_users WHERE id=$1',[account.id])).rows).toEqual(before);
  expect(mail).toHaveBeenCalledWith('existing@example.com',undefined);
  expect((await db.query('SELECT user_id FROM public.digital_resume_by_crm')).rows).toEqual([{user_id:account.id}]);
 });
 it('does not reactivate a restricted existing auth account or change its password',async()=>{
  const account=await auth.createAccount(['admin'],{email:'disabled@example.com',password:'Existing-Password!'});
  await db.query("UPDATE public.auth_users SET status='disabled',disabled_until=now()+interval '1 day' WHERE id=$1",[account.id]);
  await service.addCustomer(token,'disabled@example.com');
  expect((await db.query('SELECT status FROM public.auth_users WHERE id=$1',[account.id])).rows).toEqual([{status:'disabled'}]);
  await expect(auth.login('disabled@example.com','Existing-Password!','192.0.2.40')).rejects.toMatchObject({statusCode:401});
 });
 it('does not grant credits twice on retries and does not send mail when the stats insert fails',async()=>{
  await db.exec('ALTER TABLE public.crm_dashboard_stats ADD CHECK(total_views<0)');
  await expect(service.addCustomer(token,'rollback@example.com')).rejects.toBeDefined();
  expect((await db.query("SELECT id FROM public.auth_users WHERE email='rollback@example.com'")).rows).toEqual([]);
  expect((await db.query('SELECT * FROM public.digital_resume_by_crm')).rows).toEqual([]);expect(mail).not.toHaveBeenCalled();
 });
 it('rejects nonadmins, revoked sessions and company-email collisions',async()=>{
  const ordinary=await auth.createAccount(['admin'],{email:'ordinary@example.com',password:'Ordinary-Password!'});
  const login=await auth.login(ordinary.email,'Ordinary-Password!','192.0.2.2');
  await expect(service.addCustomer(login.token,'blocked@example.com')).rejects.toMatchObject({statusCode:403});
  expect(name).not.toHaveBeenCalled();
  await service.addCustomer(token,'owner@example.com');
  await db.exec("UPDATE public.digital_resume_by_crm SET company_application_email='work@example.com'");
  await expect(service.addCustomer(token,'work@example.com')).rejects.toMatchObject({statusCode:409});
  await auth.logout(token);await expect(service.addCustomer(token,'revoked@example.com')).rejects.toMatchObject({statusCode:401});
 });
 it('sets absolute balances in CRM and profile without granting or creating a profile',async()=>{
  await service.addCustomer(token,'credits@example.com');
  await db.exec("INSERT INTO public.profiles(id,email,credits_remaining) SELECT id,email,2 FROM public.auth_users WHERE email='credits@example.com'");
  await service.setCredits(token,'credits@example.com',8);await service.setCredits(token,'credits@example.com',8);
  expect((await db.query('SELECT credits_remaining FROM public.digital_resume_by_crm')).rows).toEqual([{credits_remaining:8}]);
  expect((await db.query('SELECT credits_remaining FROM public.profiles')).rows).toEqual([{credits_remaining:8}]);
  await expect(service.setCredits(token,'credits@example.com',-1)).rejects.toMatchObject({statusCode:422});
  await service.addCustomer(token,'no-profile@example.com');await service.setCredits(token,'no-profile@example.com',0);
  expect((await db.query('SELECT count(*)::int AS n FROM public.profiles')).rows[0]).toEqual({n:1});
 });
 it('keeps account creation on name/mail failures and reports mail honestly',async()=>{
  name.mockRejectedValueOnce(new Error('CRM down'));mail.mockRejectedValueOnce(new Error('Mail down'));
  expect(await service.addCustomer(token,'failure@example.com')).toMatchObject({emailStatus:'failed'});
  expect((await db.query('SELECT credits_remaining FROM public.digital_resume_by_crm')).rows).toEqual([{credits_remaining:4}]);
 });
 it('enforces cookie/CSRF/admin boundaries through the browser client and HTTP routes',async()=>{
  const origin='http://localhost:5173';const options={origins:[origin],secureCookies:false};
  const app=express();app.use(express.json());app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));
  app.use('/api/v1/admin/customers',createCustomCustomersRouter(()=>service,()=>auth,options));
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code,message:error.message}}));
  const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('Missing HTTP address');const base=`http://127.0.0.1:${address.port}`;
   const direct=(path:string,init:RequestInit={})=>fetch(base+path,init);
   expect((await direct('/api/v1/admin/customers',{headers:{'x-admin-email':'admin@example.com'}})).status).toBe(401);
   const cookie=`dr_session_dev=${token}`;
   expect((await direct('/api/v1/admin/customers',{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:'no-csrf@example.com'})})).status).toBe(403);
   const transport:typeof fetch=async(input,init={})=>{
    const headers=new Headers(init.headers);headers.set('Cookie',cookie);headers.set('Origin',origin);return fetch(input,{...init,headers});
   };
   const client=createBrowserAuthClient(path=>base+path,transport);await client.session();
   const create=await client.fetch('/api/v1/admin/customers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'http-new@example.com'})});
   expect(create.status).toBe(201);expect((await create.json() as any).data).toMatchObject({isNewUser:true,emailStatus:'accepted'});
   const list=await client.fetch('/api/v1/admin/customers');expect(list.status).toBe(200);expect((await list.json() as any).data).toHaveLength(1);
   const patch=await client.fetch('/api/v1/admin/customers/http-new%40example.com/credits',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({credits:7})});expect(patch.status).toBe(200);
   const forged=await client.fetch('/api/v1/admin/customers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'injected@example.com',credits:999,added_by:'super@example.com'})});expect(forged.status).toBe(422);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

});
