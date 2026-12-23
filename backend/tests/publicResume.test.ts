import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {PublicResumeService} from '../src/services/resume/publicResume.service.js';
const job='11111111-1111-4111-8111-111111111111',owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
describe('PostgreSQL public resume resolver',()=>{
 let db:PGlite;let service:PublicResumeService;const external=vi.fn();
 beforeEach(async()=>{db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));await db.exec(`
  CREATE TABLE public.users(id uuid,email text,company_email text);
  CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,first_name text,last_name text,full_name text,tier text);
  CREATE TABLE public.digital_resume_by_crm(user_id uuid,email text,company_application_email text,lead_name text,credits_remaining integer,is_active boolean);
  CREATE TABLE public.job_requests(id uuid PRIMARY KEY,user_id uuid,email text,job_title text,resume_path text,resume_original_name text,vercel_portfolio_url text);
  CREATE TABLE public.crm_job_requests(id uuid PRIMARY KEY,user_id uuid,email text,job_title text,resume_url text);
  CREATE TABLE public.recordings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_request_id uuid,storage_path text,created_at timestamptz DEFAULT now());
  CREATE TABLE public.crm_recordings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_request_id uuid,user_id uuid,email text,video_url text,created_at timestamptz DEFAULT now());
  CREATE TABLE public.portfolio_settings(id uuid DEFAULT gen_random_uuid(),user_id text,request_id text,email text,url text,created_at timestamptz DEFAULT now());`);
  await db.query("INSERT INTO public.auth_users(id,email,status) VALUES($1,'owner@example.com','active'),($2,'other@example.com','active')",[owner,other]);
  await db.query("INSERT INTO public.profiles VALUES($1,'owner@example.com','Owner','Person','Owner Person','career_identity')",[owner]);
  await db.query("INSERT INTO public.job_requests VALUES($1,$2,'owner@example.com','Engineer','owner/resume.pdf','Original.pdf',NULL)",[job,owner]);
  external.mockReset().mockResolvedValue(null);const sql:any={query:(text:string,values?:unknown[])=>db.query(text,values),transaction:(work:any)=>db.transaction(tx=>work({query:(text:string,values?:unknown[])=>tx.query(text,values)}))};
  service=new PublicResumeService(sql,{lookupExternal:external,resolveAsset:(path,bucket)=>path.startsWith('https:')?path:`https://storage.example/${bucket}/${path}`});
 },30000);
 afterEach(async()=>{await db.close();});
 it('resolves public UUID assets and request portfolio without auth or exposing private rows',async()=>{
  await db.query("INSERT INTO public.recordings(job_request_id,storage_path) VALUES($1,'owner/video.webm')",[job]);
  await db.query("INSERT INTO public.portfolio_settings(user_id,request_id,url) VALUES($1,$2,'https://portfolio.example/owner')",[owner,job]);
  const data=await service.resolve(job);expect(data).toMatchObject({castId:job,userId:owner,candidateName:'Owner Person',resumeUrl:'https://storage.example/resumes/owner/resume.pdf',videoUrl:'https://storage.example/recordings/owner/video.webm',portfolioUrl:'https://portfolio.example/owner',tier:'career_identity',fileName:'Original.pdf'});
  expect(data).not.toHaveProperty('password_hash');expect(data).not.toHaveProperty('credits_remaining');expect(external).not.toHaveBeenCalled();
 });
 it('never selects recordings or portfolios with contradictory owner IDs',async()=>{
  await db.query("INSERT INTO public.crm_recordings(job_request_id,user_id,email,video_url) VALUES($1,$2,'other@example.com','https://wrong.example/video')",[job,other]);
  await db.query("INSERT INTO public.portfolio_settings(user_id,request_id,url) VALUES($1,$2,'https://wrong.example/portfolio')",[other,job]);
  const data=await service.resolve(job);expect(data.videoUrl).toBeNull();expect(data.portfolioUrl).toBeNull();
 });
 it('uses external fallback only for safe owner emails and does not mutate database references',async()=>{
  await db.query('UPDATE public.job_requests SET resume_path=NULL');external.mockResolvedValue({email:'owner@example.com',resumeUrl:'https://crm.example/resume.pdf',portfolioUrl:'https://crm.example/portfolio',name:'CRM Name'});
  const data=await service.resolve(job);expect(data.resumeUrl).toBe('https://crm.example/resume.pdf');expect(external).toHaveBeenCalledWith(['owner@example.com']);expect((await db.query('SELECT resume_path FROM public.job_requests')).rows[0].resume_path).toBeNull();
 });
 it('rejects ambiguous cross-table IDs and invalid IDs rather than falling back to browser caches',async()=>{
  await db.query("INSERT INTO public.crm_job_requests VALUES($1,$2,'other@example.com','Other',NULL)",[job,other]);await expect(service.resolve(job)).rejects.toMatchObject({statusCode:409});await expect(service.resolve('invalid')).rejects.toMatchObject({statusCode:422});
 });
 it('resolves profile links through one CRM owner and rejects ambiguous aliases',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'owner@example.com','work@example.com','Owner Lead',4,true)",[owner]);
  external.mockResolvedValue({email:'owner@example.com',resumeUrl:'https://crm.example/resume.pdf',portfolioUrl:null,name:'Lead'});
  expect(await service.resolveProfile('work@example.com')).toMatchObject({castId:'profile',userId:owner,email:'owner@example.com',appEmail:'work@example.com'});
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES($1,'other@example.com','work@example.com','Other',4,true)",[other]);await expect(service.resolveProfile('work@example.com')).rejects.toMatchObject({statusCode:409});
 });
 it('serves public reads without a session and rejects profile lookup without an email',async()=>{
  const {default:express}=await import('express');const {createServer}=await import('node:http');const {createPublicResumeRouter}=await import('../src/routes/v1/publicResume.routes.js');
  const app=express();app.use('/public',createPublicResumeRouter(()=>service));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
  const server=createServer(app);await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try{const addr=server.address();if(!addr||typeof addr==='string')throw new Error('No address');const base=`http://127.0.0.1:${addr.port}`;
   const response=await fetch(`${base}/public/${job}`);expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');expect((await response.json() as any).data.userId).toBe(owner);
   expect((await fetch(`${base}/public/profile`)).status).toBe(422);expect((await fetch(`${base}/public/not-a-uuid`)).status).toBe(422);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

});
