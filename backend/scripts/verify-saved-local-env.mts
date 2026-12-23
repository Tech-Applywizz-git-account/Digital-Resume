/** Tests already-running localhost servers with their saved AWS environment. Synthetic account only. */
import 'dotenv/config';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';import {parse} from 'dotenv';
import {randomUUID,randomBytes} from 'node:crypto';import assert from 'node:assert/strict';
import {Client} from 'pg';import puppeteer from 'puppeteer';
import {createAuthDatabase} from '../src/config/authDatabase.js';import {AuthRepository} from '../src/repositories/auth.repository.js';import {CustomAuthService} from '../src/services/auth/customAuth.service.js';
if(process.argv[2]!=='--saved-aws-local')throw Error('Explicit --saved-aws-local required');
const target=new URL(process.env.DATABASE_URL!);assert(target.hostname.endsWith('.us-east-2.rds.amazonaws.com'));assert.equal(target.username,'digital_resume_service');assert.equal(process.env.NODE_ENV,'development');assert.equal(process.env.S3_BUCKET,'digitalresume-s3');assert.equal(process.env.S3_ASSET_BASE_URL,'http://localhost:4001/api/v1/assets');
const local=new URL('../../.migration-local/',import.meta.url),journal=new URL('saved-env-smoke-cleanup.json',local);
const db=createAuthDatabase(process.env.DATABASE_URL!,process.env.DATABASE_SSL_MODE!,false,process.env.DATABASE_CA_CERT);
const cfg=parse(readFileSync(new URL('aws-migration.env',local))),url=new URL(cfg.DATABASE_URL);assert.equal(url.hostname,target.hostname);assert.equal(url.pathname,target.pathname);
for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
const admin=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:process.env.DATABASE_CA_CERT},connectionTimeoutMillis:10000});
const email=`saved-env-smoke-${randomUUID()}@example.invalid`,company=`work-${email}`,password=`Local-Test-${randomBytes(18).toString('hex')}`;
let id:string|undefined,browser:any,phase='connect';const report:any={checks:[]};
try{
 await admin.connect();
 if(existsSync(journal)){const prior=JSON.parse(readFileSync(journal,'utf8'));assert(/^saved-env-smoke-[a-f0-9-]+@example\.invalid$/.test(prior.email));await admin.query('DELETE FROM public.auth_users WHERE email=$1',[prior.email]);}
 phase='create temporary account';writeFileSync(journal,JSON.stringify({email}),{mode:0o600});
 const account=await new CustomAuthService(new AuthRepository(db.sql)).createAccount(['admin'],{email,password});id=account.id;writeFileSync(journal,JSON.stringify({id,email}),{mode:0o600});
 await db.sql.query('UPDATE public.users SET company_email=$2 WHERE id=$1',[id,company]);await admin.query("INSERT INTO public.profiles(id,email,first_name,last_name,credits_remaining,tier) VALUES($1,$2,'Local','Verification',3,'digital_resume')",[id,email]);
 phase='browser login';browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage();page.setDefaultTimeout(60000);await page.setRequestInterception(true);const forbidden:string[]=[];
 page.on('request',(request:any)=>{const value=request.url();if(/\/auth\/v1|\/rest\/v1|\/realtime\/v1/.test(value))forbidden.push('legacy');if(value.startsWith('http://localhost:')||value.startsWith('http://127.0.0.1:')||value.startsWith('data:')||value.startsWith('blob:'))void request.continue();else void request.abort();});
 await page.goto('http://localhost:5174/auth');await page.waitForSelector('input[name="email"]');await page.type('input[name="email"]',company);await page.type('input[name="password"]',password);await page.click('form button[type="submit"]');await page.waitForFunction(()=>location.pathname==='/dashboard');report.checks.push('company-email sign-in using saved local env');
 phase='session reload';await page.reload();const session=await page.evaluate(async()=>{const response=await fetch('/api/v1/auth/session',{credentials:'include'});return {status:response.status,body:await response.json()};});assert.equal(session.status,200);assert.equal(session.body.data.user.id,id);report.checks.push('same-origin Vite proxy and cookie restore');
 phase='profile';await page.goto('http://localhost:5174/profile');await page.waitForSelector('input[name="firstName"]');assert.equal(await page.$eval('input[name="firstName"]',(element:any)=>element.value),'Local');assert.deepEqual(forbidden,[]);report.checks.push('profile UI and no Supabase requests');report.ok=true;
}catch(error:any){report.ok=false;report.failedPhase=phase;report.code=error.code??error.name;process.exitCode=1;}
finally{
 await browser?.close();await admin.query('DELETE FROM public.auth_users WHERE email=$1',[email]);report.temporaryAccountRemoved=Number((await admin.query('SELECT count(*) AS n FROM public.auth_users WHERE email=$1',[email])).rows[0].n)===0;
 report.users=(await admin.query('SELECT count(*) AS n FROM public.auth_users')).rows[0].n;report.sessions=(await admin.query('SELECT count(*) AS n FROM public.auth_sessions')).rows[0].n;
 writeFileSync(new URL('saved-env-browser-verification.json',local),JSON.stringify(report),{mode:0o600});console.log(JSON.stringify(report));await db.close();await admin.end();
}
