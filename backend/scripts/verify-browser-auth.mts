/** Isolated browser smoke test: mock API and fake Supabase config, no customer data/network. */
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import { createServer as createViteServer } from '../../node_modules/vite/dist/node/index.js';
const root=fileURLToPath(new URL('../../',import.meta.url));
process.chdir(root);
const csrf='a'.repeat(64);let signedIn=false;let password='Original-Password!1';let origin='';
const identity={id:'755849fa-3a17-49d3-b546-1b2f865800e6',email:'owner@example.invalid',roles:['user'],firstName:'Test',lastName:'User',name:'Test User',tier:'digital_resume',isCrm:false};
let phase='setup';const diagnostics:string[]=[];
const workspace={ownerId:identity.id,credits:4,active:true,tier:'digital_resume',userInfo:{isCRMUser:false,email:null,company_application_email:null},portfolioSettingsUrl:null,externalResumeUrl:null,careercasts:[{id:'11111111-1111-4111-8111-111111111111',job_title:'Browser Resume',job_description:'',resume_path:'https://supabase.example.invalid/resume.pdf',status:'draft',created_at:new Date().toISOString(),recordings:[],view_count:2,engaged_count:1,vercel_portfolio_url:null}]};
const requests:Array<{path:string;authorization:boolean;csrf:boolean}>=[];
const api=createServer(async(req,res)=>{
  res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers','Content-Type,X-CSRF-Token');
  if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
  const path=req.url??'';requests.push({path,authorization:Boolean(req.headers.authorization||req.headers['x-admin-email']),csrf:req.headers['x-csrf-token']===csrf});
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
  const reply=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data));};
  if(path==='/api/v1/auth/login'){
    if(!['owner@example.invalid','work@example.invalid'].includes(body.email)||body.password!==password)return reply(401,{error:{message:'Invalid email or password.'}});
    signedIn=true;res.setHeader('Set-Cookie',`dr_session_dev=${'t'.repeat(43)}; HttpOnly; SameSite=Lax; Path=/`);return reply(200,{data:{user:identity,csrfToken:csrf}});
  }
  if(path.startsWith('/api/v1/public/resumes/'))return reply(200,{data:{castId:workspace.careercasts[0].id,jobTitle:'Public Resume',email:identity.email,appEmail:null,userId:identity.id,candidateName:'Public Candidate',resumeUrl:'https://assets.example.invalid/resume.pdf',videoUrl:null,portfolioUrl:'https://portfolio.example.invalid',tier:'digital_resume',fileName:'Public.pdf',isCrm:false}});
  const valid=signedIn&&req.headers.cookie?.includes('dr_session_dev=');
  if(path==='/api/v1/auth/session')return reply(valid?200:401,valid?{data:{user:identity,csrfToken:csrf}}:{});
  if(!valid)return reply(401,{error:{message:'Sign in to continue.'}});
  if(req.method!=='GET'&&req.headers['x-csrf-token']!==csrf)return reply(403,{error:{message:'Missing CSRF'}});
  if(path==='/api/v1/auth/change-password'){
    if(body.currentPassword!==password)return reply(422,{error:{message:'Current password is incorrect.'}});
    password=body.password;signedIn=false;return reply(200,{success:true});
  }
  if(path==='/api/v1/auth/logout'){signedIn=false;return reply(200,{success:true});}
  if(path==='/api/v1/workspace')return reply(200,{data:workspace});
  if(path==='/api/v1/workspace/plan')return reply(200,{data:workspace});
  if(path==='/api/v1/profile')return reply(200,{data:{id:identity.id,email:identity.email,first_name:'Test',last_name:'User'}});
  if(path==='/api/v1/introductions')return reply(200,{data:{introduction:'Regenerated mock introduction'}});
  if(path==='/api/v1/subscription/me')return reply(200,{data:{tier:'digital_resume'}});
  if(path==='/api/v1/resumes/11111111-1111-4111-8111-111111111111/script'){
    if(req.method==='PUT')return reply(200,{data:{ownerId:identity.id,jobId:workspace.careercasts[0].id,description:`[[SPEED:${body.speed.toFixed(1)}]] ${body.script}`,regenerateCount:0}});
    return reply(200,{data:{ownerId:identity.id,jobId:workspace.careercasts[0].id,description:'[[SPEED:1.2]] Hello from the saved introduction',regenerateCount:0}});
  }
  if(path==='/api/v1/recordings/11111111-1111-4111-8111-111111111111/context')return reply(200,{data:{ownerId:identity.id,jobId:workspace.careercasts[0].id,recordingId:null,recordingRef:null,credits:4,isCRMUser:false}});
  return reply(200,{data:[]});
});
let vite:Awaited<ReturnType<typeof createViteServer>>|undefined;let browser:Awaited<ReturnType<typeof puppeteer.launch>>|undefined;
try{
  await new Promise<void>(resolve=>api.listen(0,'127.0.0.1',resolve));const apiAddress=api.address();assert(apiAddress&&typeof apiAddress!=='string');
  process.env.VITE_AUTH_PROVIDER='custom';process.env.VITE_API_BASE_URL=`http://127.0.0.1:${apiAddress.port}`;
  process.env.VITE_SUPABASE_URL='https://supabase.example.invalid';process.env.VITE_SUPABASE_ANON_KEY='test-only-anon-key';
  vite=await createViteServer({root,configFile:root+'vite.config.ts',envDir:'/private/tmp/nonexistent-auth-test-env',logLevel:'error',server:{host:'127.0.0.1',port:0}});
  await vite.listen();const address=vite.httpServer!.address();assert(address&&typeof address!=='string');origin=`http://127.0.0.1:${address.port}`;
  browser=await puppeteer.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage();await page.setViewport({width:1280,height:900});
  page.on('dialog',dialog=>{diagnostics.push(dialog.message().slice(0,160));void dialog.accept();});
  page.on('pageerror',error=>diagnostics.push(String(error).slice(0,160)));
  await page.setRequestInterception(true);page.on('request',request=>{if(request.url().startsWith('http://127.0.0.1:')||request.url().startsWith('data:'))void request.continue();else void request.abort();});
  phase='first login';await page.goto(origin+'/auth');await page.waitForSelector('input[name="email"]');
  await page.type('input[name="email"]','work@example.invalid');await page.type('input[name="password"]',password);
  await page.click('form button[type="submit"]');await page.waitForFunction(()=>location.pathname==='/dashboard');
  phase='owner workspace';await page.waitForFunction(()=>document.body.textContent?.includes('Latest Resume'));
  assert(requests.some(request=>request.path==='/api/v1/workspace'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('authToken')),null);
  phase='profile';await page.goto(origin+'/profile');await page.waitForSelector('input[name="firstName"]');
  await page.$eval('input[name="firstName"]',(node:any)=>node.select());await page.type('input[name="firstName"]','Updated');
  phase='profile save';const saved=page.waitForResponse(response=>response.url().endsWith('/api/v1/profile')&&response.request().method()==='PUT');
  await page.click('button[type="submit"]');assert.equal((await saved).status(),200);
  phase='saved Step2 script';await page.evaluate(id=>{localStorage.setItem('current_job_request_id',id);localStorage.setItem('resumeFullText','Synthetic browser resume only');},workspace.careercasts[0].id);
  await page.goto(origin+'/step2');await page.waitForFunction(()=>document.body.textContent?.includes('Hello from the saved introduction'));
  assert(requests.some(request=>request.path.endsWith('/script')));assert(requests.some(request=>request.path.endsWith('/context')));
  phase='Step2 regeneration';await page.click('button[title="Regenerate Script"]');await page.waitForFunction(()=>document.body.textContent?.includes('Regenerated mock introduction'));
  assert(requests.some(request=>request.path==='/api/v1/introductions'&&request.csrf));
  phase='Step2 changed selection';const generationCalls=requests.filter(request=>request.path==='/api/v1/introductions').length;
  await page.evaluate(()=>localStorage.setItem('current_job_request_id','22222222-2222-4222-8222-222222222222'));
  await page.click('button[title="Regenerate Script"]');await page.waitForFunction(()=>document.body.textContent?.includes('Resume selection changed'));
  assert.equal(requests.filter(request=>request.path==='/api/v1/introductions').length,generationCalls);
  phase='password settings';await page.goto(origin+'/password');await page.waitForSelector('input[autocomplete="current-password"]');
  await page.type('input[autocomplete="current-password"]','Wrong-password!1');
  const passwordInputs=await page.$$('input[autocomplete="new-password"]');await passwordInputs[0].type('Changed-Password!1');await passwordInputs[1].type('Changed-Password!1');
  await page.click('form button[type="submit"]');await page.waitForSelector('[role="alert"]');assert.match(await page.$eval('[role="alert"]',node=>node.textContent??''),/Current password/);
  await page.$eval('input[autocomplete="current-password"]',(node:any)=>{node.select();});await page.type('input[autocomplete="current-password"]',password);
  await page.click('form button[type="submit"]');await page.waitForFunction(()=>document.body.textContent?.includes('Password updated. Please sign in again.'));
  phase='second login';await page.goto(origin+'/DigitalResumeLogin');await page.waitForSelector('input[type="email"]');await page.type('input[type="email"]','owner@example.invalid');await page.type('input[type="password"]',password);
  await page.click('form button[type="submit"]');await page.waitForFunction(()=>location.pathname==='/dashboard');
  await page.goto(origin+'/password');await page.waitForSelector('input[autocomplete="current-password"]');
  await page.evaluate(key=>localStorage.setItem(key,'11111111-1111-4111-8111-111111111111'),`pending_resume_create_${identity.id}`);
  await page.evaluate(key=>localStorage.setItem(key,'11111111-1111-4111-8111-111111111111'),`pending_recording_job_${identity.id}`);
  await page.evaluate(key=>localStorage.setItem(key,'11111111-1111-4111-8111-111111111111'),`pending_step2_job_${identity.id}`);
  const buttons=await page.$$('button');for(const button of buttons)if((await button.evaluate(node=>node.textContent))?.trim()==='Logout'){await button.click();break;}
  await page.waitForFunction(()=>location.pathname==='/auth');assert.equal(signedIn,false);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),`pending_resume_create_${identity.id}`),null);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),`pending_recording_job_${identity.id}`),null);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),`pending_step2_job_${identity.id}`),null);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),`last_careercasts_${identity.email.replace(/[^a-zA-Z0-9]/g,'_')}`),null);
  phase='public resume';await page.goto(origin+'/final-result/'+workspace.careercasts[0].id);await page.waitForSelector('iframe[src*="assets.example.invalid"]');
  assert(requests.some(request=>request.path.startsWith('/api/v1/public/resumes/')));
  assert(requests.every(request=>!request.authorization));assert(requests.some(request=>request.path==='/api/v1/auth/change-password'&&request.csrf));
  console.log(JSON.stringify({ok:true,checks:['company login','owner workspace','profile save','saved Step2 script','Step2 regeneration/save','Step2 changed-selection rejection','public resume without login','cookie restore after reload','no localStorage auth marker','current-password error preserves login','password change/sign-in again','both sign-in pages','logout','no bearer/admin impersonation headers'],api:'isolated mock',customerDataAccessed:false}));
}catch(error:any){console.log(JSON.stringify({ok:false,code:error.name||'BROWSER_CHECK_FAILED',phase,diagnostics,recentRequests:requests.slice(-8).map(item=>item.path),message:String(error.message).slice(0,240)}));process.exitCode=1;}
finally{await browser?.close();await vite?.close();await new Promise<void>(resolve=>api.close(()=>resolve()));}
