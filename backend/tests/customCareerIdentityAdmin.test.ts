import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
vi.mock('../src/services/wallet/providers/neatpass/neatpass.service.js',()=>({neatpassProvider:{generateCard:vi.fn().mockResolvedValue(Buffer.from('png'))}}));
vi.mock('../src/services/storage/storage.service.js',()=>({storageService:{resolvePublicUrl:(p:string)=>p,uploadFile:vi.fn().mockResolvedValue('wallet.png')}}));
vi.mock('../src/services/careerIdentity/clientOnboarding.service.js',()=>({assignRandomTheme:()=> 'aurora',assignRandomAvatar:()=> '/Avatar_profile/1.jpg',fetchClientGender:vi.fn().mockResolvedValue({gender:null})}));
vi.mock('../src/services/careerIdentity/assetReferences.js',()=>({assetUrl:async(p:string)=>p}));
vi.mock('../src/services/careerIdentity/resumeParser.service.js',()=>({adaptParserResponse:vi.fn().mockReturnValue({hero:{fullName:'Parsed'}}),callApplyWizardParser:vi.fn()}));
import {CustomCareerIdentityAdminService} from '../src/services/careerIdentity/customAdmin.service.js';
const actor='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',job='33333333-3333-4333-8333-333333333333',recording='44444444-4444-4444-8444-444444444444',key='55555555-5555-4555-8555-555555555555',token='a'.repeat(43);
let db:PGlite,service:CustomCareerIdentityAdminService;
const migration=(name:string)=>readFileSync(new URL(`../../supabase/migrations/${name}`,import.meta.url),'utf8');
beforeEach(async()=>{
 db=new PGlite();await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE TABLE auth_users(id uuid PRIMARY KEY,email text);CREATE TABLE crm_admins(email text,role text);
 CREATE TABLE profiles(id uuid PRIMARY KEY,email text,full_name text,first_name text,tier text,career_identity_data jsonb,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
 CREATE TABLE digital_resume_by_crm(user_id uuid,email text,company_application_email text);
 CREATE TABLE job_requests(id uuid,user_id uuid,resume_path text,job_title text,job_description text,created_at timestamptz,updated_at timestamptz);
 CREATE TABLE crm_job_requests(id uuid,user_id uuid,email text,resume_url text,job_title text,job_description text,created_at timestamptz,updated_at timestamptz);
 CREATE TABLE recordings(id uuid,user_id uuid,job_request_id uuid,storage_path text,created_at timestamptz);
 CREATE TABLE crm_recordings(id uuid,user_id uuid,email text,job_request_id uuid,video_url text,created_at timestamptz);
 CREATE SCHEMA storage;CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public bool);
 CREATE FUNCTION current_auth_user_id() RETURNS uuid LANGUAGE sql AS $$SELECT CASE WHEN current_setting('app.session_token_hash',true)='${createHash('sha256').update(token).digest('hex')}' THEN '${actor}'::uuid ELSE NULL END$$;`);
 await db.exec(migration('20261112090000_career_identity_workflow.sql').replaceAll('REFERENCES auth.users','REFERENCES public.auth_users'));
 for(const f of ['20261112123000_career_identity_withdraw_submission.sql','20261112130000_career_identity_resume_clarity.sql','20261113100000_career_identity_live_appearance.sql'])await db.exec(migration(f));
 await db.query("INSERT INTO auth_users VALUES($1,'admin@example.com'),($2,'owner@example.com')",[actor,owner]);await db.exec("INSERT INTO crm_admins VALUES('admin@example.com','admin')");
 await db.query("INSERT INTO profiles(id,email,full_name,tier,career_identity_data) VALUES($1,'owner@example.com','Owner','career_identity',$2)",[owner,JSON.stringify({status:'draft',workflowStatus:'submitted',themeId:'zenith',content:{hero:{profileImageUrl:'/Avatar_profile/1.jpg'}},clarity:{status:'disabled',clientConsent:{accepted:false}}})]);
 const adapt=(client:any):any=>({query:(s:string,v?:unknown[])=>client.query(s,v),transaction:(f:any)=>client.transaction((tx:any)=>f(adapt(tx)))});service=new CustomCareerIdentityAdminService(adapt(db));
},30000);
afterEach(async()=>db.close());
async function submit(){await db.query('SELECT public.ci_submit($1,NULL,$2)',[owner,JSON.stringify({idempotency_key:key,source_type:'job_requests',source_cast_id:job,resume_asset_ref:'https://assets/resume.pdf',recording_source:'recordings',recording_id:recording,video_asset_ref:'https://assets/video.mp4',theme_id:'aurora',content:{hero:{fullName:'Snapshot'}}})]);return(await db.query<any>('SELECT id FROM career_identity_submissions')).rows[0].id;}
it('requires current session and authoritative CRM admin membership',async()=>{
 await expect(service.list('b'.repeat(43),{})).rejects.toMatchObject({statusCode:401});await db.exec('DELETE FROM crm_admins');await expect(service.list(token,{})).rejects.toMatchObject({statusCode:403});
});
it('preserves legacy list filtering/detail and rejects contradictory job ownership',async()=>{
 await db.query("INSERT INTO crm_job_requests VALUES($1,$2,'owner@example.com','foreign.pdf','Foreign',null,now(),now())",[job,actor]);
 const list=await service.list(token,{workflowStatus:'submitted'});expect(list).toHaveLength(1);expect(list[0].assets.resumeId).toBeNull();expect(await service.list(token,{status:'published'})).toEqual([]);
 expect(await service.get(token,owner)).toMatchObject({userId:owner,themeId:'zenith',workflowStatus:'submitted',assets:{resumeId:null}});
 await expect(service.get(token,owner,key)).rejects.toMatchObject({statusCode:409});
});
it('uses real versioned RPC for draft changes, readiness, publish and immutable published edits',async()=>{
 const id=await submit();expect(await service.get(token,owner,id)).toMatchObject({submissionId:id,content:{hero:{fullName:'Snapshot'}}});
 await expect(service.update(token,owner,{status:'published'},id)).rejects.toMatchObject({statusCode:409});
 await service.update(token,owner,{workflowStatus:'ready_for_review',content:{about:'Reviewed'}},id,id);
 const published=await service.update(token,owner,{status:'published'},id,id);expect(published.status).toBe('published');
 expect((await db.query<any>('SELECT published_by FROM career_identity_submissions')).rows[0].published_by).toBe(actor);
 await expect(service.update(token,owner,{content:{about:'Overwrite'}},id)).rejects.toMatchObject({statusCode:409});await expect(service.update(token,owner,{clarity:{status:'active'}},id,key)).rejects.toMatchObject({statusCode:409});
});
it('does not let an admin forge positive client clarity consent',async()=>{
 const id=await submit();await service.update(token,owner,{clarity:{status:'active',clientConsent:{accepted:true}}},id);
 const row=(await db.query<any>('SELECT clarity_settings FROM career_identity_projects')).rows[0];expect(row.clarity_settings.status).toBe('disabled');expect(row.clarity_settings.clientConsent?.accepted).not.toBe(true);
});
it('preserves legacy merge, wallet status and rejects stale version autofill before downloads',async()=>{
 await db.query("INSERT INTO job_requests VALUES($1,$2,'resume.pdf','Engineer',null,now(),now())",[job,owner]);
 await service.update(token,owner,{content:{hero:{fullName:'Updated'}}});
 expect((await db.query<any>('SELECT career_identity_data FROM profiles')).rows[0].career_identity_data).toMatchObject({content:{hero:{fullName:'Updated'}},walletCardStatus:'generated',walletCardUrl:'wallet.png'});
 const id=await submit();await expect(service.autoFill(token,owner,key)).rejects.toMatchObject({statusCode:409});await expect(service.autoFill(token,owner)).rejects.toMatchObject({statusCode:409});expect(id).toBeTruthy();
});
it('lists and opens legacy recordings without a user_id column using job ownership',async()=>{
 await db.exec('ALTER TABLE recordings DROP COLUMN user_id');
 await expect(service.list(token,{})).resolves.toHaveLength(1);
 await expect(service.get(token,owner)).resolves.toMatchObject({userId:owner});
});
