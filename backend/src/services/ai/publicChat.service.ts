import type {AuthSql} from '../../repositories/auth.repository.js';
import type {PublicResumeService} from '../resume/publicResume.service.js';
import type {Completion} from './introduction.service.js';
import {AzureUsageService} from './azureUsage.service.js';
import {AppError,ValidationError} from '../../types/errors.js';
export interface PublicChatInput{resumeId:string;profileEmail?:string;resumeText:string;question:string;messages:Array<{role:'user'|'assistant';content:string}>;recruiterMode:boolean}
interface Provider{generate(input:PublicChatInput):Promise<Completion>;failureMetadata?:{model:string;deployment:string;provider?:'azure'|'anthropic'}}
export class PublicChatService{
 constructor(private readonly database:AuthSql,private readonly resumes:Pick<PublicResumeService,'resolve'|'resolveProfile'>,private readonly provider:Provider){}
 async answer(input:PublicChatInput){
  if(!input.resumeText?.trim()||input.resumeText.length>100000||!input.question?.trim()||input.question.length>10000||!Array.isArray(input.messages)||input.messages.length>100||input.messages.some(message=>!['user','assistant'].includes(message.role)||typeof message.content!=='string'||message.content.length>10000))throw new ValidationError({message:'Provide a resume, question and supported conversation history.'});
  const resume=input.resumeId==='profile'||input.resumeId==='api-resume'?await this.resumes.resolveProfile(input.profileEmail??''):await this.resumes.resolve(input.resumeId);
  const owner=resume.userId&&resume.email?{id:resume.userId,email:resume.email}:null;const usage=new AzureUsageService(this.database);let completion:Completion;const start=Date.now();
  try{completion=await this.provider.generate({...input,messages:input.messages.slice(-6)});}
  catch(error){if(owner)await usage.record(null,owner,'resume_chat',{text:'',...this.provider.failureMetadata,responseTimeMs:Date.now()-start},false);if(error instanceof AppError)throw error;throw new AppError(502,'AI_PROVIDER_FAILED','Resume chat is temporarily unavailable. Please retry.');}
  if(owner)await usage.record(null,owner,'resume_chat',completion,true);return {answer:completion.text};
 }
}
