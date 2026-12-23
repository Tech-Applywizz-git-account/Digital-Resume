import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {describe,it,expect,vi} from 'vitest';
import {IntroductionService,createAzureIntroductionProvider} from '../src/services/ai/introduction.service.js';
import {AuthRepository} from '../src/repositories/auth.repository.js';import {CustomAuthService} from '../src/services/auth/customAuth.service.js';
describe('custom introduction and usage',()=>{
 it('uses the existing Azure deployment request and hides provider errors/configuration',async()=>{
  const transport=vi.fn().mockResolvedValue(new Response(JSON.stringify({choices:[{message:{content:'Hello candidate'}}],usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7},model:'model',id:'request'}),{status:200}));
  const provider=createAzureIntroductionProvider({endpoint:'https://azure.example/',apiKey:'secret-test',apiVersion:'2024-10-21',deployment:'career',maxTokens:800},transport);
  expect(await provider.generate('Resume prompt')).toMatchObject({text:'Hello candidate',model:'model',usage:{prompt_tokens:3}});
  expect(transport.mock.calls[0][0]).toBe('https://azure.example/openai/deployments/career/chat/completions?api-version=2024-10-21');
  expect(JSON.parse(transport.mock.calls[0][1].body)).toEqual({messages:[{role:'system',content:'You are a professional career coach.'},{role:'user',content:'Resume prompt'}],max_completion_tokens:800});
  transport.mockResolvedValueOnce(new Response('private-provider-error',{status:500}));await expect(provider.generate('Prompt')).rejects.toMatchObject({code:'AI_PROVIDER_FAILED'});
  await expect(createAzureIntroductionProvider({endpoint:'',apiKey:'',apiVersion:'',deployment:'',maxTokens:800},transport).generate('Prompt')).rejects.toMatchObject({statusCode:503});
 });
 it('derives the owner from session and aggregates usage without creating profiles or credits',async()=>{
  const db=new PGlite();try{
   await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
   await db.exec(readFileSync(new URL('../migrations/auth/006_replace_supabase_session_checks.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
   await db.exec(`CREATE TABLE public.azure_token_usage(id uuid DEFAULT gen_random_uuid(),lead_id bigint,user_id uuid,email text,product text,task_date date,task_type text,source text,model text,deployment_name text,azure_request_id text,total_input_tokens bigint,total_output_tokens bigint,total_completion_tokens bigint,api_input_tokens_list text,api_output_tokens_list text,api_completion_tokens text,response_time_ms bigint,is_success boolean,error_message text);`);
   const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});const sql=adapt(db);const auth=new CustomAuthService(new AuthRepository(sql));const owner=await auth.createAccount(['admin'],{email:'owner@example.com',password:'Owner-Password!'});const {token}=await auth.login(owner.email,'Owner-Password!','192.0.2.33');
   const generate=vi.fn().mockResolvedValue({text:'Hello owner',model:'model',deployment:'career',requestId:'req',usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7},responseTimeMs:5});const service=new IntroductionService(sql,{generate,failureMetadata:{model:'configured-model',deployment:'career'}});
   expect(await service.generate(token,{prompt:'Prompt',taskType:'rerecording'})).toEqual({introduction:'Hello owner'});await service.generate(token,{prompt:'Again',taskType:'rerecording'});
   expect((await db.query('SELECT user_id,email,total_input_tokens,total_output_tokens,total_completion_tokens,api_input_tokens_list,response_time_ms FROM public.azure_token_usage')).rows).toEqual([{user_id:owner.id,email:owner.email,total_input_tokens:6,total_output_tokens:8,total_completion_tokens:14,api_input_tokens_list:'3,3',response_time_ms:10}]);
   generate.mockImplementationOnce(async()=>{await new Promise(resolve=>setTimeout(resolve,10));throw new Error('secret provider detail');});await expect(service.generate(token,{prompt:'Failure',taskType:'rerecording'})).rejects.toMatchObject({code:'AI_PROVIDER_FAILED'});
   expect((await db.query('SELECT is_success,error_message FROM public.azure_token_usage')).rows[0]).toEqual({is_success:false,error_message:'AI_PROVIDER_FAILED'});
   const failed=(await db.query('SELECT model,deployment_name,response_time_ms FROM public.azure_token_usage')).rows[0];expect(failed.model).toBe('configured-model');expect(failed.deployment_name).toBe('career');expect(Number(failed.response_time_ms)).toBeGreaterThanOrEqual(20);
   const {default:express}=await import('express');const {createServer}=await import('node:http');const {createCustomIntroductionRouter}=await import('../src/routes/v1/customIntroduction.routes.js');
   const {csrfToken}=await import('../src/middleware/customSession.js');const app=express();app.use(express.json());app.use('/introductions',createCustomIntroductionRouter(()=>service,()=>auth,{origins:['http://localhost:5173'],secureCookies:false}));app.use((err:any,_req:any,res:any,_next:any)=>res.status(err.statusCode??500).json({error:{code:err.code}}));
   const server=createServer(app);await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
   try{const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const url=`http://127.0.0.1:${address.port}/introductions`;
    const headers={'Content-Type':'application/json',Cookie:`dr_session_dev=${token}`,Origin:'http://localhost:5173','X-CSRF-Token':csrfToken(token)};
    expect((await fetch(url,{method:'POST',headers,body:JSON.stringify({prompt:'HTTP prompt',taskType:'generate_introduction'})})).status).toBe(200);
    expect((await fetch(url,{method:'POST',headers,body:JSON.stringify({prompt:'Forged',ownerId:owner.id})})).status).toBe(422);
    expect((await fetch(url,{method:'POST',headers:{...headers,'X-CSRF-Token':''},body:JSON.stringify({prompt:'No CSRF'})})).status).toBe(403);
    expect((await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','x-admin-email':owner.email},body:JSON.stringify({prompt:'No cookie'})})).status).toBe(401);
   }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
   await db.exec('DROP TABLE public.azure_token_usage');expect(await service.generate(token,{prompt:'Still works',taskType:'generate_introduction'})).toEqual({introduction:'Hello owner'});
   await auth.logout(token);const calls=generate.mock.calls.length;await expect(service.generate(token,{prompt:'No access',taskType:'generate_introduction'})).rejects.toMatchObject({statusCode:401});expect(generate).toHaveBeenCalledTimes(calls);
  }finally{await db.close();}
 });
});
