import type {AuthSql} from '../../repositories/auth.repository.js';
import {safeOwnerEmails} from '../../repositories/ownerAccess.js';
import {AppError,ConflictError,NotFoundError,ValidationError} from '../../types/errors.js';
import type {ExternalResume} from '../profile/ownerWorkspace.service.js';
interface Dependencies{lookupExternal(emails:string[]):Promise<ExternalResume|null>;resolveAsset(path:string,bucket:string):string|null}
interface Job{id:string;user_id:string|null;email:string|null;data:any;crm:boolean}
export interface PublicResume{castId:string;jobTitle:string|null;email:string|null;appEmail:string|null;userId:string|null;candidateName:string|null;resumeUrl:string|null;videoUrl:string|null;portfolioUrl:string|null;tier:string|null;fileName:string;isCrm:boolean}
const idPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export class PublicResumeService{
 constructor(private readonly database:AuthSql,private readonly dependencies:Dependencies){}
 private asset(value:unknown,bucket?:string){if(typeof value!=='string'||!value)return null;if(!/^https?:\/\//i.test(value)){return bucket?this.dependencies.resolveAsset(value,bucket):null;}try{const url=new URL(value);return !url.username&&!url.password?value:null;}catch{return null;}}
 private async run<T>(work:(sql:AuthSql)=>Promise<T>){try{return await this.database.transaction(work);}catch(error){if(['42P01','42703'].includes((error as {code?:string}).code??''))throw new AppError(503,'PUBLIC_RESUME_SETUP_REQUIRED','Resume data is temporarily unavailable.');throw error;}}
 private async details(sql:AuthSql,job:Job,profileLink=false){
  let ownerId=job.user_id;let crmRows:any[]=[];
  if(ownerId)crmRows=(await sql.query<any>('SELECT to_jsonb(c) AS data FROM public.digital_resume_by_crm c WHERE user_id=$1',[ownerId])).rows.map(row=>row.data);
  else if(job.crm&&job.email){crmRows=(await sql.query<any>('SELECT to_jsonb(c) AS data FROM public.digital_resume_by_crm c WHERE lower(btrim(email))=lower(btrim($1))',[job.email])).rows.map(row=>row.data);ownerId=crmRows.length===1?crmRows[0].user_id:null;}
  if(crmRows.length>1)throw new ConflictError('Ambiguous resume owner; review the linked records.');
  const crm=crmRows[0];
  const profile=ownerId?(await sql.query<any>('SELECT to_jsonb(p) AS data FROM public.profiles p WHERE id=$1',[ownerId])).rows[0]?.data:null;
  const identity=ownerId?(await sql.query<{email:string}>('SELECT email FROM public.auth_users WHERE id=$1',[ownerId])).rows[0]:null;
  const email=crm?.email??identity?.email??profile?.email??job.email??null;
  const safe=ownerId&&identity?await safeOwnerEmails(sql,{id:ownerId,email:identity.email},[email,crm?.company_application_email,job.email]):[];
  const ownerKey=ownerId;
  const recordingRows=profileLink?
   (await sql.query<any>(`SELECT 'crm' AS source,r.video_url AS path,r.created_at FROM public.crm_recordings r WHERE r.user_id=$1::uuid
    UNION ALL SELECT 'regular',r.storage_path,r.created_at FROM public.recordings r JOIN public.job_requests j ON j.id=r.job_request_id WHERE j.user_id=$1::uuid ORDER BY created_at DESC NULLS LAST LIMIT 1`,[ownerKey])).rows:
   (await sql.query<any>(`SELECT 'crm' AS source,r.video_url AS path,r.created_at FROM public.crm_recordings r WHERE r.job_request_id=$1 AND (r.user_id=$2::uuid OR (r.user_id IS NULL AND lower(btrim(r.email))=ANY($3::text[])))
    UNION ALL SELECT 'regular',r.storage_path,r.created_at FROM public.recordings r JOIN public.job_requests j ON j.id=r.job_request_id WHERE r.job_request_id=$1 AND j.user_id=$2::uuid ORDER BY created_at DESC NULLS LAST LIMIT 1`,[job.id,ownerKey,safe])).rows;
  const recording=recordingRows[0];
  // Request overrides never read a different owner's portfolio row. A legacy
  // null owner is accepted only for this exact high-entropy request ID.
  const portfolios=profileLink?(await sql.query<{url:string}>('SELECT url FROM public.portfolio_settings WHERE user_id::text=$1 ORDER BY created_at DESC NULLS LAST LIMIT 1',[ownerKey])).rows:
   (await sql.query<{url:string}>(`SELECT url FROM public.portfolio_settings WHERE request_id::text=$1 AND (user_id::text=$2 OR user_id IS NULL) ORDER BY created_at DESC NULLS LAST LIMIT 1`,[job.id,ownerKey])).rows;
  const name=profile?.full_name||[profile?.first_name,profile?.last_name].filter(Boolean).join(' ')||crm?.full_name||[crm?.first_name,crm?.last_name].filter(Boolean).join(' ')||crm?.lead_name||null;
  const rawResume=job.crm?job.data.resume_url:job.data.resume_path;
  return {safe,result:{castId:job.id,jobTitle:job.data.job_title??'Resume',email,appEmail:crm?.company_application_email??null,userId:ownerId,candidateName:name,
   resumeUrl:this.asset(rawResume,job.crm?'CRM_users_resumes':'resumes'),videoUrl:recording?this.asset(recording.path,recording.source==='crm'?'CRM_users_recordings':'recordings'):null,
   portfolioUrl:this.asset(portfolios[0]?.url??job.data.vercel_portfolio_url),tier:ownerId?(profile?.tier==='career_identity'?'career_identity':'digital_resume'):null,
   fileName:job.data.resume_original_name??'Resume.pdf',isCrm:job.crm} satisfies PublicResume};
 }
 private async complete(snapshot:Awaited<ReturnType<PublicResumeService['details']>>){
  const result=snapshot.result;
  if((!result.resumeUrl||!result.portfolioUrl)&&snapshot.safe.length){
   try{const external=await this.dependencies.lookupExternal(snapshot.safe);if(external&&snapshot.safe.includes(external.email.trim().toLowerCase())){
    result.resumeUrl=result.resumeUrl||this.asset(external.resumeUrl);result.portfolioUrl=result.portfolioUrl||this.asset(external.portfolioUrl);result.candidateName=result.candidateName||external.name;
   }}catch{/* Optional external CRM enrichment never writes a public visit back to the database. */}
  }
  if(result.fileName==='Resume.pdf'&&result.resumeUrl){try{result.fileName=decodeURIComponent(new URL(result.resumeUrl).pathname.split('/').pop()||'Resume.pdf');}catch{/* Keep safe default. */}}
  return result;
 }
 async resolve(rawId:string){const id=typeof rawId==='string'?rawId.trim().toLowerCase():'';if(!idPattern.test(id))throw new ValidationError({message:'Provide a valid resume ID.'});
  const snapshot=await this.run(async sql=>{
   const crm=(await sql.query<Omit<Job,'crm'>>('SELECT id,user_id,email,to_jsonb(j) AS data FROM public.crm_job_requests j WHERE id=$1',[id])).rows;
   const regular=(await sql.query<Omit<Job,'crm'>>('SELECT id,user_id,coalesce(to_jsonb(j)->>\'email\',to_jsonb(j)->>\'candidate_email\') AS email,to_jsonb(j) AS data FROM public.job_requests j WHERE id=$1',[id])).rows;
   if(crm.length+regular.length>1)throw new ConflictError('Ambiguous resume ID; review the records.');const row=crm[0]??regular[0];if(!row)throw new NotFoundError('Resume');
   return this.details(sql,{...row,crm:crm.length===1});
  });return this.complete(snapshot);
 }
 async resolveProfile(rawEmail:string){const email=typeof rawEmail==='string'?rawEmail.trim().toLowerCase():'';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new ValidationError({message:'Provide a valid profile email.'});
  const snapshot=await this.run(async sql=>{
   const rows=(await sql.query<any>('SELECT to_jsonb(c) AS data FROM public.digital_resume_by_crm c WHERE lower(btrim(email))=$1 OR lower(btrim(company_application_email))=$1',[email])).rows;
   if(rows.length>1)throw new ConflictError('Ambiguous profile email; review ownership.');if(!rows.length||!rows[0].data.user_id)throw new NotFoundError('Profile');
   const crm=rows[0].data;const safe=await safeOwnerEmails(sql,{id:crm.user_id,email:crm.email},[email]);if(!safe.includes(email))throw new NotFoundError('Profile');
   return this.details(sql,{id:'profile',user_id:crm.user_id,email:crm.email,data:crm,crm:true},true);
  });return this.complete(snapshot);
 }
}
