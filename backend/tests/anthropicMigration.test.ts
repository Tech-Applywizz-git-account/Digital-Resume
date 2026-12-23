import {it,expect,vi,afterEach} from 'vitest';
import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';
import {createAnthropicProvider} from '../src/services/ai/anthropicProvider.js';
import {clearAnthropicModelCache} from '../src/services/ai/anthropicManager.js';
import {IntroductionService} from '../src/services/ai/introduction.service.js';
import {AuthRepository} from '../src/repositories/auth.repository.js';
import {CustomAuthService} from '../src/services/auth/customAuth.service.js';
afterEach(()=>{vi.unstubAllEnvs();clearAnthropicModelCache();});
it('preserves discovered Claude model fallback and normalizes usage without a Supabase client',async()=>{
 vi.stubEnv('ANTHROPIC_API_KEY','fake-server-key');vi.stubEnv('ANTHROPIC_WORKSPACE_ID','test-workspace');vi.stubEnv('ANTHROPIC_MODEL','claude-sonnet-5-5');
 const transport=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({data:[{id:'claude-sonnet-5'}],has_more:false}),{status:200})).mockResolvedValueOnce(new Response(JSON.stringify({model:'claude-sonnet-5',content:[{type:'text',text:'Hello candidate'}],usage:{input_tokens:12,output_tokens:7}}),{status:200,headers:{'request-id':'fake-request'}}));
 const result=await createAnthropicProvider({maxTokens:800},transport).generate('Synthetic prompt');
 expect(result).toMatchObject({text:'Hello candidate',provider:'anthropic',model:'claude-sonnet-5',usage:{prompt_tokens:12,completion_tokens:7,total_tokens:19}});
 const payload=JSON.parse(transport.mock.calls[1][1].body);expect(payload.model).toBe('claude-sonnet-5');expect(payload.max_tokens).toBe(800);
 vi.stubEnv('ANTHROPIC_API_KEY','');await expect(createAnthropicProvider({maxTokens:800},transport).generate('Prompt')).rejects.toMatchObject({code:'AI_NOT_CONFIGURED',statusCode:503});
});
it('records Claude daily usage in PostgreSQL and preserves successful totals after a later failure',async()=>{
 const db=new PGlite();try{
  await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
  await db.exec(readFileSync(new URL('../migrations/auth/006_replace_supabase_session_checks.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
  await db.exec('CREATE ROLE digital_resume_owner; CREATE ROLE digital_resume_service;');
  await db.exec(`CREATE TABLE public.claude_token_usage(id uuid DEFAULT gen_random_uuid(),lead_id integer,user_id uuid,email text NOT NULL,product text,task_date date,task_type text,source text,model text,deployment_name text,azure_request_id text,total_input_tokens integer,total_output_tokens integer,total_completion_tokens integer,api_input_tokens_list text,api_output_tokens_list text,api_completion_tokens text,response_time_ms integer,is_success boolean,error_message text,created_at timestamptz DEFAULT now());`);
  await db.exec(readFileSync(new URL('../../docs/migration/sql/rds/003_claude_usage.sql',import.meta.url),'utf8'));
  const adapt=(client:any):any=>({query:(text:string,values?:unknown[])=>client.query(text,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});const sql=adapt(db);
  const auth=new CustomAuthService(new AuthRepository(sql));const owner=await auth.createAccount(['admin'],{email:'claude-test@example.invalid',password:'Synthetic-Password-123!'});const {token}=await auth.login(owner.email,'Synthetic-Password-123!','192.0.2.99');
  const generate=vi.fn().mockResolvedValue({text:'Hello owner',provider:'anthropic',model:'claude-sonnet-5',deployment:'claude-sonnet-5',usage:{prompt_tokens:12,completion_tokens:7,total_tokens:19}});
  const service=new IntroductionService(sql,{generate,failureMetadata:{model:'claude-sonnet-5-5',deployment:'claude-sonnet-5-5',provider:'anthropic'}});
  await service.generate(token,{prompt:'Synthetic',taskType:'generate_introduction'});await service.generate(token,{prompt:'Again',taskType:'generate_introduction'});
  generate.mockRejectedValueOnce(Error('private provider error'));await expect(service.generate(token,{prompt:'Failure',taskType:'generate_introduction'})).rejects.toMatchObject({code:'AI_PROVIDER_FAILED'});
  expect((await db.query('SELECT user_id,source,model,total_input_tokens,total_output_tokens,api_input_tokens_list,is_success,error_message FROM public.claude_token_usage')).rows).toEqual([{user_id:owner.id,source:'Claude',model:'claude-sonnet-5',total_input_tokens:24,total_output_tokens:14,api_input_tokens_list:'12,12',is_success:true,error_message:'AI_PROVIDER_FAILED'}]);
 }finally{await db.close();}
});
