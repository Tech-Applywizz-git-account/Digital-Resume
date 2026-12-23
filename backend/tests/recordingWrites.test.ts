import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {CustomAuthService} from '../src/services/auth/customAuth.service.js';
import {AuthRepository} from '../src/repositories/auth.repository.js';
import {RecordingWriteService} from '../src/services/recording/recordingWrite.service.js';
const file=(name:string)=>readFileSync(new URL(`../migrations/auth/${name}`,import.meta.url),'utf8');
const job='11111111-1111-4111-8111-111111111111';const request='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const video=Buffer.from([0x1a,0x45,0xdf,0xa3,0x81,0x01,0x02,0x03]);
describe('PostgreSQL recording and credit pipeline',()=>{
 let db:PGlite;let sql:any;let auth:CustomAuthService;let service:RecordingWriteService;let token:string;let owner:string;let other:string;
 const upload=vi.fn(),remove=vi.fn(),resolve=vi.fn();
 beforeEach(async()=>{
  db=new PGlite();await db.exec(file('schema.sql'));
  await db.exec(`CREATE TABLE public.users(id uuid,email text,company_email text);
   CREATE TABLE public.digital_resume_by_crm(email text PRIMARY KEY,user_id uuid,company_application_email text,credits_remaining integer,is_active boolean,last_sync_at timestamptz);
   CREATE TABLE public.profiles(id uuid PRIMARY KEY,email text,credits_remaining integer,updated_at timestamptz);
   CREATE TABLE public.job_requests(id uuid PRIMARY KEY,user_id uuid,email text,status text,updated_at timestamptz);
   CREATE TABLE public.crm_job_requests(id uuid PRIMARY KEY,user_id uuid,email text,application_status text,updated_at timestamptz);
   CREATE TABLE public.recordings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_request_id uuid NOT NULL REFERENCES public.job_requests(id),storage_path text NOT NULL,email text,duration_seconds integer,size_bytes bigint,created_at timestamptz DEFAULT now());
   CREATE TABLE public.crm_recordings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),job_request_id uuid REFERENCES public.crm_job_requests(id),user_id uuid,email text NOT NULL,video_url text,duration integer,file_size bigint,status text,updated_at timestamptz,created_at timestamptz DEFAULT now());
   CREATE FUNCTION public.consume_credit_on_recording() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
   CREATE TRIGGER recording_consume_credit BEFORE INSERT ON public.recordings FOR EACH ROW EXECUTE FUNCTION public.consume_credit_on_recording();
   CREATE TRIGGER crm_recording_consume_credit BEFORE INSERT ON public.crm_recordings FOR EACH ROW EXECUTE FUNCTION public.consume_credit_on_recording();`);
  await db.exec(file('006_replace_supabase_session_checks.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  await db.exec(file('009_atomic_recording_credits.sql').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});sql=adapt(db);
  auth=new CustomAuthService(new AuthRepository(sql));owner=(await auth.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'})).id;other=(await auth.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;
  token=(await auth.login('owner@example.com','Owner-Password!','192.0.2.1')).token;
  await db.query("INSERT INTO public.profiles VALUES($1,'owner@example.com',2,now())",[owner]);
  await db.query("INSERT INTO public.job_requests VALUES($1,$2,'owner@example.com','ready',now())",[job,owner]);
  upload.mockReset().mockImplementation(async(_b,p)=>p);remove.mockReset().mockResolvedValue(undefined);resolve.mockReset().mockImplementation((p,b)=>`https://storage.example/${b}/${p}`);
  service=new RecordingWriteService(sql,{uploadFile:upload,removeFile:remove,resolvePublicUrl:resolve});
 },30000);
 afterEach(async()=>{await db?.close();});
 const send=(extra:any={})=>service.uploadRecording(token,{jobRequestId:job,requestId:request,expectedRef:null,fileBuffer:video,mimeType:'video/webm',durationSeconds:12,...extra});
 const credits=async()=>((await db.query('SELECT credits_remaining FROM public.profiles WHERE id=$1',[owner])).rows[0] as any).credits_remaining;
 it('charges once for a first regular recording and returns a retry without another upload or debit',async()=>{
  expect(await service.getContext(token,job)).toMatchObject({ownerId:owner,recordingRef:null,credits:2});const result=await send();
  expect(result.credits).toBe(1);expect(await credits()).toBe(1);expect((await db.query('SELECT status FROM public.job_requests')).rows[0]).toEqual({status:'recorded'});
  expect(await send()).toEqual(result);expect(upload).toHaveBeenCalledTimes(1);expect(await credits()).toBe(1);
 });
 it('replaces at zero credits without charging and refuses stale replacement expectations',async()=>{
  const first=await send();await db.query('UPDATE public.profiles SET credits_remaining=0');
  const next=await send({requestId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',expectedRef:first.videoUrl});expect(next.videoUrl).not.toBe(first.videoUrl);expect(await credits()).toBe(0);
  await expect(send({requestId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',expectedRef:first.videoUrl})).rejects.toMatchObject({statusCode:409});
  expect(upload).toHaveBeenCalledTimes(2);expect((await db.query('SELECT count(*)::int AS n FROM public.recordings')).rows[0]).toEqual({n:1});
 });
 it('charges the CRM balance only and retains the existing CRM columns/bucket',async()=>{
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,NULL,4,true,now())",[owner]);await db.query('DELETE FROM public.job_requests');await db.query("INSERT INTO public.crm_job_requests VALUES($1,$2,'owner@example.com','ready',now())",[job,owner]);
  const result=await send();expect(result.credits).toBe(3);expect(await credits()).toBe(2);expect(upload.mock.calls[0][0]).toBe('CRM_users_recordings');
  expect((await db.query('SELECT user_id,email,status,duration,file_size FROM public.crm_recordings')).rows[0]).toEqual({user_id:owner,email:'owner@example.com',status:'completed',duration:12,file_size:8});
 });
 it('rejects zero balance, foreign owners, duplicate IDs and malformed or oversized files before storage',async()=>{
  await db.query('UPDATE public.profiles SET credits_remaining=0');await expect(send()).rejects.toMatchObject({statusCode:409});await db.query('UPDATE public.profiles SET credits_remaining=2');
  const foreign=(await auth.login('other@example.com','Other-Password!','192.0.2.2')).token;await expect(service.getContext(foreign,job)).rejects.toMatchObject({statusCode:404});
  await expect(send({fileBuffer:Buffer.from('bad')})).rejects.toMatchObject({statusCode:415});await expect(send({fileBuffer:Buffer.alloc(50*1024*1024+1)})).rejects.toMatchObject({statusCode:413});
  await expect(send({durationSeconds:NaN})).rejects.toMatchObject({statusCode:422});
  await db.query("INSERT INTO public.crm_job_requests VALUES($1,$2,'other@example.com','draft',now())",[job,other]);await expect(send()).rejects.toMatchObject({statusCode:409});expect(upload).not.toHaveBeenCalled();
 });
 it('rolls back the inserted recording and debit when marking the job recorded fails',async()=>{
  await db.exec("ALTER TABLE public.job_requests ADD CHECK(status<>'recorded')");await expect(send()).rejects.toMatchObject({statusCode:503});expect(await credits()).toBe(2);expect((await db.query('SELECT * FROM public.recordings')).rows).toEqual([]);expect(remove).toHaveBeenCalledTimes(1);
 });
 it('rechecks balance and session after upload and cleans only its new object',async()=>{
  upload.mockImplementationOnce(async(_b,p)=>{await db.query('UPDATE public.profiles SET credits_remaining=0');return p;});await expect(send()).rejects.toMatchObject({statusCode:409});expect(remove).toHaveBeenCalledTimes(1);expect((await db.query('SELECT * FROM public.recordings')).rows).toEqual([]);
  await db.query('UPDATE public.profiles SET credits_remaining=2');upload.mockImplementationOnce(async(_b,p)=>{await auth.logout(token);return p;});await expect(send()).rejects.toMatchObject({statusCode:401});expect(remove).toHaveBeenCalledTimes(2);
 });
 it('detects a different replacement committed during storage',async()=>{
  const first=await send();upload.mockImplementationOnce(async(_b,p)=>{await db.query("UPDATE public.recordings SET storage_path='https://other-version.example/video.webm'");return p;});
  await expect(send({expectedRef:first.videoUrl,requestId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'})).rejects.toMatchObject({statusCode:409});expect(remove).toHaveBeenCalledTimes(1);expect(await credits()).toBe(1);
 });
 it('requires the atomic trigger migration rather than silently recording without a debit',async()=>{
  await db.exec('ALTER TABLE public.recordings DISABLE TRIGGER recording_consume_credit');await expect(send()).rejects.toMatchObject({statusCode:503});expect(upload).not.toHaveBeenCalled();
 });
 it('keeps an object if commit acknowledgement is uncertain',async()=>{
  let transactions=0;const uncertain={...sql,transaction:async(work:any)=>{const result=await sql.transaction(work);if(++transactions===2)throw new Error('lost commit reply');return result;}};
  service=new RecordingWriteService(uncertain,{uploadFile:upload,removeFile:remove,resolvePublicUrl:resolve});await expect(send()).rejects.toMatchObject({code:'RECORDING_COMMIT_UNCONFIRMED'});expect(remove).not.toHaveBeenCalled();expect(await credits()).toBe(1);
 });
 it('atomic trigger blocks direct overspending and inconsistent CRM ownership',async()=>{
  await db.query('UPDATE public.profiles SET credits_remaining=1');await db.query("INSERT INTO public.recordings(job_request_id,storage_path) VALUES($1,'first')",[job]);
  await expect(db.query("INSERT INTO public.recordings(job_request_id,storage_path) VALUES($1,'second')",[job])).rejects.toMatchObject({code:'P0001'});expect(await credits()).toBe(0);
  await db.query("INSERT INTO public.digital_resume_by_crm VALUES('owner@example.com',$1,NULL,4,true,now())",[owner]);await db.query("INSERT INTO public.crm_job_requests VALUES($1,$2,'owner@example.com','ready',now())",[job,owner]);
  await expect(db.query("INSERT INTO public.crm_recordings(job_request_id,user_id,email) VALUES($1,$2,'owner@example.com')",[job,other])).rejects.toBeDefined();expect((await db.query('SELECT credits_remaining FROM public.digital_resume_by_crm')).rows[0]).toEqual({credits_remaining:4});
 });
 it('serializes two first recordings competing for the last credit',async()=>{
  const second='22222222-2222-4222-8222-222222222222';await db.query("INSERT INTO public.job_requests VALUES($1,$2,'owner@example.com','ready',now())",[second,owner]);await db.query('UPDATE public.profiles SET credits_remaining=1');
  let arrived=0;let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  upload.mockImplementation(async(_b,p)=>{if(++arrived===2)release();await gate;return p;});
  const results=await Promise.allSettled([send(),send({jobRequestId:second})]);expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(await credits()).toBe(0);expect((await db.query('SELECT count(*)::int AS n FROM public.recordings')).rows[0]).toEqual({n:1});expect(remove).toHaveBeenCalledTimes(1);
 });
 it('requires cookies/CSRF and validates multipart through the existing browser auth transport',async()=>{
  const {default:express}=await import('express');const {createServer}=await import('node:http');
  const {createCustomRecordingsRouter}=await import('../src/routes/v1/customRecordings.routes.js');
  const {createCustomAuthRouter}=await import('../src/routes/v1/customAuth.routes.js');
  const {createBrowserAuthClient}=await import('../../src/services/browserAuthClient');
  const {createRecordingClient}=await import('../../src/services/recordingClient');
  const options={origins:['http://localhost:5173'],secureCookies:false};const app=express();app.use(express.json());
  app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));app.use('/api/v1/recordings',createCustomRecordingsRouter(()=>service,()=>auth,options));
  app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{message:error.message,code:error.code}}));
  const server=createServer(app);await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try{
   const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const base=`http://127.0.0.1:${address.port}`;
   const login=await fetch(base+'/api/v1/auth/login',{method:'POST',headers:{Origin:options.origins[0],'Content-Type':'application/json'},body:JSON.stringify({email:'owner@example.com',password:'Owner-Password!'})});const cookie=login.headers.get('set-cookie')!.split(';')[0];
   const client=createBrowserAuthClient(path=>base+path,async(input,init={})=>{const headers=new Headers(init.headers);headers.set('Cookie',cookie);headers.set('Origin',options.origins[0]);return fetch(input,{...init,headers});});await client.session();
   const recordings=createRecordingClient((url,init)=>client.fetch(url,init),path=>path);expect(await recordings.context(job)).toMatchObject({ownerId:owner,credits:2});
   const uploaded=await recordings.upload({jobRequestId:job,requestId:request,expectedRef:null,blob:new Blob([new Uint8Array(video)],{type:'video/webm;codecs=vp8,opus'}),durationSeconds:12});expect(uploaded.credits).toBe(1);
   const form=new FormData();form.set('jobRequestId',job);form.set('requestId',request);form.set('expectedRef','');form.set('durationSeconds','12');form.set('file',new Blob([new Uint8Array(video)],{type:'video/webm'}),'video.webm');
   expect((await fetch(base+'/api/v1/recordings/upload',{method:'POST',headers:{Cookie:cookie,Origin:options.origins[0]},body:form})).status).toBe(403);
   form.set('userId',other);expect((await client.fetch('/api/v1/recordings/UPLOAD/',{method:'POST',body:form})).status).toBe(400);
   expect((await fetch(base+`/api/v1/recordings/${job}/context`,{headers:{'x-admin-email':'owner@example.com'}})).status).toBe(401);
   expect((await fetch(base+'/api/v1/recordings/upload',{method:'POST',headers:{Cookie:'dr_session_dev=invalid','x-admin-email':'owner@example.com'}})).status).toBe(401);
   expect(upload).toHaveBeenCalledTimes(1);
  }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
 });

});
