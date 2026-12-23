import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import express from 'express';
import { createServer } from 'node:http';
import { beforeEach,afterEach,it,expect } from 'vitest';
import { CustomCareerIdentityOwnerService } from '../src/services/careerIdentity/customOwner.service.js';
import { createCustomCareerIdentityOwnerRouter } from '../src/routes/v1/customCareerIdentityOwner.routes.js';
import { csrfToken } from '../src/middleware/customSession.js';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',job='33333333-3333-4333-8333-333333333333',video='44444444-4444-4444-8444-444444444444',key='55555555-5555-4555-8555-555555555555',token='a'.repeat(43);
let db:PGlite,service:CustomCareerIdentityOwnerService;
const migration=(name:string)=>readFileSync(new URL(`../../supabase/migrations/${name}`,import.meta.url),'utf8');
beforeEach(async()=>{
 db=new PGlite();await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE TABLE auth_users(id uuid PRIMARY KEY,email text);
 CREATE TABLE profiles(id uuid PRIMARY KEY,email text,tier text,full_name text,first_name text,last_name text,career_identity_data jsonb);
 CREATE TABLE digital_resume_by_crm(user_id uuid,email text,company_application_email text,credits_remaining int,is_active bool);
 CREATE TABLE users(id uuid,email text,company_email text);
 CREATE TABLE job_requests(id uuid,user_id uuid,created_at timestamptz,status text,resume_path text);
 CREATE TABLE crm_job_requests(id uuid,user_id uuid,created_at timestamptz,application_status text,resume_url text);
 CREATE TABLE recordings(id uuid,job_request_id uuid,storage_path text,created_at timestamptz);
 CREATE TABLE crm_recordings(id uuid,job_request_id uuid,video_url text,created_at timestamptz,user_id uuid);
 CREATE TABLE crm_admins(email text,role text);
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public bool);
 CREATE FUNCTION current_auth_user_id() RETURNS uuid LANGUAGE sql AS $$SELECT CASE WHEN current_setting('app.session_token_hash',true)='${createHash('sha256').update(token).digest('hex')}' THEN '${owner}'::uuid ELSE NULL END$$;`);
 await db.exec(migration('20261112090000_career_identity_workflow.sql').replaceAll('REFERENCES auth.users','REFERENCES public.auth_users'));
 for(const file of ['20261112123000_career_identity_withdraw_submission.sql','20261112130000_career_identity_resume_clarity.sql','20261113100000_career_identity_live_appearance.sql'])await db.exec(migration(file));
 await db.query("INSERT INTO auth_users VALUES($1,'owner@example.com'),($2,'other@example.com')",[owner,other]);
 await db.query("INSERT INTO profiles VALUES($1,'owner@example.com','career_identity','Owner',NULL,NULL,$2::jsonb),($3,'other@example.com','career_identity','Other',NULL,NULL,'{}')",[owner,JSON.stringify({content:{hero:{profileImageUrl:'/Avatar_profile/1.jpg'},walletCardUrl:'stale'},themeId:'zenith'}),other]);
 await db.query("INSERT INTO job_requests VALUES($1,$2,now(),'recorded','https://assets/resume.pdf'),($3,$4,now(),'recorded','https://assets/other.pdf')",[job,owner,key,other]);
 await db.query("INSERT INTO recordings VALUES($1,$2,'https://assets/video.mp4',now()),($3,$4,'https://assets/other.mp4',now())",[video,job,key,key]);
 const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
 service=new CustomCareerIdentityOwnerService(adapt(db),{sourceUrl:path=>path,assetUrl:async path=>path,requireSourceUrl:path=>path,theme:()=> 'aurora',avatar:async()=>null});
},30000);
afterEach(async()=>{await db?.close();});
const selection=()=>({castId:job,source:'job_requests',recordingId:video,resumeUrl:'https://assets/resume.pdf',videoUrl:'https://assets/video.mp4',idempotencyKey:key,expectedPendingId:null,userId:other});
it('uses original atomic functions for retries, conflicts, snapshots, withdrawals and version numbering',async()=>{
 expect((await service.dashboard(token)).eligible.map(row=>row.castId)).toEqual([job]);
 const first=await service.submit(token,selection());expect(await service.submit(token,selection())).toEqual(first);
 const saved=(await db.query<any>('SELECT * FROM career_identity_submissions WHERE id=$1',[first.id])).rows[0];
 expect(saved).toMatchObject({source_cast_id:job,recording_id:video,resume_asset_ref:'https://assets/resume.pdf',version_number:1,theme_id:'zenith'});expect(saved.content.walletCardUrl).toBeUndefined();
 await expect(service.submit(token,{...selection(),source:'crm_job_requests'})).rejects.toMatchObject({statusCode:409});
 await expect(service.submit(token,{...selection(),idempotencyKey:video})).rejects.toMatchObject({statusCode:409});
 await service.withdraw(token,first.id);await service.withdraw(token,first.id);
 const second=await service.submit(token,{...selection(),idempotencyKey:video});
 expect((await db.query<any>('SELECT version_number FROM career_identity_submissions WHERE id=$1',[second.id])).rows[0].version_number).toBe(2);
 await service.withdraw(token,first.id);expect((await service.dashboard(token)).pending?.id).toBe(second.id);
});
it('rejects foreign assets, invalid sessions, tiers and stale selection snapshots',async()=>{
 await expect(service.submit(token,{...selection(),castId:key})).rejects.toMatchObject({statusCode:409});
 await db.query("UPDATE recordings SET storage_path='https://assets/changed.mp4' WHERE id=$1",[video]);
 await expect(service.submit(token,selection())).rejects.toMatchObject({statusCode:409});
 await expect(service.dashboard('b'.repeat(43))).rejects.toMatchObject({statusCode:401});
 await db.query("UPDATE profiles SET tier='digital_resume' WHERE id=$1",[owner]);await expect(service.dashboard(token)).rejects.toMatchObject({statusCode:403});
});
it('preserves published appearance in new versions and consent state machine',async()=>{
 const first=await service.submit(token,selection());
 await db.query("UPDATE career_identity_submissions SET workflow_status='published',published_at=now() WHERE id=$1",[first.id]);
 await db.query('UPDATE career_identity_projects SET published_submission_id=$1,pending_submission_id=NULL WHERE user_id=$2',[first.id,owner]);
 await service.appearance(token,{submissionId:first.id,themeId:'atlas',avatar:'/Avatar_profile/16.jpg'});
 const second=await service.submit(token,{...selection(),idempotencyKey:video});
 expect((await db.query<any>('SELECT theme_id,content FROM career_identity_submissions WHERE id=$1',[second.id])).rows[0]).toMatchObject({theme_id:'atlas',content:{hero:{profileImageUrl:'/Avatar_profile/16.jpg'}}});
 await expect(service.appearance(token,{submissionId:second.id,themeId:'aurora'})).rejects.toMatchObject({statusCode:409});
 await service.consent(token,true);expect((await service.dashboard(token)).clarity).toMatchObject({status:'pending',clientConsent:{accepted:true}});
 await service.consent(token,false);expect((await service.dashboard(token)).clarity).toMatchObject({status:'disabled',clientConsent:{accepted:false}});
});
it('requires cookie and CSRF and ignores client owner identity over HTTP',async()=>{
 const app=express();app.use(express.json());const options={origins:['https://app.example'],secureCookies:false};
 app.use('/api/v1/career-identity',createCustomCareerIdentityOwnerRouter(()=>service,()=>({authenticate:async(value:string)=>value===token?{id:owner,email:'owner@example.com',roles:['user']}:null}) as any,options));
 app.use((_req,res)=>res.status(401).json({message:'legacy fallback'}));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({message:error.message}));
 const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${(server.address() as any).port}/api/v1/career-identity`;
 try{
  const headers={Cookie:`dr_session_dev=${token}`,Origin:options.origins[0],'Content-Type':'application/json'};
  expect((await fetch(base+'/dashboard?userId='+other,{headers})).status).toBe(200);
  expect((await fetch(base+'/submissions',{method:'POST',headers,body:JSON.stringify(selection())})).status).toBe(403);
  expect((await fetch(base+'/submissions',{method:'POST',headers:{...headers,'X-CSRF-Token':csrfToken(token)},body:JSON.stringify(selection())})).status).toBe(201);
  expect((await fetch(base+'/consent',{method:'PATCH',headers:{...headers,'X-CSRF-Token':csrfToken(token)},body:'{"accepted":"yes"}'})).status).toBe(422);
  expect((await fetch(base+'/dashboard',{headers:{'x-admin-email':'owner@example.com'}})).status).toBe(401);
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});

it('excludes contradictory CRM recording owners while allowing null legacy ownership and owned recordings',async()=>{
 await db.query("INSERT INTO crm_job_requests VALUES($1,$2,now(),'recorded','https://assets/crm.pdf')",[key,owner]);
 await db.query("INSERT INTO crm_recordings VALUES($1,$2,'https://assets/foreign.mp4',now(),$3)",[key,key,other]);
 expect((await service.dashboard(token)).eligible.some(row=>row.source==='crm_job_requests')).toBe(false);
 await expect(service.submit(token,{...selection(),castId:key,source:'crm_job_requests',recordingId:key,resumeUrl:'https://assets/crm.pdf',videoUrl:'https://assets/foreign.mp4'})).rejects.toMatchObject({statusCode:409});
 await db.query('UPDATE crm_recordings SET user_id=NULL WHERE id=$1',[key]);
 expect((await service.dashboard(token)).eligible.find(row=>row.source==='crm_job_requests')?.videoUrl).toBe('https://assets/foreign.mp4');
 await db.query('UPDATE crm_recordings SET user_id=$1 WHERE id=$2',[owner,key]);
 expect((await service.dashboard(token)).eligible.find(row=>row.source==='crm_job_requests')?.recordingId).toBe(key);
});
it('reads viewer membership from the session without requiring a subscription tier',async()=>{
 await db.query('DELETE FROM profiles WHERE id=$1',[owner]);
 expect(await service.viewer(token)).toEqual({isAdmin:false});
 await db.query("INSERT INTO crm_admins VALUES(' OWNER@example.com ','admin')");
 expect(await service.viewer(token)).toEqual({isAdmin:true});
 await db.query("UPDATE crm_admins SET role='other'");
 expect(await service.viewer(token)).toEqual({isAdmin:false});
 await expect(service.viewer('b'.repeat(43))).rejects.toMatchObject({statusCode:401});
});
