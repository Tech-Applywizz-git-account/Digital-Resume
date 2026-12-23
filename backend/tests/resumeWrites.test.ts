import express from 'express';
import { createServer } from 'node:http';
import { createCustomResumeWritesRouter } from '../src/routes/v1/customResumeWrites.routes.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
import { createBrowserAuthClient } from '../../src/services/browserAuthClient';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it,vi } from 'vitest';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { ResumeWriteService } from '../src/services/resume/resumeWrite.service.js';
const file=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
const requestId='11111111-1111-4111-8111-111111111111';
const pdf=Buffer.from('%PDF-1.7\nsynthetic test');
describe('PostgreSQL resume write pipeline with existing storage',()=>{
 let db:PGlite;let sql:any;let auth:CustomAuthService;let service:ResumeWriteService;let token:string;let owner:string;let other:string;
 const upload=vi.fn();const remove=vi.fn();const resolve=vi.fn();
 beforeEach(async()=>{
  db=new PGlite();await db.exec(file('schema.sql'));
  await db.exec(`CREATE TABLE public.users(id uuid,email text,company_email text);
   CREATE TABLE public.digital_resume_by_crm(email text PRIMARY KEY,user_id uuid,company_application_email text,credits_remaining integer,is_active boolean);
   CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text UNIQUE,credits_remaining integer NOT NULL DEFAULT 0,plan_tier text DEFAULT 'free',plan_status text DEFAULT 'active',career_identity_data jsonb);
   CREATE TABLE public.job_requests(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES public.profiles(id),email text,job_title text NOT NULL,job_description text,resume_path text,resume_original_name text,status text DEFAULT 'draft',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
   CREATE TABLE public.crm_job_requests(id uuid PRIMARY KEY,user_id uuid,email text REFERENCES public.digital_resume_by_crm(email),job_title text,job_description text,resume_url text,application_status text DEFAULT 'draft',created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
   CREATE TABLE public.crm_resumes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),email text,user_id uuid,resume_name text,resume_url text,file_type text,file_size bigint);
   CREATE TABLE public.career_identity_projects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE,pending_submission_id uuid,published_submission_id uuid);
   CREATE TABLE public.career_identity_submissions(project_id uuid,workflow_status text);`);
  await db.exec(file('006_replace_supabase_session_checks.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});sql=adapt(db);
  auth=new CustomAuthService(new AuthRepository(sql));owner=(await auth.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'})).id;
  other=(await auth.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;
  token=(await auth.login('owner@example.com','Owner-Password!','192.0.2.1')).token;
  upload.mockReset().mockImplementation(async(_bucket,path)=>path);remove.mockReset().mockResolvedValue(undefined);resolve.mockReset().mockImplementation((path,bucket)=>`https://storage.example/${bucket}/${path}`);
  service=new ResumeWriteService(sql,{uploadFile:upload,removeFile:remove,resolvePublicUrl:resolve});
 },30000);
 afterEach(async()=>{await db?.close();});
 const create=()=>service.createJobRequest(token,{jobTitle:'My Resume',jobDescription:'Description',requestId});
 const send=(id:string,replace=false)=>service.uploadResume(token,{jobRequestId:id,replace,fileBuffer:pdf,originalName:'Resume.pdf',mimeType:'application/pdf'});
 it('creates regular drafts/profile once, preserves three initial credits and deduplicates a create retry',async()=>{
  expect(await create()).toEqual({id:requestId});expect(await create()).toEqual({id:requestId});
  expect((await db.query('SELECT count(*)::int AS n FROM public.job_requests')).rows[0].n).toBe(1);
  expect((await db.query('SELECT credits_remaining,plan_tier,plan_status FROM public.profiles')).rows).toEqual([{credits_remaining:3,plan_tier:'free',plan_status:'active'}]);
  await db.query('UPDATE public.profiles SET credits_remaining=1 WHERE id=$1',[owner]);
  await service.createJobRequest(token,{jobTitle:'Another',jobDescription:'Another'});
  expect((await db.query('SELECT credits_remaining FROM public.profiles')).rows[0].credits_remaining).toBe(1);
  await expect(service.createJobRequest(token,{jobTitle:'Different',jobDescription:'Description',requestId})).rejects.toMatchObject({statusCode:409});
 });
 it('normalizes retry UUIDs before locking and rejects cross-table reuse of the same ID',async()=>{
  const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';const input={jobTitle:'Case test',jobDescription:'Description',requestId:id.toUpperCase()};
  expect(await service.createJobRequest(token,input)).toEqual({id});
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('other@example.com',$1,NULL,4,true)",[other]);
  const otherToken=(await auth.login('other@example.com','Other-Password!','192.0.2.6')).token;
  await expect(service.createJobRequest(otherToken,{...input,requestId:id})).rejects.toMatchObject({statusCode:409});
  expect((await db.query('SELECT * FROM public.crm_job_requests')).rows).toEqual([]);
 });
 it('creates CRM drafts with the linked primary CRM email without changing balance or creating a profile',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,'work@example.com',4,true)",[owner]);
  await create();expect((await db.query('SELECT email,user_id,application_status FROM public.crm_job_requests')).rows).toEqual([{email:'owner@example.com',user_id:owner,application_status:'draft'}]);
  expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);expect((await db.query('SELECT credits_remaining FROM public.digital_resume_by_crm')).rows[0].credits_remaining).toBe(4);
 });
 it('rolls back first-profile credits when draft creation fails',async()=>{
  await db.exec("ALTER TABLE public.job_requests ADD CHECK(job_title<>'My Resume')");await expect(create()).rejects.toBeDefined();
  expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);
 });
 it('rejects invalid PDFs and unauthorized jobs before touching storage',async()=>{
  await create();
  await expect(service.uploadResume(token,{jobRequestId:requestId,fileBuffer:Buffer.from('not pdf'),originalName:'bad.pdf',mimeType:'application/pdf'})).rejects.toMatchObject({statusCode:415});
  await expect(service.uploadResume(token,{jobRequestId:requestId,fileBuffer:Buffer.alloc(10*1024*1024+1),originalName:'huge.pdf',mimeType:'application/pdf'})).rejects.toMatchObject({statusCode:413});
  await db.query('UPDATE public.job_requests SET user_id=$2 WHERE id=$1',[requestId,owner]);
  const foreign=(await auth.login('other@example.com','Other-Password!','192.0.2.2')).token;
  await expect(service.uploadResume(foreign,{jobRequestId:requestId,fileBuffer:pdf,originalName:'bad.pdf',mimeType:'application/pdf'})).rejects.toMatchObject({statusCode:404});
  expect(upload).not.toHaveBeenCalled();
 });
 it('uploads into the existing bucket, preserves recorded status on replace and edits only the owned description',async()=>{
  await create();const first=await send(requestId);expect(upload.mock.calls[0][0]).toBe('resumes');
  expect((await db.query('SELECT resume_path,status FROM public.job_requests')).rows).toEqual([{resume_path:first.resumeUrl,status:'ready'}]);
  await db.query("UPDATE public.job_requests SET status='recorded' WHERE id=$1",[requestId]);
  const replacement=await send(requestId,true);expect(replacement.resumeUrl).not.toBe(first.resumeUrl);
  expect((await db.query('SELECT status,resume_original_name FROM public.job_requests')).rows).toEqual([{status:'recorded',resume_original_name:'Resume.pdf'}]);
  await service.updateDescription(token,requestId,'Changed description');expect((await db.query('SELECT job_description FROM public.job_requests')).rows[0].job_description).toBe('Changed description');
  expect((await db.query('SELECT credits_remaining FROM public.profiles')).rows[0].credits_remaining).toBe(3);expect(remove).not.toHaveBeenCalled();
 });
 it('commits CRM replacement history with the URL, and cleans only the new object if history fails',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,NULL,4,true)",[owner]);await create();const first=await send(requestId);
  await db.query("UPDATE public.crm_job_requests SET application_status='recorded'");const replaced=await send(requestId,true);
  expect(upload.mock.calls[0][0]).toBe('CRM_users_resumes');expect((await db.query('SELECT resume_url FROM public.crm_resumes')).rows).toEqual([{resume_url:replaced.resumeUrl}]);
  await db.exec('ALTER TABLE public.crm_resumes ADD CHECK(file_size<0) NOT VALID');await expect(send(requestId,true)).rejects.toBeDefined();
  expect((await db.query('SELECT resume_url,application_status FROM public.crm_job_requests')).rows).toEqual([{resume_url:replaced.resumeUrl,application_status:'recorded'}]);
  expect(remove).toHaveBeenCalledTimes(1);expect(remove.mock.calls[0][1]).not.toContain(first.resumeUrl);expect(remove.mock.calls[0][1]).toBe(upload.mock.calls[2][1]);
 });
 it('rechecks ownership/session after storage and compensates without changing the old URL',async()=>{
  await create();const first=await send(requestId);
  upload.mockImplementationOnce(async(_bucket,path)=>{await auth.logout(token);return path;});
  await expect(send(requestId,true)).rejects.toMatchObject({statusCode:401});
  expect((await db.query('SELECT resume_path FROM public.job_requests')).rows).toEqual([{resume_path:first.resumeUrl}]);expect(remove).toHaveBeenCalledTimes(1);
 });
 it('detects a concurrent replacement rather than overwriting it',async()=>{
  await create();await send(requestId);
  upload.mockImplementationOnce(async(_bucket,path)=>{await db.query("UPDATE public.job_requests SET resume_path='https://newer.example/resume.pdf'");return path;});
  await expect(send(requestId,true)).rejects.toMatchObject({statusCode:409});
  expect((await db.query('SELECT resume_path FROM public.job_requests')).rows).toEqual([{resume_path:'https://newer.example/resume.pdf'}]);expect(remove).toHaveBeenCalledTimes(1);
 });
 it('keeps an uploaded object when commit acknowledgement is uncertain',async()=>{
  await create();let transactions=0;
  const uncertain={...sql,transaction:async(work:any)=>{const result=await sql.transaction(work);if(++transactions===2)throw Object.assign(new Error('ACK lost'),{code:'ECONNRESET'});return result;}};
  const target=new ResumeWriteService(uncertain,{uploadFile:upload,removeFile:remove,resolvePublicUrl:resolve});
  await expect(target.uploadResume(token,{jobRequestId:requestId,fileBuffer:pdf,originalName:'Resume.pdf',mimeType:'application/pdf'})).rejects.toMatchObject({statusCode:503});
  expect(remove).not.toHaveBeenCalled();expect((await db.query('SELECT resume_path FROM public.job_requests')).rows[0].resume_path).toMatch(/^https:/);
 });
 it('does not create free regular credits for a CRM record with a missing user link',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',NULL,NULL,4,true)");
  await expect(create()).rejects.toMatchObject({statusCode:409});expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);
 });
 it('does not let a supplied request UUID shadow another owner across job tables',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('other@example.com',$1,NULL,4,true)",[other]);
  await db.query("INSERT INTO public.crm_job_requests(id,user_id,email,job_title,job_description) VALUES($1,$2,'other@example.com','Private','Private')",[requestId,other]);
  await expect(create()).rejects.toMatchObject({statusCode:409});expect((await db.query('SELECT * FROM public.job_requests')).rows).toEqual([]);expect((await db.query('SELECT * FROM public.profiles')).rows).toEqual([]);
 });
 it('honors legacy editing freeze while allowing versioned pending edits and retaining their old assets',async()=>{
  await create();await db.query("UPDATE public.profiles SET career_identity_data='{\"workflowStatus\":\"in_progress\"}'::jsonb");
  await expect(send(requestId,true)).rejects.toMatchObject({statusCode:409});expect(upload).not.toHaveBeenCalled();
  await db.query("INSERT INTO public.career_identity_projects(user_id,pending_submission_id) VALUES($1,'22222222-2222-4222-8222-222222222222')",[owner]);
  await send(requestId,true);expect(upload).toHaveBeenCalledTimes(1);expect(remove).not.toHaveBeenCalled();
 });
 it('cleans an attempted new object on storage failure without touching database references',async()=>{
  await create();upload.mockRejectedValueOnce(new Error('storage failure'));
  await expect(send(requestId)).rejects.toMatchObject({statusCode:503});expect(remove).toHaveBeenCalledTimes(1);
  expect((await db.query('SELECT resume_path,status FROM public.job_requests')).rows).toEqual([{resume_path:null,status:'draft'}]);
 });

 it('enforces cookie/CSRF, multipart validation and owner checks through existing HTTP URLs',async()=>{
  const options={origins:['http://localhost:5173'],secureCookies:false};let fallback=0;
  const app=express();app.use(express.json());app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));
  app.use('/api/v1/resumes',createCustomResumeWritesRouter(()=>service,()=>auth,options));
  app.use('/api/v1/resumes',(_req,res)=>{fallback++;res.status(401).end();});
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
  const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const base=`http://127.0.0.1:${address.port}`;const cookie=`dr_session_dev=${token}`;
   const client=createBrowserAuthClient(path=>base+path,async(input,init={})=>{const headers=new Headers(init.headers);headers.set('Cookie',cookie);headers.set('Origin',options.origins[0]);return fetch(input,{...init,headers});});await client.session();
   const body={jobTitle:'My Resume',jobDescription:'Description',requestId};
   for(let i=0;i<2;i++)expect((await client.fetch('/api/v1/resumes/CREATE-JOB-REQUEST/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status).toBe(201);
   expect((await db.query('SELECT count(*)::int AS n FROM public.job_requests')).rows[0].n).toBe(1);
   const form=new FormData();form.set('jobRequestId',requestId);form.set('file',new Blob([new Uint8Array(pdf)],{type:'application/pdf'}),'Resume.pdf');
   const uploaded=await client.fetch('/api/v1/resumes/UPLOAD/',{method:'POST',body:form});expect(uploaded.status).toBe(201);expect((await uploaded.json() as any).data.resumeUrl).toMatch(/^https:/);
   const edited=await client.fetch(`/api/v1/resumes/${requestId}/DESCRIPTION/`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobDescription:'Edited'})});expect(edited.status).toBe(200);
   await db.exec(file('010_script_regeneration.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
   const {createScriptClient}=await import('../../src/services/scriptClient');const scripts=createScriptClient((url,init)=>client.fetch(url,init),path=>path);
   expect(await scripts.context(requestId)).toMatchObject({ownerId:owner,description:'Edited'});
   expect(await scripts.save(requestId,{script:'Hello via HTTP',speed:1.3,regenerate:true,expectedDescription:'Edited'})).toMatchObject({description:'[[SPEED:1.3]] Hello via HTTP',regenerateCount:1});
   await db.exec('CREATE TABLE public.portfolio_settings(user_id text,request_id text,email text,url text,created_at timestamptz DEFAULT now());ALTER TABLE public.job_requests ADD COLUMN vercel_portfolio_url text;');
   expect((await client.fetch(`/api/v1/resumes/${requestId}/PORTFOLIO/`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://portfolio.example/owned'})})).status).toBe(200);
   const forged=await client.fetch('/api/v1/resumes/create-job-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,userId:other,isCRM:true})});expect(forged.status).toBe(422);
   const invalid=new FormData();invalid.set('jobRequestId',requestId);invalid.set('file',new Blob(['not a pdf'],{type:'application/pdf'}),'Fake.pdf');expect((await client.fetch('/api/v1/resumes/upload',{method:'POST',body:invalid})).status).toBe(415);
   expect((await fetch(base+`/api/v1/resumes/${requestId}/description`,{method:'PUT',headers:{Cookie:cookie,Origin:options.origins[0],'Content-Type':'application/json'},body:JSON.stringify({jobDescription:'No CSRF'})})).status).toBe(403);
   expect((await fetch(base+'/api/v1/resumes/upload',{method:'POST',headers:{Cookie:'dr_session_dev=invalid','x-admin-email':'owner@example.com'}})).status).toBe(401);
   expect(fallback).toBe(0);expect(upload).toHaveBeenCalledTimes(1);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

 it('saves owner scripts with speed and increments regeneration atomically without changing status or credits',async()=>{
  await create();await db.exec(file('010_script_regeneration.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  expect(await service.getScript(token,requestId)).toMatchObject({ownerId:owner,description:'Description',regenerateCount:0});
  const saved=await service.saveScript(token,requestId,{script:'Hello world',speed:1.2,regenerate:true,expectedDescription:'Description'});
  expect(saved).toMatchObject({description:'[[SPEED:1.2]] Hello world',regenerateCount:1});
  await expect(service.saveScript(token,requestId,{script:'Stale script',speed:1,regenerate:true,expectedDescription:'Description'})).rejects.toMatchObject({statusCode:409});
  expect((await db.query('SELECT credits_remaining FROM public.profiles')).rows[0].credits_remaining).toBe(3);expect((await db.query('SELECT status FROM public.job_requests')).rows[0].status).toBe('draft');
  const foreign=(await auth.login('other@example.com','Other-Password!','192.0.2.8')).token;await expect(service.getScript(foreign,requestId)).rejects.toMatchObject({statusCode:404});
  await expect(service.saveScript(token,requestId,{script:'Bad speed',speed:3,regenerate:false,expectedDescription:saved.description})).rejects.toMatchObject({statusCode:422});
 });

 it('updates only the authenticated owner request portfolio and rejects foreign rows',async()=>{
  await create();await db.exec('CREATE TABLE public.portfolio_settings(user_id text,request_id text,email text,url text,created_at timestamptz DEFAULT now());ALTER TABLE public.job_requests ADD COLUMN vercel_portfolio_url text;');
  expect(await service.savePortfolio(token,requestId,'https://portfolio.example/owner')).toEqual({url:'https://portfolio.example/owner'});
  expect((await db.query('SELECT user_id,request_id,url FROM public.portfolio_settings')).rows).toEqual([{user_id:owner,request_id:requestId,url:'https://portfolio.example/owner'}]);
  expect((await db.query('SELECT credits_remaining FROM public.profiles')).rows[0].credits_remaining).toBe(3);
  await db.query('UPDATE public.portfolio_settings SET user_id=$1',[other]);await expect(service.savePortfolio(token,requestId,'https://changed.example')).rejects.toMatchObject({statusCode:409});
  await expect(service.savePortfolio(token,requestId,'javascript:alert(1)')).rejects.toMatchObject({statusCode:422});
  const foreign=(await auth.login('other@example.com','Other-Password!','192.0.2.7')).token;await expect(service.savePortfolio(foreign,requestId,'https://foreign.example')).rejects.toMatchObject({statusCode:404});
 });

});
