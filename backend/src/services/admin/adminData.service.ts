import {logger} from '../../logger/index.js';
import { randomUUID } from 'node:crypto';
import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../types/errors.js';

type Target={email:string;user_id:string|null;company_application_email:string|null};
type Tier='digital_resume'|'career_identity';
interface Storage{uploadFile(bucket:string,path:string,file:Buffer,type:string):Promise<string|null>;removeFile(bucket:string,path:string):Promise<void>;resolvePublicUrl(path:string,bucket:string):string|null}
export class AdminDataService {
 constructor(private database:AuthSql,private lookup:(email:string)=>Promise<{resume:string|null;portfolio:string|null}>,private storage?:Storage ){}
 private run<T>(token:string,work:(sql:AuthSql,actor:{id:string;email:string})=>Promise<T>){
  return withAuthSession(this.database,token,async sql=>{
   const actors=await sql.query<{id:string;email:string}>(`SELECT u.id,u.email FROM public.auth_users u JOIN public.crm_admins a ON lower(btrim(a.email))=u.email WHERE u.id=public.current_auth_user_id() AND a.role IN ('admin','super_admin') FOR SHARE OF u,a`);
   if(actors.rows.length!==1)throw new ForbiddenError();return work(sql,actors.rows[0]);
  });
 }
 private async target(sql:AuthSql,email:string,lock=false){
  const result=await sql.query<Target>(`SELECT email,user_id,company_application_email FROM public.digital_resume_by_crm WHERE lower(btrim(email))=$1 OR lower(btrim(company_application_email))=$1 ${lock?'FOR UPDATE':''}`,[email.toLowerCase().trim()]);
  if(!result.rows.length)throw new NotFoundError('Customer');if(result.rows.length!==1)throw new ConflictError('Ambiguous CRM account');return result.rows[0];
 }
 async resumeUploadContext(token:string,email:string){
  return this.run(token,async sql=>{const target=await this.target(sql,email);if(!target.user_id)throw new ConflictError('The customer account link needs review.');const job=(await sql.query<{id:string;user_id:string|null;resume_url:string|null}>('SELECT id,user_id,resume_url FROM public.crm_job_requests WHERE email=$1 ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 1',[target.email])).rows[0]??null;if(job&&job.user_id!==null&&job.user_id!==target.user_id)throw new ConflictError('Resume ownership is inconsistent.');return {target,job};});
 }
 async replaceResume(token:string,email:string,input:{buffer:Buffer;name:string;mimeType:string;expected?:{userId:string;email:string;jobId:string|null;resumeUrl:string|null}}){
  if(!Buffer.isBuffer(input.buffer)||!input.buffer.length||input.mimeType!=='application/pdf'||input.buffer.toString('latin1',0,5)!=='%PDF-')throw new AppError(415,'RESUME_NOT_PDF','Choose a PDF file.');
  if(input.buffer.length>10*1024*1024)throw new AppError(413,'RESUME_TOO_LARGE','Your PDF exceeds 10 MB.');
  if(!input.name||input.name.length>1000)throw new ValidationError({message:'Provide a valid filename.'});
  if(!this.storage)throw new AppError(503,'RESUME_STORAGE_UNAVAILABLE','Resume storage is not configured.');const storage=this.storage;
  const snapshot=async(sql:AuthSql)=>{
   const target=await this.target(sql,email);if(!target.user_id)throw new ConflictError('The customer account link needs review.');
   const job=(await sql.query<{id:string;user_id:string|null;resume_url:string|null}>('SELECT id,user_id,resume_url FROM public.crm_job_requests WHERE email=$1 ORDER BY created_at DESC NULLS LAST,id DESC LIMIT 1',[target.email])).rows[0]??null;
   if(job&&job.user_id!==null&&job.user_id!==target.user_id)throw new ConflictError('Resume ownership is inconsistent.');return {target,job};
  };
  const prepared=await this.run(token,snapshot);
  if(input.expected&&(prepared.target.user_id!==input.expected.userId||prepared.target.email!==input.expected.email||(prepared.job?.id??null)!==input.expected.jobId||(prepared.job?.resume_url??null)!==input.expected.resumeUrl))throw new ConflictError('The customer resume changed. Refresh before retrying.');
  const path=`${prepared.target.email.replace(/[\\/]/g,'_')}/admin_${randomUUID()}.pdf`;let attempted=false,completed=false;
  try{
   attempted=true;const uploaded=await storage.uploadFile('CRM_users_resumes',path,input.buffer,'application/pdf');const url=storage.resolvePublicUrl(path,'CRM_users_resumes');
   if(uploaded!==path||!url)throw new AppError(502,'RESUME_STORAGE_FAILED','The upload could not be confirmed.');
   return await this.run(token,async sql=>{
    await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('admin-resume:'||$1,0))",[prepared.target.user_id]);
    await this.target(sql,email,true);const current=await snapshot(sql);
    if(current.target.email!==prepared.target.email||current.target.user_id!==prepared.target.user_id||current.job?.id!==prepared.job?.id||current.job?.resume_url!==prepared.job?.resume_url)throw new ConflictError('The customer resume changed. Refresh before retrying.');
    const jobId=current.job?.id??randomUUID();
    if(current.job)await sql.query('UPDATE public.crm_job_requests SET resume_url=$2,updated_at=now() WHERE id=$1',[jobId,url]);
    else await sql.query("INSERT INTO public.crm_job_requests(id,email,user_id,resume_url,job_title,application_status) VALUES($1,$2,$3,$4,'Digital Resume','ready')",[jobId,current.target.email,current.target.user_id,url]);
    await sql.query("INSERT INTO public.crm_resumes(email,user_id,resume_name,resume_url,file_type,file_size) VALUES($1,$2,$3,$4,'pdf',$5)",[current.target.email,current.target.user_id,input.name,url,input.buffer.length]);
    completed=true;return {jobRequestId:jobId,resumeUrl:url};
   });
  }catch(error){
   if(completed){logger.warn('Admin resume commit acknowledgement uncertain; reconcile before storage cleanup');throw new AppError(503,'RESUME_COMMIT_UNCONFIRMED','Reload the customer resume before retrying.');}
   if(attempted){try{await storage.removeFile('CRM_users_resumes',path);}catch{logger.warn('Unused admin resume requires storage cleanup');}}
   if(error instanceof AppError)throw error;throw new AppError(503,'RESUME_WRITE_FAILED','The customer resume was not saved. Please retry.');
  }
 }
 async switchTier(token:string,input:{email?:string;userId?:string;toTier:Tier;reason?:string}){
  return this.run(token,async(sql,actor)=>{
   let profile:any;
   if(input.userId)profile=(await sql.query('SELECT * FROM public.profiles WHERE id=$1 FOR UPDATE',[input.userId])).rows[0];
   if(!profile&&input.email){const rows=await sql.query('SELECT * FROM public.profiles WHERE lower(btrim(email))=$1 FOR UPDATE',[input.email.toLowerCase().trim()]);if(rows.rows.length>1)throw new ConflictError('Ambiguous profile');profile=rows.rows[0];}
   let crm:Target|undefined;
   if(!profile){
    if(input.email)crm=await this.target(sql,input.email);
    else if(input.userId){const rows=await sql.query<Target>('SELECT email,user_id,company_application_email FROM public.digital_resume_by_crm WHERE user_id=$1',[input.userId]);if(rows.rows.length>1)throw new ConflictError('Ambiguous CRM account');crm=rows.rows[0];}
    if(!crm?.user_id)throw new NotFoundError('Linked profile');
    await sql.query(`INSERT INTO public.profiles(id,email,tier,tier_change_logs) VALUES($1,$2,'digital_resume','[]'::jsonb) ON CONFLICT(id) DO NOTHING`,[crm.user_id,input.email?.trim().toLowerCase()??crm.email]);
    profile=(await sql.query('SELECT * FROM public.profiles WHERE id=$1 FOR UPDATE',[crm.user_id])).rows[0];
   }
   if(!crm){const matches=await sql.query<Target>(`SELECT email,user_id,company_application_email FROM public.digital_resume_by_crm WHERE user_id=$1 OR lower(btrim(email))=lower(btrim($2)) OR lower(btrim(company_application_email))=lower(btrim($2)) ORDER BY (user_id=$1) DESC NULLS LAST`,[profile.id,profile.email]);crm=matches.rows[0];}
   const fromTier=['digital_resume','career_identity'].includes(profile.tier)?profile.tier:'unset';
   if(fromTier===input.toTier)throw new ConflictError(`User is already on ${input.toTier}`);
   const ci=profile.career_identity_data;
   const entry={id:randomUUID(),operation:'tier_switch',from_tier:fromTier,to_tier:input.toTier,changed_by_email:actor.email,changed_by_user_id:actor.id,reason:input.reason?.trim()||null,metadata:{crm_email:crm?.email??null,company_application_email:crm?.company_application_email??null,previous_ci_status:ci?.status??null,previous_ci_workflow:ci?.workflowStatus??null},created_at:new Date().toISOString()};
   const result=await sql.query<{tier_change_logs:unknown[]}>(`UPDATE public.profiles SET tier=$2,tier_change_logs=(CASE WHEN jsonb_typeof(tier_change_logs)='array' THEN tier_change_logs ELSE '[]'::jsonb END)||jsonb_build_array($3::jsonb) WHERE id=$1 RETURNING tier_change_logs`,[profile.id,input.toTier,JSON.stringify(entry)]);
   await sql.query('UPDATE public.users SET tier=$2 WHERE id=$1',[profile.id,input.toTier]);
   return {userId:profile.id,email:profile.email,fromTier,toTier:input.toTier,logs:result.rows[0].tier_change_logs,entry};
  });
 }
 async tierLogs(token:string,input:{email?:string;userId?:string}){
  return this.run(token,async sql=>{
   const profiles=await sql.query<any>(`SELECT id,email,full_name,tier,tier_change_logs FROM public.profiles WHERE ($1::uuid IS NULL OR id=$1) AND ($1::uuid IS NOT NULL OR $2::text IS NULL OR lower(btrim(email))=lower(btrim($2))) AND ($1::uuid IS NOT NULL OR $2::text IS NOT NULL OR tier_change_logs @> '[{"operation":"tier_switch"}]'::jsonb)`,[input.userId??null,input.email??null]);
   return profiles.rows.flatMap(p=>(Array.isArray(p.tier_change_logs)?p.tier_change_logs:[]).filter((e:any)=>e&&typeof e==='object').map((e:any)=>({...e,user_id:p.id,user_email:p.email,full_name:p.full_name??null,current_tier:p.tier??null}))).sort((a:any,b:any)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  });
 }
 async usage(token:string){
  return this.run(token,async sql=>{
   const exists=await sql.query<{present:boolean}>(`SELECT to_regclass('public.openai_usage_logs') IS NOT NULL AS present`);if(!exists.rows[0].present)return [];
   return (await sql.query(`SELECT l.*,coalesce(p.email,'Guest / Anonymous') AS email FROM public.openai_usage_logs l LEFT JOIN public.profiles p ON p.id=l.user_id ORDER BY l.created_at DESC`)).rows;
  });
 }
 async refresh(token:string,email:string){
  const target=await this.run(token,sql=>this.target(sql,email));let resume:string|null=null,portfolio:string|null=null;
  if(!target.user_id)throw new ConflictError('The CRM account needs its user link reviewed.');
  const asset=(value:unknown)=>{if(typeof value!=='string')return null;try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?value:null;}catch{return null;}};
  for(const address of [target.email,target.company_application_email].filter(Boolean) as string[]){try{const found=await this.lookup(address.trim().toLowerCase());resume ||= asset(found.resume);portfolio ||= asset(found.portfolio);}catch{}if(resume&&portfolio)break;}
  return this.run(token,async sql=>{
   const current=await this.target(sql,email,true);
   if(current.user_id!==target.user_id||current.email!==target.email||current.company_application_email!==target.company_application_email)throw new ConflictError('Account changed; refresh and retry.');
   if(resume){
    const jobs=await sql.query<{id:string;user_id:string|null}>('SELECT id,user_id FROM public.crm_job_requests WHERE email=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE',[target.email]);
    if(jobs.rows[0]&&jobs.rows[0].user_id!==null&&jobs.rows[0].user_id!==target.user_id)throw new ConflictError('Resume ownership is inconsistent; review the records.');
    if(jobs.rows[0])await sql.query('UPDATE public.crm_job_requests SET resume_url=$2 WHERE id=$1',[jobs.rows[0].id,resume]);
   }
   if(portfolio&&target.user_id){
    await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('portfolio:'||$1,0))",[target.user_id]);
    const globalFilter=`user_id::text=$1 AND (request_id IS NULL OR NOT EXISTS(SELECT 1 FROM (SELECT id FROM public.job_requests UNION ALL SELECT id FROM public.crm_job_requests) jobs WHERE jobs.id::text=portfolio_settings.request_id::text))`;
    const existing=await sql.query(`SELECT request_id FROM public.portfolio_settings WHERE ${globalFilter} FOR UPDATE`,[target.user_id]);
    if(existing.rows.length>1)throw new ConflictError('Multiple portfolio settings require review');
    if(existing.rows.length)await sql.query(`UPDATE public.portfolio_settings SET url=$2 WHERE ${globalFilter}`,[target.user_id,portfolio]);else await sql.query('INSERT INTO public.portfolio_settings(request_id,user_id,url) VALUES($1,$2,$3)',[randomUUID(),target.user_id,portfolio]);
   }
   return {resume_url:resume,vercel_portfolio_url:portfolio};
  });
 }
}
