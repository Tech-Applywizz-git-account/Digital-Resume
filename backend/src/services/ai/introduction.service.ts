import type {AuthSql} from '../../repositories/auth.repository.js';
import {withAuthSession} from '../../config/authQueryContext.js';
import {readOwner,type OwnerIdentity} from '../../repositories/ownerAccess.js';
import {AppError,ValidationError} from '../../types/errors.js';
import {AzureUsageService} from './azureUsage.service.js';
interface Settings{endpoint:string;apiKey:string;apiVersion:string;deployment:string;maxTokens:number;model?:string;systemPrompt?:string;history?:Array<{role:'user'|'assistant';content:string}>}
export interface Completion{text:string;provider?:'azure'|'anthropic';model?:string;deployment?:string;requestId?:string;usage?:{prompt_tokens?:number;completion_tokens?:number;total_tokens?:number};responseTimeMs?:number}
interface Provider{generate(prompt:string):Promise<Completion>;failureMetadata?:{model:string;deployment:string;provider?:'azure'|'anthropic'}}
type Input={prompt:string;taskType:'generate_introduction'|'rerecording'};
/** Same deployment-based request as the existing AzureOpenAI handler, with bounded timeout. */
export function createAzureIntroductionProvider(settings:Settings,transport:typeof fetch=fetch):Provider{
 return {failureMetadata:{model:settings.model||settings.deployment,deployment:settings.deployment},async generate(prompt){
  let endpoint:URL;try{endpoint=new URL(settings.endpoint);}catch{throw new AppError(503,'AI_NOT_CONFIGURED','Introduction generation is not configured.');}
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!settings.apiKey||!settings.apiVersion||!settings.deployment||!Number.isInteger(settings.maxTokens)||settings.maxTokens<1||settings.maxTokens>32768)throw new AppError(503,'AI_NOT_CONFIGURED','Introduction generation is not configured.');
  const url=`${endpoint.toString().replace(/\/+$/,'')}/openai/deployments/${encodeURIComponent(settings.deployment)}/chat/completions?api-version=${encodeURIComponent(settings.apiVersion)}`;
  const start=Date.now();
  try{
   const response=await transport(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{'Content-Type':'application/json','api-key':settings.apiKey},body:JSON.stringify({messages:[{role:'system',content:settings.systemPrompt??'You are a professional career coach.'},...(settings.history??[]),{role:'user',content:prompt}],max_completion_tokens:settings.maxTokens})});
   if(!response.ok)throw new Error('AI_PROVIDER_FAILED');const body=await response.json() as any;const text=body?.choices?.[0]?.message?.content;
   if(typeof text!=='string'||!text.trim()||text.length>99970)throw new Error('AI_PROVIDER_FAILED');
   return {text,model:typeof body.model==='string'?body.model:settings.deployment,deployment:settings.deployment,requestId:typeof body.id==='string'?body.id:undefined,usage:body.usage,responseTimeMs:Date.now()-start};
  }catch{throw new AppError(502,'AI_PROVIDER_FAILED','Introduction generation failed. Please retry.');}
 }};
}
export class IntroductionService{
 constructor(private readonly database:AuthSql,private readonly provider:Provider){}

 async generate(token:string,input:Input){
  if(typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>100000||!['generate_introduction','rerecording'].includes(input.taskType))throw new ValidationError({message:'Provide a supported introduction prompt and task.'});
  const owner=await withAuthSession(this.database,token,async sql=>readOwner(sql));let response:Completion;const start=Date.now();
  try{response=await this.provider.generate(input.prompt);}catch(error){await new AzureUsageService(this.database).record(token,owner,input.taskType,{text:"",...this.provider.failureMetadata,responseTimeMs:Date.now()-start},false);if(error instanceof AppError)throw error;throw new AppError(502,'AI_PROVIDER_FAILED','Introduction generation failed. Please retry.');}
  await new AzureUsageService(this.database).record(token,owner,input.taskType,response,true);return {introduction:response.text};
 }
}
