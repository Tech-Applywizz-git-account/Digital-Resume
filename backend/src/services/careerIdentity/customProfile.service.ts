import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { readOwner,readOwnerCrm,safeOwnerEmails } from '../../repositories/ownerAccess.js';
import { AppError,ConflictError,ForbiddenError,NotFoundError,ValidationError } from '../../types/errors.js';
import { toCareerIdentityProfileDTO as dto } from './profileDTO.js';
interface Dependencies{sourceUrl(path:string,bucket:string):string;assetUrl(path:string):Promise<string>;theme():string;avatar(emails:string[]):Promise<{gender:string;profileImageUrl:string|null}|null>}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const clarityDefault=()=>({projectId:null,accountEmail:null,accountType:null,role:'member',status:'disabled',clientConsent:{accepted:false,acceptedAt:null,revokedAt:null},notes:null});
export class CustomCareerIdentityProfileService{
 constructor(private readonly database:AuthSql,private readonly dependencies:Dependencies){}
 private async setup<T>(work:()=>Promise<T>){try{return await work();}catch(error){if(['42P01','42703','42883','42501'].includes((error as {code?:string}).code??''))throw new AppError(503,'CI_PROFILE_SETUP_REQUIRED','Career Identity is temporarily unavailable. Please contact support.');throw error;}}
 private async job(sql:AuthSql,id:string){
  if(!uuid.test(id))return null;
  const crm=(await sql.query<any>('SELECT * FROM public.crm_job_requests WHERE id=$1',[id])).rows[0];
  const regular=(await sql.query<any>('SELECT * FROM public.job_requests WHERE id=$1',[id])).rows[0];
  if(crm&&regular&&crm.user_id!==regular.user_id)throw new ConflictError('Conflicting resume ownership.');
  const record=crm??regular;return record?{...record,isCrm:Boolean(crm)}:null;
 }
 private async profile(sql:AuthSql,id:string,lock=false){return(await sql.query<any>(`SELECT * FROM public.profiles WHERE id=$1${lock?' FOR UPDATE':''}`,[id])).rows[0]??null;}
 private tier(profile:any){return profile?.tier==='career_identity'?'career_identity':profile?'digital_resume':null;}
 private async project(sql:AuthSql,id:string,byId=false){return(await sql.query<any>(`SELECT * FROM public.career_identity_projects WHERE ${byId?'id':'user_id'}=$1`,[id])).rows[0]??null;}
 private async portfolio(sql:AuthSql,owner:string){return(await sql.query<any>('SELECT url FROM public.portfolio_settings WHERE user_id::text=$1 ORDER BY created_at DESC LIMIT 1',[owner])).rows[0]?.url??null;}
 private url(path:string|undefined|null,bucket:string){return path?this.dependencies.sourceUrl(path,bucket):null;}
 private async derived(sql:AuthSql,job:any,profile:any){
  const table=job.isCrm?'crm_recordings':'recordings',column=job.isCrm?'video_url':'storage_path';
  const recording=(await sql.query<any>(`SELECT ${column} AS path FROM public.${table} WHERE job_request_id=$1 ${job.isCrm?'AND (user_id=$2::uuid OR user_id IS NULL)':''} ORDER BY created_at DESC,id DESC LIMIT 1`,job.isCrm?[job.id,profile.id]:[job.id])).rows[0];
  return {candidateName:profile.full_name||profile.first_name||null,email:job.email??job.candidate_email??null,jobTitle:job.job_title??null,resumeUrl:this.url(job.resume_url??job.resume_path,job.isCrm?'CRM_users_resumes':'resumes'),videoUrl:this.url(recording?.path,job.isCrm?'CRM_users_recordings':'recordings'),portfolioUrl:await this.portfolio(sql,profile.id)};
 }
 private async published(sql:AuthSql,project:any,profile:any){
  const submission=(await sql.query<any>('SELECT * FROM public.career_identity_submissions WHERE id=$1 AND project_id=$2 AND workflow_status=\'published\'',[project.published_submission_id,project.id])).rows[0];
  if(!submission)return null;
  const jobs=['crm_job_requests','job_requests'],recordings=['crm_recordings','recordings'];
  if(!jobs.includes(submission.source_type)||!recordings.includes(submission.recording_source)||((submission.source_type==='crm_job_requests')!==(submission.recording_source==='crm_recordings')))throw new ConflictError('Conflicting submission source.');
  const job=(await sql.query<any>(`SELECT * FROM public.${submission.source_type} WHERE id=$1`,[submission.source_cast_id])).rows[0];
  if(job&&job.user_id!==project.user_id)throw new ConflictError('Conflicting submission ownership.');
  const recording=(await sql.query<any>(`SELECT * FROM public.${submission.recording_source} WHERE id=$1`,[submission.recording_id])).rows[0];
  if(recording&&(recording.job_request_id!==submission.source_cast_id||(submission.recording_source==='crm_recordings'&&recording.user_id!=null&&recording.user_id!==project.user_id)))throw new ConflictError('Conflicting recording ownership.');
  return {submission,job};
 }
 async publicProfile(castId:string){return this.setup(()=>this.database.transaction(async sql=>{
  if(!uuid.test(castId))return {tier:null,profile:null,derived:null};
  const direct=await this.project(sql,castId,true),source=direct?null:await this.job(sql,castId),owner=direct?.user_id??source?.user_id;
  if(!owner)return {tier:null,profile:null,derived:null};
  const profile=await this.profile(sql,owner),tier=this.tier(profile),project=direct??await this.project(sql,owner);
  if(tier!=='career_identity')return {tier,profile:null,derived:null};
  if(project?.published_submission_id){
   const snapshot=await this.published(sql,project,profile);if(!snapshot)return {tier,profile:null,derived:null};const {submission,job}=snapshot;
   return {tier,profile:dto({content:submission.content,themeId:submission.theme_id,status:'published',workflowStatus:'published',clarity:project.clarity_settings,submissionId:submission.id,walletPassUrl:submission.content?.walletPassUrl,createdAt:submission.submitted_at,updatedAt:submission.updated_at},submission.source_cast_id,owner),
    derived:{candidateName:profile?.full_name||profile?.first_name||null,email:profile?.email??null,jobTitle:job?.job_title??null,resumeUrl:await this.dependencies.assetUrl(submission.resume_asset_ref),videoUrl:await this.dependencies.assetUrl(submission.video_asset_ref),portfolioUrl:await this.portfolio(sql,owner)}};
  }
  if(direct||!source||profile?.career_identity_data?.status!=='published')return {tier,profile:null,derived:null};
  const legacy={...profile.career_identity_data,...(project?{clarity:project.clarity_settings}:{})};const result=dto(legacy,castId,owner);
  for(const field of ['walletPassUrl','walletCardUrl','walletCardUpdatedAt'])if(legacy[field])result[field]=legacy[field];
  return {tier,profile:result,derived:await this.derived(sql,source,profile)};
 }));}
 async publicAsset(castId:string,kind:string){
  if(!['resume','video'].includes(kind)||!uuid.test(castId))return null;
  return this.setup(()=>this.database.transaction(async sql=>{
   const direct=await this.project(sql,castId,true),source=direct?null:await this.job(sql,castId),owner=direct?.user_id??source?.user_id;if(!owner)return null;
   const profile=await this.profile(sql,owner);if(this.tier(profile)!=='career_identity')return null;
   const project=direct??await this.project(sql,owner);if(!project?.published_submission_id)return null;
   const snapshot=await this.published(sql,project,profile);return snapshot?this.dependencies.assetUrl(kind==='resume'?snapshot.submission.resume_asset_ref:snapshot.submission.video_asset_ref):null;
  }));
 }
 private async owner<T>(token:string,resumeId:string,work:(sql:AuthSql,owner:{id:string;email:string},profile:any,job:any)=>Promise<T>){return this.setup(()=>withAuthSession(this.database,token,async sql=>{
  const owner=await readOwner(sql),job=await this.job(sql,resumeId);
  if(!job||job.user_id!==owner.id)throw new NotFoundError('Resume');
  const profile=await this.profile(sql,owner.id,true);if(!profile)throw new NotFoundError('Profile');return work(sql,owner,profile,job);
 }));}
 async getProfile(token:string,resumeId:string){return this.owner(token,resumeId,async(sql,owner,profile,job)=>{
  const tier=this.tier(profile);if(tier!=='career_identity')return {tier,profile:null,derived:null};
  const existing=profile.career_identity_data,now=new Date().toISOString();
  const data=existing?structuredClone(existing):{themeId:this.dependencies.theme(),status:'draft',workflowStatus:'not_submitted',content:{},createdAt:now,updatedAt:now};
  let changed=!existing;if(!data.themeId){data.themeId=this.dependencies.theme();changed=true;}
  if(!data.content?.hero?.profileImageUrl){
   const crm=await readOwnerCrm(sql,owner.id),emails=await safeOwnerEmails(sql,owner,[crm?.email,crm?.company_application_email,profile.email]);
   let avatar=null;try{avatar=await this.dependencies.avatar(emails);}catch{/* Optional external gender lookup. */}
   if(avatar){data.content={...data.content,hero:{...data.content?.hero,...avatar}};changed=true;}
  }
  if(!data.clarity){data.clarity={...clarityDefault(),createdAt:now,updatedAt:now};changed=true;}
  if(changed){data.updatedAt=now;await sql.query('UPDATE public.profiles SET career_identity_data=$2::jsonb WHERE id=$1',[owner.id,JSON.stringify(data)]);}
  return {tier,profile:dto(data,resumeId,owner.id),derived:await this.derived(sql,job,profile)};
 });}
 async updateProfile(token:string,resumeId:string,input:Record<string,unknown>){return this.owner(token,resumeId,async(sql,owner,profile,job)=>{
  if(this.tier(profile)!=='career_identity')throw new ForbiddenError('Career Identity access required');
  if(await this.project(sql,owner.id)||input.workflowStatus==='submitted')throw new ConflictError('Use the Career Identity dashboard to submit or manage your project.');
  if(input.status!==undefined&&input.status!=='draft'&&!(input.status==='published'&&profile.career_identity_data?.status==='published'))throw new ForbiddenError('Publishing requires an administrator.');
  if(input.workflowStatus!==undefined&&input.workflowStatus!=='not_submitted'&&input.workflowStatus!==profile.career_identity_data?.workflowStatus)throw new ForbiddenError('Workflow updates require an administrator.');
  const allowed=new Set(['resume_id','user_id','content','status','workflowStatus','clientConsent']);
  if(Object.keys(input).some(key=>!allowed.has(key)))throw new ValidationError({message:'Unsupported Career Identity field.'});
  if(input.content!==undefined&&(!input.content||typeof input.content!=='object'||Array.isArray(input.content)))throw new ValidationError({message:'Content must be an object.'});
  const content=(input.content??{}) as Record<string,unknown>;
  if(Object.keys(content).some(key=>!['hero','about','education','skills','experience','projects','contact'].includes(key)))throw new ValidationError({message:'Unsupported content field.'});
  const existing=profile.career_identity_data;if(!existing)throw new NotFoundError('Career Identity profile');
  const now=new Date().toISOString(),data={...existing,castId:resumeId,resumeId,content:{...existing.content,...content},updatedAt:now};
  if(input.status)data.status=input.status;if(input.workflowStatus)data.workflowStatus=input.workflowStatus;
  if(input.clientConsent!==undefined){
   const value=input.clientConsent;const accepted=typeof value==='boolean'?value:(value as any)?.accepted;
   if(typeof accepted!=='boolean')throw new ValidationError({message:'Consent must be true or false.'});
   const clarity=existing.clarity??clarityDefault();data.clarity={...clarity,role:'member',status:accepted?(clarity.projectId?'active':'pending'):'disabled',clientConsent:{accepted,acceptedAt:accepted?now:clarity.clientConsent?.acceptedAt??null,revokedAt:accepted?null:now},updatedAt:now};
  }else if(!data.clarity)data.clarity={...clarityDefault(),createdAt:now,updatedAt:now};
  await sql.query('UPDATE public.profiles SET career_identity_data=$2::jsonb WHERE id=$1',[owner.id,JSON.stringify(data)]);
  return {tier:this.tier(profile),profile:dto(data,resumeId,owner.id),derived:await this.derived(sql,job,profile)};
 });}
}
