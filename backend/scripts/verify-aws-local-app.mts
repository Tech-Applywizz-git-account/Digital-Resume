/** Explicit production-AWS smoke with the actual local app. Only disposable data is changed. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {parse} from 'dotenv';
import {Client} from 'pg';
import puppeteer from 'puppeteer';

if(process.argv[2]!=='--aws-disposable')throw Error('Explicit --aws-disposable required');
const root=new URL('../../',import.meta.url),local=new URL('.migration-local/',root);
const cfg=parse(readFileSync(new URL('aws-migration.env',local)));
const runtime=parse(readFileSync(new URL('rds-runtime.env',local)));
const target=new URL(runtime.DATABASE_URL);
assert(target.hostname.endsWith('.us-east-2.rds.amazonaws.com'));
assert.equal(target.pathname,'/postgres');assert.equal(decodeURIComponent(target.username),'digital_resume_service');
assert.equal(cfg.S3_BUCKET,'digitalresume-s3');assert.equal(cfg.S3_REGION,'us-east-2');
const ca=readFileSync(new URL('rds-global-bundle.pem',local),'utf8');
const api='http://localhost:4181/api/v1',origin='http://localhost:5181';
// Never inherit dev Supabase, emulator, mail, AI or CRM credentials into this check.
for(const key of Object.keys(process.env))if(/SUPABASE|^S3_|^AZURE_|^TENANT_ID$|^CLIENT_ID$|^CLIENT_SECRET$|^SENDER_EMAIL$|^DATABASE_|^CRM_BASE_URL$/.test(key))delete process.env[key];
Object.assign(process.env,{DOTENV_CONFIG_PATH:fileURLToPath(new URL('no-smoke-dotenv',local)),NODE_ENV:'development',AUTH_PROVIDER:'custom',STORAGE_PROVIDER:'s3',DATABASE_URL:runtime.DATABASE_URL,DATABASE_SSL_MODE:'verify-full',DATABASE_CA_CERT:ca,AUTH_COOKIE_SECURE:'false',CORS_ORIGIN:origin,S3_BUCKET:cfg.S3_BUCKET,S3_REGION:cfg.S3_REGION,S3_ACCESS_KEY_ID:cfg.S3_ACCESS_KEY_ID,S3_SECRET_ACCESS_KEY:cfg.S3_SECRET_ACCESS_KEY,S3_ASSET_BASE_URL:api+'/assets',S3_FORCE_PATH_STYLE:'false',CRM_BASE_URL:'http://127.0.0.1:9',LOG_LEVEL:'fatal',VITE_AUTH_PROVIDER:'custom',VITE_API_BASE_URL:''});
if(cfg.S3_SESSION_TOKEN)process.env.S3_SESSION_TOKEN=cfg.S3_SESSION_TOKEN;
const adminUrl=new URL(cfg.DATABASE_URL);assert.equal(adminUrl.hostname,target.hostname);assert.equal(adminUrl.pathname,target.pathname);
for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])adminUrl.searchParams.delete(key);
const admin=new Client({connectionString:adminUrl.toString(),ssl:{rejectUnauthorized:true,ca},connectionTimeoutMillis:10000,statement_timeout:60000});
const {createApp}=await import('../src/app.js');
const {getCustomAuthService,getCustomAuthDatabase,closeCustomAuthDatabase}=await import('../src/services/auth/authRuntime.js');
const {storageService}=await import('../src/services/storage/storage.service.js');
const email=`aws-local-smoke-${randomUUID()}@example.invalid`,company=`work-${email}`,password=`Check-A1!${randomBytes(18).toString('hex')}`;
const report:any={scope:'actual local frontend/API with production RDS runtime role and AWS S3',checks:[],externalProvidersTested:false};
let owner:string|undefined,job:string|undefined,cookie='',csrf='',phase='connect',browser:any,vite:any,server:any;
const objects:Array<{bucket:string;path:string}>=[];
const save=()=>writeFileSync(new URL('aws-local-app-verification.json',local),JSON.stringify(report,null,2)+'\n',{mode:0o600});
async function request(path:string,method='GET',body?:unknown,withCsrf=true){const response=await fetch(api+path,{method,signal:AbortSignal.timeout(60000),headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(withCsrf&&csrf?{'X-CSRF-Token':csrf}:{}),...(body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:{})},...(body?{body:body instanceof FormData?body:JSON.stringify(body)}:{})});return {response,body:await response.json()};}
function remember(url:string,bucket:string){const prefix=`${api}/assets/${bucket}/`;assert(url.startsWith(prefix));const path=url.slice(prefix.length).split('/').map(decodeURIComponent).join('/');assert(path.includes(owner!));if(!objects.some(o=>o.bucket===bucket&&o.path===path))objects.push({bucket,path});}
try{
 await admin.connect();report.before=(await admin.query('SELECT (SELECT count(*) FROM public.auth_users) AS users,(SELECT count(*) FROM public.auth_sessions) AS sessions')).rows[0];
 phase='start actual app';server=await new Promise<any>((resolve,reject)=>{const s=createApp().listen(4181,'127.0.0.1',()=>resolve(s));s.once('error',reject);});
 phase='provision disposable account';const account=await getCustomAuthService().createAccount(['admin'],{email,password});owner=account.id;
 writeFileSync(new URL('aws-local-smoke-cleanup.json',local),JSON.stringify({owner,email,objects}),{mode:0o600});
 await getCustomAuthDatabase().query('UPDATE public.users SET company_email=$2 WHERE id=$1',[owner,company]);
 phase='login';const login=await request('/auth/login','POST',{email:company,password});assert.equal(login.response.status,200);cookie=login.response.headers.get('set-cookie')!.split(';')[0];csrf=login.body.data.csrfToken;assert.equal(login.body.data.user.id,owner);assert.equal((await request('/auth/session')).response.status,200);report.checks.push('actual company-email login and cookie session');
 phase='draft and profile';const draft=await request('/resumes/create-job-request','POST',{jobTitle:'Disposable AWS verification',jobDescription:'Synthetic migration acceptance only',requestId:randomUUID()});assert.equal(draft.response.status,201);job=draft.body.data.id;
 assert.equal((await request('/profile','PUT',{firstName:'AWS Smoke'},false)).response.status,403);assert.equal((await request('/profile','PUT',{firstName:'AWS Smoke'})).response.status,200);
 for(const path of ['/workspace','/resumes/history','/billing','/workspace/analytics','/career-identity/viewer'])assert.equal((await request(path)).response.status,200,path);
 assert.equal((await request('/career-identity/dashboard')).response.status,403);assert.equal((await request('/career-identity/admin/requests')).response.status,403);report.checks.push('draft/profile/workspace/history/billing/analytics/identity reads and CSRF/admin denial');
 phase='PDF pipeline';const pdf=Buffer.from('%PDF-1.7\nDisposable AWS migration verification\n');const form=new FormData();form.set('file',new Blob([pdf],{type:'application/pdf'}),'smoke.pdf');form.set('jobRequestId',job!);const uploaded=await request('/resumes/upload','POST',form);assert.equal(uploaded.response.status,201);
 const stored=(await admin.query('SELECT resume_path FROM public.job_requests WHERE id=$1 AND user_id=$2',[job,owner])).rows[0].resume_path;remember(stored,'resumes');assert.deepEqual(Buffer.from(await(await fetch(stored)).arrayBuffer()),pdf);assert.equal((await fetch(stored,{method:'HEAD'})).status,200);const proxy=await fetch(api+'/public/pdf?url='+encodeURIComponent(stored));assert.equal(proxy.status,200);assert.deepEqual(Buffer.from(await proxy.arrayBuffer()),pdf);report.checks.push('AWS PDF upload/download/HEAD and PDF proxy');
 phase='recording pipeline';const video=Buffer.from([0x1a,0x45,0xdf,0xa3,0x81,0x01,0x02,0x03]);const recording=new FormData();recording.set('file',new Blob([video],{type:'video/webm'}),'smoke.webm');recording.set('jobRequestId',job!);recording.set('requestId',randomUUID());recording.set('expectedRef','');recording.set('durationSeconds','12');const recorded=await request('/recordings/upload','POST',recording);assert.equal(recorded.response.status,201);remember(recorded.body.data.videoUrl,'recordings');assert.equal(recorded.body.data.credits,2);const ranged=await fetch(recorded.body.data.videoUrl,{headers:{Range:'bytes=1-3'}});assert.equal(ranged.status,206);assert.deepEqual(Buffer.from(await ranged.arrayBuffer()),video.subarray(1,4));const retry=await request('/recordings/upload','POST',recording);assert.equal(retry.response.status,201);assert.equal(retry.body.data.credits,2);assert.equal(retry.body.data.videoUrl,recorded.body.data.videoUrl);report.checks.push('AWS recording upload/range and idempotent single credit deduction');
 phase='private S3 access';const privatePath=`aws-local-smoke/${owner}/private.pdf`;objects.push({bucket:'career-identity-submissions',path:privatePath});await storageService.uploadFile('career-identity-submissions',privatePath,pdf,'application/pdf');assert.equal((await fetch(await storageService.assetUrl(privatePath))).status,200);assert.equal((await fetch(`${api}/assets/career-identity-submissions/${privatePath}`)).status,403);report.checks.push('private signed download and generic route denial');
 phase='admin identity read';await admin.query("INSERT INTO public.crm_admins(email,role,added_by) VALUES($1,'admin','disposable AWS verification')",[email]);assert.equal((await request('/career-identity/admin/requests')).response.status,200);await admin.query('DELETE FROM public.crm_admins WHERE email=$1',[email]);report.checks.push('Career Identity admin listing against restored production schema');
 phase='browser frontend';const {createServer}=await import('../../node_modules/vite/dist/node/index.js');vite=await createServer({root:fileURLToPath(root),server:{host:'127.0.0.1',port:5181,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:4181',changeOrigin:true}}}});await vite.listen();browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage();page.setDefaultTimeout(60000);const forbidden:string[]=[];await page.setRequestInterception(true);page.on('request',(r:any)=>{const u=r.url();if(/\/auth\/v1|\/rest\/v1|\/realtime\/v1/.test(u))forbidden.push('legacy request');if(u.startsWith('http://localhost:')||u.startsWith('http://127.0.0.1:')||u.startsWith('data:')||u.startsWith('blob:'))void r.continue();else void r.abort();});await page.goto(origin+'/auth');await page.waitForSelector('input[name="email"]');await page.type('input[name="email"]',company);await page.type('input[name="password"]',password);await page.click('form button[type="submit"]');await page.waitForFunction(()=>location.pathname==='/dashboard');await page.reload();const session=await page.evaluate(async()=>{const r=await fetch('/api/v1/auth/session',{credentials:'include'});return r.status;});assert.equal(session,200);await page.goto(origin+'/profile');await page.waitForSelector('input[name="firstName"]');assert.equal(await page.$eval('input[name="firstName"]',(e:any)=>e.value),'AWS Smoke');assert.deepEqual(forbidden,[]);report.checks.push('actual frontend company-email sign-in, reload/session restoration, profile and no Supabase calls');
 phase='logout';assert.equal((await request('/auth/logout','POST')).response.status,200);assert.equal((await request('/auth/session')).response.status,401);report.checks.push('logout revocation');report.ok=true;
}catch(error:any){report.ok=false;report.failedPhase=phase;report.code=error.code??error.name??'CHECK_FAILED';report.detail=error instanceof assert.AssertionError?String(error.message).slice(0,160):undefined;process.exitCode=1;}
finally{
 await browser?.close();await vite?.close();if(server)await new Promise<void>(resolve=>server.close(()=>resolve()));await closeCustomAuthDatabase();
 try{
  // Discover only this generated account's files if an assertion failed before remember().
  if(owner){for(const row of(await admin.query('SELECT resume_path AS url FROM public.job_requests WHERE user_id=$1 UNION ALL SELECT r.storage_path FROM public.recordings r JOIN public.job_requests j ON j.id=r.job_request_id WHERE j.user_id=$1',[owner])).rows){if(typeof row.url==='string'&&row.url.startsWith(api+'/assets/')){const parts=row.url.slice((api+'/assets/').length).split('/');const bucket=parts.shift()!;remember(row.url,bucket);}}}
  for(const object of objects)await storageService.removeFile(object.bucket,object.path);
  await admin.query('BEGIN');await admin.query('DELETE FROM public.crm_admins WHERE email=$1',[email]);if(owner){await admin.query('DELETE FROM public.recordings WHERE job_request_id IN (SELECT id FROM public.job_requests WHERE user_id=$1)',[owner]);await admin.query('DELETE FROM public.job_requests WHERE user_id=$1',[owner]);await admin.query('DELETE FROM public.auth_users WHERE id=$1 AND email=$2',[owner,email]);}await admin.query('COMMIT');
  report.after=(await admin.query('SELECT (SELECT count(*) FROM public.auth_users) AS users,(SELECT count(*) FROM public.auth_sessions) AS sessions')).rows[0];assert.deepEqual(report.after,report.before);report.syntheticRowsAndObjectsRemoved=true;
 }catch(error:any){await admin.query('ROLLBACK').catch(()=>{});report.syntheticRowsAndObjectsRemoved=false;report.cleanupCode=error.code??error.name;process.exitCode=1;}
 save();console.log(JSON.stringify(report));await admin.end();process.exit(process.exitCode??0);
}
