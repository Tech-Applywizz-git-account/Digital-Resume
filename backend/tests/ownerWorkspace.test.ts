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
  await db.exec(`CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,first_name text,last_name text,full_name text,tier text,credits_remaining integer,plan_tier text,plan_status text,updated_at timestamptz);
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
 it('edits only the owner allowlist without modifying role, tier, credits or other profiles',async()=>{
  await db.query("INSERT INTO public.profiles(id,email,first_name,tier,credits_remaining) VALUES($1,'owner@example.com','Old','career_identity',5),($2,'other@example.com','Other','digital_resume',99)",[owner,other]);
  expect((await service.getProfile(token)).email).toBe('owner@example.com');
  await service.updateProfile(token,{firstName:'New',phone:'123',bio:'Biography'});
  expect(await service.getProfile(token)).toMatchObject({first_name:'New',phone:'123',bio:'Biography',tier:'career_identity',credits_remaining:5});
  expect((await db.query('SELECT first_name,credits_remaining FROM public.profiles WHERE id=$1',[other])).rows).toEqual([{first_name:'Other',credits_remaining:99}]);
  await expect(service.updateProfile(token,{role:'admin'} as any)).rejects.toMatchObject({statusCode:422});
 });
 it('does not create missing profiles or infer product access solely from public.users',async()=>{
  await db.query("INSERT INTO public.users VALUES($1,'owner@example.com',NULL)",[owner]);
  await expect(service.getProfile(token)).rejects.toMatchObject({statusCode:404});
  expect(await service.getTier(token)).toEqual({tier:null});
  expect((await service.getPlan(token)).credits).toBe(0);
  expect((await db.query('SELECT count(*)::int AS n FROM public.profiles')).rows[0].n).toBe(0);
 });
 it('uses CRM balance/active flag before profile balance, preserving product-tier fallback',async()=>{
  await db.query("INSERT INTO public.profiles(id,email,credits_remaining,tier) VALUES($1,'owner@example.com',99,'career_identity')",[owner]);
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,'work@example.com',4,false)",[owner]);
  expect(await service.getTier(token)).toEqual({tier:'career_identity'});
  expect(await service.getPlan(token)).toMatchObject({credits:4,active:false,userInfo:{isCRMUser:true,email:'owner@example.com'}});
 });
 it('returns only owned regular jobs/latest videos and scoped analytics with text resume IDs',async()=>{
  await db.query("INSERT INTO public.job_requests VALUES($1,$2,'Own','','https://old.supabase.co/resume.pdf','recorded',now()),($3,$4,'Other','','secret.pdf','recorded',now())",[ownJob,owner,otherJob,other]);
  await db.query("INSERT INTO public.recordings VALUES($1,'older.webm',now()-interval '1 day'),($1,'latest.webm',now())",[ownJob]);
  await db.query("INSERT INTO public.resume_sessions VALUES($1,true,false,false,false),($1,false,false,false,false),($2,true,true,true,true)",[ownJob,otherJob]);
  const result=await service.getWorkspace(token);expect(result.careercasts).toHaveLength(1);
  expect(result.careercasts[0]).toMatchObject({id:ownJob,resume_path:'https://old.supabase.co/resume.pdf',recordings:[{storage_path:'latest.webm'}],view_count:2,engaged_count:1});
  expect(external).not.toHaveBeenCalled();
 });
 it('rejects contradictory CRM job ownership and ambiguous company-email fallbacks',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,'other@example.com',4,true),('other@example.com',$2,NULL,3,true)",[owner,other]);
  await db.query("INSERT INTO public.crm_job_requests VALUES($1,$2,'owner@example.com','Own','','own.pdf','draft',now()),($3,$4,'owner@example.com','Wrong','','secret.pdf','draft',now()),('33333333-3333-4333-8333-333333333333',NULL,'other@example.com','Ambiguous','','secret.pdf','draft',now())",[ownJob,owner,otherJob,other]);
  const result=await service.getWorkspace(token);expect(result.careercasts.map((row:any)=>row.id)).toEqual([ownJob]);
  expect(external.mock.calls[0][0]).not.toContain('other@example.com');
 });
 it('preserves safe unlinked CRM history and external fallback without creating a job',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,'work@example.com',4,true)",[owner]);
  external.mockResolvedValue({resumeUrl:'https://external.example/resume.pdf',portfolioUrl:'https://demo.vercel.app',name:'Owner',email:'owner@example.com'});
  const fallback=await service.getWorkspace(token);expect(fallback.careercasts[0]).toMatchObject({id:'api-resume',is_api_resume:true,resume_path:'https://external.example/resume.pdf'});
  expect((await db.query('SELECT * FROM public.crm_job_requests')).rows).toEqual([]);
  await db.query("INSERT INTO public.crm_job_requests VALUES($1,NULL,'work@example.com','Legacy','','legacy.pdf','draft',now())",[ownJob]);
  expect((await service.getHistory(token))[0]).toMatchObject({id:ownJob,resume_url:'legacy.pdf'});
 });
 it('denies revoked sessions and does not mutate storage, credits or profiles on reads',async()=>{
  await auth.logout(token);await expect(service.getWorkspace(token)).rejects.toMatchObject({statusCode:401});
  expect(external).not.toHaveBeenCalled();expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);
 });
 it('enforces owner identity and CSRF through profile/workspace/tier/history HTTP paths',async()=>{
  await db.query("INSERT INTO public.profiles(id,email,first_name,tier,credits_remaining) VALUES($1,'owner@example.com','Own','digital_resume',4),($2,'other@example.com','Private','career_identity',99)",[owner,other]);
  await db.query("INSERT INTO public.job_requests VALUES($1,$2,'Own','','own.pdf','draft',now()),($3,$4,'Private','','private.pdf','draft',now())",[ownJob,owner,otherJob,other]);
  const options={origins:['http://localhost:5173'],secureCookies:false};const app=express();app.use(express.json());
  app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));
  app.use('/api/v1/profile',createCustomProfileRouter(()=>service,()=>auth,options));
  app.use('/api/v1/workspace',createCustomWorkspaceRouter(()=>service,()=>auth,options));
  app.use('/api/v1/subscription',createCustomTierRouter(()=>service,()=>auth,options));
  app.use('/api/v1/resumes',createCustomHistoryRouter(()=>service,()=>auth,options));
  app.get('/api/v1/resumes/:castId',(_req,res)=>res.status(418).end());
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code,message:error.message}}));
  const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const base=`http://127.0.0.1:${address.port}`;const cookie=`dr_session_dev=${token}`;
   const client=createBrowserAuthClient(path=>base+path,async(input,init={})=>{const headers=new Headers(init.headers);headers.set('Cookie',cookie);headers.set('Origin',options.origins[0]);return fetch(input,{...init,headers});});
   await client.session();
   const profile=await client.fetch(`/api/v1/profile?userId=${other}`);expect((await profile.json() as any).data.email).toBe('owner@example.com');
   const edited=await client.fetch('/api/v1/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({firstName:'Updated',bio:'Own biography'})});expect(edited.status).toBe(200);
   const forbidden=await client.fetch('/api/v1/profile',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:other,credits_remaining:999,role:'admin'})});expect(forbidden.status).toBe(422);
   const workspace=await client.fetch(`/api/v1/workspace?userId=${other}`);expect((await workspace.json() as any).data.careercasts.map((row:any)=>row.id)).toEqual([ownJob]);
   expect((await(await client.fetch('/api/v1/subscription/me')).json() as any).data.tier).toBe('digital_resume');
   const history=await client.fetch(`/api/v1/resumes/history?isCRM=true&userId=${other}`);expect(history.status).toBe(200);expect((await history.json() as any).data.map((row:any)=>row.id)).toEqual([ownJob]);
   const variant=await client.fetch(`/api/v1/resumes/HISTORY/?isCRM=true&userId=${other}`);expect(variant.status).toBe(200);expect((await variant.json() as any).data.map((row:any)=>row.id)).toEqual([ownJob]);
   expect((await fetch(base+'/api/v1/profile',{method:'PUT',headers:{Cookie:cookie,Origin:options.origins[0],'Content-Type':'application/json'},body:JSON.stringify({firstName:'No CSRF'})})).status).toBe(403);
   expect((await fetch(base+'/api/v1/workspace',{headers:{'x-admin-email':'owner@example.com'}})).status).toBe(401);
   expect((await db.query('SELECT first_name,credits_remaining FROM public.profiles WHERE id=$1',[other])).rows).toEqual([{first_name:'Private',credits_remaining:99}]);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

 it('scopes analytics all-mode to owned regular and CRM resumes and denies foreign IDs',async()=>{
  await db.exec("ALTER TABLE public.resume_sessions ADD COLUMN started_at timestamptz DEFAULT now();CREATE TABLE public.resume_click_tracking(resume_id text,event_type text,clicked_at timestamptz DEFAULT now());");
  await db.query("INSERT INTO public.job_requests VALUES($1,$2,'Own','','resume.pdf','recorded',now()),($3,$4,'Other','','secret.pdf','recorded',now())",[ownJob,owner,otherJob,other]);
  await db.query("INSERT INTO public.resume_sessions(resume_id,video_clicked) VALUES($1,true),($2,true)",[ownJob,otherJob]);await db.query("INSERT INTO public.resume_click_tracking(resume_id,event_type) VALUES($1,'play_intro'),($2,'play_intro')",[ownJob,otherJob]);
  const data=await service.getAnalytics(token,'all','7d');expect(data.sessions).toHaveLength(1);expect(data.events).toHaveLength(1);expect(data.titles).toEqual({[ownJob]:'Own'});
  await expect(service.getAnalytics(token,otherJob,'all')).rejects.toMatchObject({statusCode:404});await expect(service.getAnalytics(token,ownJob,'invalid')).rejects.toMatchObject({statusCode:422});
 });

});
