import {createAnthropicMessage,getAnthropicConfig,getPrimaryAnthropicModel} from './anthropicManager.js';
import type {Completion} from './introduction.service.js';
import {AppError} from '../../types/errors.js';
import {logger} from '../../logger/index.js';

/** Retains main's model discovery, bounded retries, fallback and thinking compatibility. */
export function createAnthropicProvider(settings:{maxTokens:number;systemPrompt?:string;history?:Array<{role:'user'|'assistant';content:string}>},transport:typeof fetch=fetch){
 return {failureMetadata:{model:getPrimaryAnthropicModel(),deployment:getPrimaryAnthropicModel(),provider:'anthropic' as const},async generate(prompt:string):Promise<Completion>{
  const config=getAnthropicConfig();
  if(!config||!Number.isInteger(settings.maxTokens)||settings.maxTokens<1||settings.maxTokens>32768)throw new AppError(503,'AI_NOT_CONFIGURED','Configure the server Anthropic credentials and token limit.');
  const started=Date.now();
  try{
   const response=await createAnthropicMessage({system:settings.systemPrompt??'You are a professional career coach.',messages:[...(settings.history??[]),{role:'user',content:prompt}],maxTokens:settings.maxTokens,fetchImpl:transport,logger});
   if(typeof response.text!=='string'||!response.text.trim()||response.text.length>99970)throw Error('EMPTY_AI_RESPONSE');
   return {text:response.text,provider:'anthropic',model:response.model,deployment:response.selectedModel,requestId:response.requestId??undefined,usage:response.usage,responseTimeMs:Date.now()-started};
  }catch(error:any){throw new AppError(error.status===503?503:502,'AI_PROVIDER_FAILED','AI generation failed. Please retry.');}
 }};
}
