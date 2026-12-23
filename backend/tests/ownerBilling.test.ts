import { OwnerDirectoryService } from '../src/services/profile/ownerDirectory.service.js';
import { OwnerBillingService } from '../src/services/profile/ownerBilling.service.js';
import { createCustomBillingRouter } from '../src/routes/v1/customBilling.routes.js';
import express from 'express';
import { createServer } from 'node:http';
import { createCustomProfileRouter,createCustomWorkspaceRouter,createCustomTierRouter,createCustomHistoryRouter } from '../src/routes/v1/customOwner.routes.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
import { createBrowserAuthClient } from '../../src/services/browserAuthClient';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it,vi } from 'vitest';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { OwnerWorkspaceService } from '../src/services/profile/ownerWorkspace.service.js';
const sqlFile=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
const ownJob='11111111-1111-4111-8111-111111111111',otherJob='22222222-2222-4222-8222-222222222222';
describe('session-owned profile and resume workspace',()=>{
 let db:PGlite;let auth:CustomAuthService;let service:OwnerWorkspaceService;let token:string;let owner:string;let other:string;let adapter:any;
 const external=vi.fn();
 beforeEach(async()=>{
  db=new PGlite();await db.exec(sqlFile('schema.sql'));
  await db.exec(`CREATE TABLE public.payment_details(id uuid,user_id uuid,amount numeric,currency text,created_at timestamptz,finished_at timestamptz,status text,transaction_id text,paypal_order_id text,payment_mode text,paypal_capture_raw jsonb);
   CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,first_name text,last_name text,full_name text,tier text,credits_remaining integer,plan_tier text,plan_status text,updated_at timestamptz);
   CREATE TABLE public.users(id uuid,email text,company_email text);
   CREATE TABLE public.digital_resume_by_crm(email text,user_id uuid,company_application_email text,credits_remaining integer,is_active boolean);
   CREATE TABLE public.portfolio_settings(user_id text,url text,created_at timestamptz DEFAULT now());
   CREATE TABLE public.job_requests(id uuid,user_id uuid,job_title text,job_description text,resume_path text,status text,created_at timestamptz);
   CREATE TABLE public.crm_job_requests(id uuid,user_id uuid,email text,job_title text,job_description text,resume_url text,application_status text,created_at timestamptz);
   CREATE TABLE public.recordings(job_request_id uuid,storage_path text,created_at timestamptz);
   CREATE TABLE public.crm_recordings(job_request_id uuid,user_id uuid,video_url text,created_at timestamptz);
   CREATE TABLE public.resume_sessions(resume_id text,video_clicked boolean,chat_opened boolean,pdf_downloaded boolean,portfolio_clicked boolean);`);
  await db.exec(sqlFile('008_existing_profile_fields.sql'));
  expect((await db.query("SELECT column_name FROM information_schema.columns WHERE table_name='profiles' AND column_name='phone'")).rows).toEqual([]);
  for(const file of ['006_replace_supabase_session_checks.sql','008_existing_profile_fields.sql'])await db.exec(sqlFile(file).replace(/ROLLBACK;\s*$/,'COMMIT;'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});adapter=adapt(db);
  auth=new CustomAuthService(new AuthRepository(adapter));owner=(await auth.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'})).id;
  other=(await auth.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;
  token=(await auth.login('owner@example.com','Owner-Password!','192.0.2.1')).token;
  external.mockReset().mockResolvedValue(null);service=new OwnerWorkspaceService(adapter,{lookupExternal:external,resolveVideo:(path:string)=>path});
 },30000);
 afterEach(async()=>{await db?.close();});
 it('scopes payment DTO and counts to authenticated owner over HTTP and rejects forged/revoked sessions',async()=>{
  const billing=new OwnerBillingService(adapter);
  await db.query("INSERT INTO public.profiles(id,credits_remaining) VALUES($1,7),($2,99)",[owner,other]);
  await db.query("INSERT INTO public.job_requests(id,user_id) VALUES($1,$2),($3,$4)",[ownJob,owner,otherJob,other]);
  await db.query("INSERT INTO public.payment_details VALUES($1,$2,9.99,'USD',now(),NULL,'completed','own-transaction',NULL,'paypal','{\"secret\":true}'),($3,$4,99,'USD',now(),NULL,'completed','private-transaction',NULL,'paypal','{}')",[ownJob,owner,otherJob,other]);
  const options={origins:['http://localhost:5173'],secureCookies:false};const app=express();app.use(express.json());
  app.use('/api/v1/billing',createCustomBillingRouter(()=>billing,()=>auth,options));
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
  const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const base=`http://127.0.0.1:${address.port}/api/v1/billing`;const headers={Cookie:`dr_session_dev=${token}`};
   const response=await fetch(`${base}?userId=${other}`,{headers});expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('no-store');
   const result=await response.json() as any;expect(result.data).toMatchObject({credits:7,usageCount:1,payments:[{id:ownJob,amount:9.99,transaction_id:'own-transaction'}]});expect(result.data.payments).toHaveLength(1);expect(result.data.payments[0]).not.toHaveProperty('paypal_capture_raw');
   expect((await fetch(base,{headers:{'x-admin-email':'owner@example.com'}})).status).toBe(401);
   expect((await fetch(base,{method:'POST',headers})).status).toBe(403);
   await auth.logout(token);expect((await fetch(base,{headers})).status).toBe(401);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
  expect((await db.query('SELECT credits_remaining FROM public.profiles WHERE id=$1',[other])).rows[0].credits_remaining).toBe(99);
 });
 it('returns a setup error instead of concealing an absent billing table',async()=>{
  await db.exec('DROP TABLE public.payment_details');
  await expect(new OwnerBillingService(adapter).getBilling(token)).rejects.toMatchObject({statusCode:503,code:'OWNER_SCHEMA_SETUP_REQUIRED'});
 });
 it('reads embedded billing when optional receipt columns are absent',async()=>{
  await db.exec('ALTER TABLE public.payment_details DROP COLUMN finished_at,DROP COLUMN transaction_id,DROP COLUMN paypal_order_id,DROP COLUMN payment_mode');
  await db.query("INSERT INTO public.payment_details(id,user_id,amount,currency,created_at,status) VALUES($1,$2,9.99,'USD',now(),'completed')",[ownJob,owner]);
  const result=await new OwnerBillingService(adapter).getBilling(token);
  expect(result.payments).toHaveLength(1);expect(result.payments[0]).toMatchObject({amount:9.99,finished_at:null,transaction_id:null,paypal_order_id:null,payment_mode:null});
 });

 it('reads embedded shared directory with exact company matching and a restricted DTO',async()=>{
  await db.exec(`CREATE TABLE public."HR_emails"("Company Name" text,"HR Email" text,private_notes text);
   INSERT INTO public."HR_emails" VALUES('Acme','hr@acme.example','private'),('Acme Tools','jobs@tools.example','private'),('100% Inc','team@percent.example','private');`);
  const directory=new OwnerDirectoryService(adapter);
  expect(await directory.read(token,'acme')).toEqual([{companyName:'Acme',email:'hr@acme.example'}]);
  expect(await directory.read(token,'%')).toEqual([]);
  expect(await directory.read(token,'100% Inc')).toEqual([{companyName:'100% Inc',email:'team@percent.example'}]);
  expect((await directory.read(token))).toHaveLength(3);
  await expect(directory.read(token,'x'.repeat(501))).rejects.toMatchObject({statusCode:422});
  await auth.logout(token);await expect(directory.read(token)).rejects.toMatchObject({statusCode:401});
 });
 it('reads embedded imported directory aliases without leaking extra fields',async()=>{
  await db.exec(`CREATE TABLE public."HR_emails"(company_name text,email_address text,private_notes text);
   INSERT INTO public."HR_emails" VALUES('Example','hr@example.com','private'),('','no@example.com','private');`);
  expect(await new OwnerDirectoryService(adapter).read(token)).toEqual([{companyName:'Example',email:'hr@example.com'}]);
 });

});
