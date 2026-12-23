import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {AuthRepository} from '../src/repositories/auth.repository.js';
import {CustomAuthService} from '../src/services/auth/customAuth.service.js';
import {AdminDataService} from '../src/services/admin/adminData.service.js';
let adapter:any;
let db:PGlite,auth:CustomAuthService,service:AdminDataService,token:string,id:string;const lookup=vi.fn();
beforeEach(async()=>{
 db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../migrations/auth/006_replace_supabase_session_checks.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 await db.exec(`CREATE TABLE crm_admins(email text,role text);CREATE TABLE profiles(id uuid PRIMARY KEY,email text,full_name text,tier text,tier_change_logs jsonb,career_identity_data jsonb);CREATE TABLE users(id uuid PRIMARY KEY,tier text);CREATE TABLE digital_resume_by_crm(email text,user_id uuid,company_application_email text);CREATE TABLE job_requests(id uuid);CREATE TABLE crm_job_requests(id uuid,email text,created_at timestamptz,resume_url text,user_id uuid);CREATE TABLE portfolio_settings(id uuid DEFAULT gen_random_uuid(),user_id uuid,url text,request_id text);`);
 const adapt=(client:any):any=>({query:(s:string,v?:unknown[])=>client.query(s,v),transaction:(f:any)=>client.transaction((tx:any)=>f(adapt(tx)))});const sql=adapt(db);adapter=sql;auth=new CustomAuthService(new AuthRepository(sql));
 id=(await auth.createAccount(['admin'],{email:'admin@example.com',password:'Admin-Password!'})).id;await db.exec("INSERT INTO crm_admins VALUES('admin@example.com','admin')");token=(await auth.login('admin@example.com','Admin-Password!','192.0.2.1')).token;
 await db.query(`INSERT INTO profiles VALUES($1,'owner@example.com','Owner','digital_resume','[]','{"status":"ready"}');`,[id]);await db.query('INSERT INTO users VALUES($1,\'digital_resume\')',[id]);await db.query("INSERT INTO digital_resume_by_crm VALUES('owner@example.com',$1,'work@example.com')",[id]);
 lookup.mockReset();service=new AdminDataService(sql,lookup);
},30000);
afterEach(async()=>db.close());
it('atomically synchronizes tier and actor audit; rejects repeat and removed admin',async()=>{
 const change=await service.switchTier(token,{email:'work@example.com',toTier:'career_identity',reason:'upgrade'});expect(change.entry).toMatchObject({changed_by_user_id:id,changed_by_email:'admin@example.com',metadata:{company_application_email:'work@example.com',previous_ci_status:'ready'}});
 expect((await db.query('SELECT tier FROM users')).rows).toEqual([{tier:'career_identity'}]);expect(await service.tierLogs(token,{})).toHaveLength(1);
 await expect(service.switchTier(token,{userId:id,toTier:'career_identity'})).rejects.toMatchObject({statusCode:409});
 await db.exec('DELETE FROM crm_admins');await expect(service.usage(token)).rejects.toMatchObject({statusCode:403});
});
it('rolls back audit and profile tier when public user synchronization fails',async()=>{
 await db.exec("ALTER TABLE users ADD CHECK(tier='digital_resume')");await expect(service.switchTier(token,{userId:id,toTier:'career_identity'})).rejects.toBeDefined();expect((await db.query('SELECT tier,tier_change_logs FROM profiles')).rows).toEqual([{tier:'digital_resume',tier_change_logs:[]}]);
});
it('returns empty missing usage table and enriches real usage without exposing a fallback actor',async()=>{
 expect(await service.usage(token)).toEqual([]);await db.exec('CREATE TABLE openai_usage_logs(user_id uuid,created_at timestamptz,total_tokens int,cost numeric)');await db.query('INSERT INTO openai_usage_logs VALUES($1,now(),42,0.2),(null,now(),1,0.01)',[id]);expect(await service.usage(token)).toEqual(expect.arrayContaining([expect.objectContaining({email:'owner@example.com',total_tokens:42}),expect.objectContaining({email:'Guest / Anonymous'})]));
});
it('falls back to company email and updates only server-resolved owner and latest job',async()=>{
 await db.query("INSERT INTO crm_job_requests VALUES(gen_random_uuid(),'owner@example.com',now(),'old')");lookup.mockResolvedValueOnce({resume:'https://example.com/resume.pdf',portfolio:null}).mockResolvedValueOnce({resume:null,portfolio:'https://example.com/site'});
 expect(await service.refresh(token,'owner@example.com')).toEqual({resume_url:'https://example.com/resume.pdf',vercel_portfolio_url:'https://example.com/site'});expect(lookup.mock.calls).toEqual([['owner@example.com'],['work@example.com']]);expect((await db.query('SELECT user_id,url FROM portfolio_settings')).rows).toEqual([{user_id:id,url:'https://example.com/site'}]);
 await auth.logout(token);await expect(service.refresh(token,'owner@example.com')).rejects.toMatchObject({statusCode:401});expect(lookup).toHaveBeenCalledTimes(2);
});
it('HTTP rejects forged identity, missing CSRF and injected refresh owner',async()=>{
 const {default:express}=await import('express');const {createServer}=await import('node:http');const {createCustomAdminDataRouter}=await import('../src/routes/v1/customAdminData.routes.js');const {createCustomAuthRouter}=await import('../src/routes/v1/customAuth.routes.js');const {createBrowserAuthClient}=await import('../../src/services/browserAuthClient');
 const origin='http://localhost:5173',options={origins:[origin],secureCookies:false};const app=express();app.use(express.json());app.use('/api/v1/auth',createCustomAuthRouter(()=>auth,options));app.use('/api/v1/admin/data',createCustomAdminDataRouter(()=>service,()=>auth,options));app.use((e:any,_req:any,res:any,_next:any)=>res.status(e.statusCode??500).json({error:{message:e.message}}));
 const server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));try{
 const address=server.address();if(!address||typeof address==='string')throw Error();const base=`http://127.0.0.1:${address.port}`;
 expect((await fetch(base+'/api/v1/admin/data/usage',{headers:{'x-admin-email':'admin@example.com'}})).status).toBe(401);
 expect((await fetch(base+'/api/v1/admin/data/tier',{method:'PATCH',headers:{Cookie:`dr_session_dev=${token}`,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({userId:id,toTier:'career_identity'})})).status).toBe(403);
 const client=createBrowserAuthClient(p=>base+p,async(input,init={})=>{const headers=new Headers(init.headers);headers.set('Cookie',`dr_session_dev=${token}`);headers.set('Origin',origin);return fetch(input,{...init,headers});});await client.session();
 expect((await client.fetch('/api/v1/admin/data/tier',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:id,toTier:'career_identity'})})).status).toBe(200);
 expect((await client.fetch('/api/v1/admin/data/customers/owner%40example.com/refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId:id})})).status).toBe(422);expect(lookup).not.toHaveBeenCalled();
 await db.exec("ALTER TABLE crm_job_requests ADD COLUMN job_title text,ADD COLUMN application_status text,ADD COLUMN updated_at timestamptz;CREATE TABLE crm_resumes(email text,user_id uuid,resume_name text,resume_url text,file_type text,file_size bigint);");
 service=new AdminDataService(adapter,lookup,{async uploadFile(_b,p){return p;},async removeFile(){},resolvePublicUrl(p){return `https://storage.example/${p}`;}});
 const form=new FormData();form.set('file',new Blob(['%PDF-1.7 test'],{type:'application/pdf'}),'Resume.pdf');
 const uploaded=await client.fetch('/api/v1/admin/data/customers/owner%40example.com/resume',{method:'POST',body:form});expect(uploaded.status).toBe(201);expect((await uploaded.json() as any).data.jobRequestId).toMatch(/^[a-f0-9-]{36}$/);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});

it('never refreshes a foreign-owned latest job or overwrites a manual request portfolio',async()=>{
 const foreign='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';lookup.mockResolvedValue({resume:'https://example.com/resume.pdf',portfolio:'https://example.com/global'});
 await db.query("INSERT INTO crm_job_requests(id,email,created_at,resume_url,user_id) VALUES($1,'owner@example.com',now(),'private.pdf',$2)",[id,foreign]);
 await expect(service.refresh(token,'owner@example.com')).rejects.toMatchObject({statusCode:409});expect((await db.query('SELECT resume_url FROM crm_job_requests')).rows[0].resume_url).toBe('private.pdf');
 await db.query('UPDATE crm_job_requests SET user_id=$1',[id]);await db.query("INSERT INTO portfolio_settings(user_id,url,request_id) VALUES($1,'https://manual.example/one','11111111-1111-4111-8111-111111111111'),($1,'https://manual.example/two','22222222-2222-4222-8222-222222222222')",[id]);
 await db.exec("INSERT INTO job_requests VALUES('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222')");
 await service.refresh(token,'owner@example.com');expect((await db.query("SELECT url FROM portfolio_settings WHERE request_id IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222') ORDER BY request_id")).rows).toEqual([{url:'https://manual.example/one'},{url:'https://manual.example/two'}]);
 expect((await db.query(`SELECT url FROM portfolio_settings WHERE request_id NOT IN ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')`)).rows).toEqual([{url:'https://example.com/global'}]);
});
it('ignores external URLs with unsafe schemes or embedded credentials',async()=>{
 lookup.mockResolvedValue({resume:'javascript:alert(1)',portfolio:'https://user:password@example.com/'});expect(await service.refresh(token,'owner@example.com')).toEqual({resume_url:null,vercel_portfolio_url:null});expect((await db.query('SELECT * FROM portfolio_settings')).rows).toEqual([]);
});

it('replaces admin customer PDFs with existing storage and atomically saves history without changing status',async()=>{
 await db.exec("ALTER TABLE crm_job_requests ADD COLUMN job_title text,ADD COLUMN application_status text,ADD COLUMN updated_at timestamptz;CREATE TABLE crm_resumes(email text,user_id uuid,resume_name text,resume_url text,file_type text,file_size bigint);");
 await db.query("INSERT INTO crm_job_requests(id,email,user_id,created_at,resume_url,application_status) VALUES($1,'owner@example.com',$1,now(),'https://old.example/resume.pdf','recorded')",[id]);
 const upload=vi.fn(async(_bucket,path)=>path),remove=vi.fn(async()=>{});const storage={uploadFile:upload,removeFile:remove,resolvePublicUrl:(path:string)=>`https://storage.example/${path}`};service=new AdminDataService(adapter,lookup,storage);
 const input={buffer:Buffer.from('%PDF-1.7 synthetic'),name:'Resume.pdf',mimeType:'application/pdf'};
 const saved=await service.replaceResume(token,'owner@example.com',input);expect(saved.jobRequestId).toBe(id);expect(upload.mock.calls[0][0]).toBe('CRM_users_resumes');expect((await db.query('SELECT application_status FROM crm_job_requests')).rows[0]).toEqual({application_status:'recorded'});expect((await db.query('SELECT resume_url FROM crm_resumes')).rows[0]).toEqual({resume_url:saved.resumeUrl});
 await db.query("UPDATE crm_job_requests SET resume_url='https://newer.example/resume.pdf' WHERE id=$1",[id]);await expect(service.replaceResume(token,'owner@example.com',{...input,expected:{userId:id,email:'owner@example.com',jobId:id,resumeUrl:saved.resumeUrl}})).rejects.toMatchObject({statusCode:409});expect(upload).toHaveBeenCalledTimes(1);await db.query('UPDATE crm_job_requests SET resume_url=$2 WHERE id=$1',[id,saved.resumeUrl]);
 await db.exec('ALTER TABLE crm_resumes ADD CHECK(file_size<0) NOT VALID');await expect(service.replaceResume(token,'owner@example.com',input)).rejects.toMatchObject({statusCode:503});expect(remove).toHaveBeenCalledTimes(1);expect((await db.query('SELECT resume_url FROM crm_job_requests')).rows[0].resume_url).toBe(saved.resumeUrl);
 await db.exec('DELETE FROM crm_admins');await expect(service.replaceResume(token,'owner@example.com',input)).rejects.toMatchObject({statusCode:403});expect(upload).toHaveBeenCalledTimes(2);
});
