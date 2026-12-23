import { randomUUID } from 'node:crypto';
import type { AuthSql } from '../../repositories/auth.repository.js';
import { readOwner,readOwnerCrm,safeOwnerEmails,type OwnerIdentity } from '../../repositories/ownerAccess.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { AppError,ConflictError,NotFoundError,ValidationError } from '../../types/errors.js';
import { logger } from '../../logger/index.js';
export const MAX_RESUME_BYTES=10*1024*1024;
interface Storage {
    uploadFile(bucket:string,path:string,file:Buffer,type:string):Promise<string|null>;
    removeFile(bucket:string,path:string):Promise<void>;
    resolvePublicUrl(path:string,bucket:string):string|null;
}
interface Job{id:string;user_id:string|null;email:string|null;job_title:string|null;job_description:string|null;resume_ref:string|null;status:string|null;crm:boolean}
interface CreateInput{jobTitle:string;jobDescription:string;requestId?:string}
interface UploadInput{jobRequestId:string;fileBuffer:Buffer;originalName:string;mimeType:string;replace?:boolean;expectedRef?:string|null}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class ResumeWriteService{
    constructor(private readonly database:AuthSql,private readonly storage:Storage){}
    private async run<T>(token:string,work:(sql:AuthSql,owner:OwnerIdentity)=>Promise<T>){
        try{return await withAuthSession(this.database,token,async sql=>work(sql,await readOwner(sql)));}
        catch(error){
            const code=(error as {code?:string}).code;
            if(code==='23505')throw new ConflictError('This resume request already exists. Refresh and retry.');
            if(['42883','42P01','42703','23503'].includes(code??''))throw new AppError(503,'RESUME_SCHEMA_SETUP_REQUIRED','Complete the resume schema cutover before using this operation.');
            throw error;
        }
    }
    private id(value:string){
        const id=typeof value==='string'?value.trim().toLowerCase():'';
        if(id.length!==36||!uuid.test(id))throw new ValidationError({message:'Provide a valid job request ID.'});return id;
    }
    private async editable(sql:AuthSql,owner:OwnerIdentity){
        // Match the existing legacy UI freeze. Versioned submissions use immutable
        // file references and intentionally allow new edits while a version is pending.
        const project=(await sql.query<{id:string;pending_submission_id:string|null;published_submission_id:string|null}>('SELECT id,pending_submission_id,published_submission_id FROM public.career_identity_projects WHERE user_id=$1 FOR SHARE',[owner.id])).rows[0];
        const profile=(await sql.query<{career_identity_data:any}>('SELECT career_identity_data FROM public.profiles WHERE id=$1 FOR SHARE',[owner.id])).rows[0];
        const legacy=profile?.career_identity_data;
        if(!project?.pending_submission_id&&!project?.published_submission_id&&legacy?.status!=='published'&&['submitted','in_progress'].includes(legacy?.workflowStatus)){
            const withdrawn=project&&(await sql.query("SELECT 1 FROM public.career_identity_submissions WHERE project_id=$1 AND workflow_status='withdrawn' LIMIT 1",[project.id])).rows.length;
            if(!withdrawn)throw new ConflictError('Career Identity preparation is in progress; resume editing is temporarily disabled.');
        }
    }
    private async rows(sql:AuthSql,id:string,lock=false){
        const suffix=lock?' FOR UPDATE':'';
        const crm=(await sql.query<Omit<Job,'crm'>>(`SELECT id,user_id,email,job_title,job_description,resume_url AS resume_ref,application_status AS status FROM public.crm_job_requests WHERE id=$1${suffix}`,[id])).rows;
        const regular=(await sql.query<Omit<Job,'crm'>>(`SELECT id,user_id,email,job_title,job_description,resume_path AS resume_ref,status FROM public.job_requests WHERE id=$1${suffix}`,[id])).rows;
        return [...crm.map(row=>({...row,crm:true})),...regular.map(row=>({...row,crm:false}))];
    }
    private async owned(sql:AuthSql,owner:OwnerIdentity,id:string,lock=false){
        const rows=await this.rows(sql,id,lock);if(rows.length>1)throw new ConflictError('Ambiguous resume ID; review the records.');const crm=await readOwnerCrm(sql,owner.id);
        const emails=crm?await safeOwnerEmails(sql,owner,[crm.email,crm.company_application_email]):[];
        const matches=rows.filter(row=>row.user_id===owner.id||(row.crm&&row.user_id===null&&crm&&row.email&&emails.includes(row.email.trim().toLowerCase())));
        if(matches.length>1)throw new ConflictError('Ambiguous resume ID; review the records.');
        if(!matches.length)throw new NotFoundError('Resume');return matches[0];
    }
    async createJobRequest(token:string,input:CreateInput){
        if(typeof input.jobTitle!=='string'||!input.jobTitle.trim()||input.jobTitle.length>2000||typeof input.jobDescription!=='string'||input.jobDescription.length>100000)throw new ValidationError({message:'Provide a resume title and description.'});
        const id=input.requestId===undefined?randomUUID():this.id(input.requestId);
        return this.run(token,async(sql,owner)=>{
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('resume-create-owner:'||$1,0))",[owner.id]);
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('resume-create-id:'||$1,0))",[id]);
            await this.editable(sql,owner);const crm=await readOwnerCrm(sql,owner.id);
            const byEmail=await sql.query('SELECT user_id FROM public.digital_resume_by_crm WHERE lower(btrim(email))=$1',[owner.email]);
            if(!crm&&byEmail.rows.length)throw new ConflictError('The CRM account needs its user link reviewed before creating a resume.');
            if(crm&&(await sql.query('SELECT id FROM public.auth_users WHERE email=lower(btrim($1)) AND id<>$2',[crm.email,owner.id])).rows.length)throw new ConflictError('CRM email ownership is inconsistent; review the account.');
            const existing=await this.rows(sql,id);
            if(existing.length){
                if(existing.length!==1||existing[0].user_id!==owner.id||existing[0].crm!==Boolean(crm)||existing[0].job_title!==input.jobTitle||existing[0].job_description!==input.jobDescription)throw new ConflictError('This request ID was already used.');
                return {id:existing[0].id};
            }
            if(crm){await sql.query(`INSERT INTO public.crm_job_requests(id,email,user_id,job_title,job_description,application_status) VALUES($1,$2,$3,$4,$5,'draft')`,[id,crm.email,owner.id,input.jobTitle,input.jobDescription]);}
            else{
                await sql.query('INSERT INTO public.profiles(id,email,credits_remaining) VALUES($1,$2,3) ON CONFLICT(id) DO NOTHING',[owner.id,owner.email]);
                await sql.query(`INSERT INTO public.job_requests(id,user_id,email,job_title,job_description,status) VALUES($1,$2,$3,$4,$5,'draft')`,[id,owner.id,owner.email,input.jobTitle,input.jobDescription]);
            }
            return {id};
        });
    }
    async savePortfolio(token:string,jobId:string,value:string){
        const id=this.id(jobId);const url=typeof value==='string'?value.trim():'';
        if(typeof value!=='string'||value.length>8192)throw new ValidationError({message:'Provide a valid portfolio URL.'});
        if(url){try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw new Error();}catch{throw new ValidationError({message:'Use an HTTP or HTTPS portfolio URL.'});}}
        return this.run(token,async(sql,owner)=>{
            await this.editable(sql,owner);const job=await this.owned(sql,owner,id,true);
            const rows=(await sql.query<{user_id:string|null}>('SELECT user_id::text FROM public.portfolio_settings WHERE request_id::text=$1 FOR UPDATE',[id])).rows;
            if(rows.length>1||rows.some(row=>row.user_id!==null&&row.user_id!==owner.id))throw new ConflictError('Portfolio ownership is inconsistent; review the records.');
            if(rows.length)await sql.query('UPDATE public.portfolio_settings SET url=$2,user_id=$3,email=$4 WHERE request_id::text=$1',[id,url,owner.id,owner.email]);
            else await sql.query('INSERT INTO public.portfolio_settings(request_id,url,user_id,email) VALUES($1,$2,$3,$4)',[id,url,owner.id,owner.email]);
            if(!job.crm)await sql.query('UPDATE public.job_requests SET vercel_portfolio_url=$2 WHERE id=$1',[id,url]);
            return {url};
        });
    }
    async getScript(token:string,jobId:string){
        const id=this.id(jobId);return this.run(token,async(sql,owner)=>{
            const job=await this.owned(sql,owner,id);
            const count=(await sql.query<{regenerate_count:number|null}>(`SELECT regenerate_count FROM public.${job.crm?'crm_job_requests':'job_requests'} WHERE id=$1`,[id])).rows[0];
            return {ownerId:owner.id,jobId:id,description:job.job_description,regenerateCount:Number(count?.regenerate_count??0)};
        });
    }
    async saveScript(token:string,jobId:string,input:{script:string;speed:number;regenerate:boolean;expectedDescription:string|null}){
        const id=this.id(jobId);
        if(typeof input.script!=='string'||!input.script.trim()||input.script.length>99970||!Number.isFinite(input.speed)||input.speed<0.5||input.speed>2||typeof input.regenerate!=='boolean'||!(input.expectedDescription===null||typeof input.expectedDescription==='string'))throw new ValidationError({message:'Provide a script, speed and previous description.'});
        return this.run(token,async(sql,owner)=>{
            await this.editable(sql,owner);const job=await this.owned(sql,owner,id,true);
            if(job.job_description!==input.expectedDescription)throw new ConflictError('The script changed. Reload before saving your edits.');
            const description=`[[SPEED:${input.speed.toFixed(1)}]] ${input.script}`;
            const row=(await sql.query<{regenerate_count:number}>(`UPDATE public.${job.crm?'crm_job_requests':'job_requests'} SET job_description=$2,regenerate_count=coalesce(regenerate_count,0)+$3 WHERE id=$1 RETURNING regenerate_count`,[id,description,input.regenerate?1:0])).rows[0];
            return {ownerId:owner.id,jobId:id,description,regenerateCount:Number(row.regenerate_count)};
        });
    }
    async updateDescription(token:string,id:string,description:string){
        this.id(id);if(typeof description!=='string'||description.length>100000)throw new ValidationError({message:'Provide a supported job description.'});
        await this.run(token,async(sql,owner)=>{await this.editable(sql,owner);const job=await this.owned(sql,owner,id,true);
            await sql.query(`UPDATE public.${job.crm?'crm_job_requests':'job_requests'} SET job_description=$2 WHERE id=$1`,[job.id,description]);});
    }
    async uploadContext(token:string,jobId:string){
        const id=this.id(jobId);return this.run(token,async(sql,owner)=>{await this.editable(sql,owner);const job=await this.owned(sql,owner,id);return {ownerId:owner.id,crm:job.crm,expectedRef:job.resume_ref};});
    }
    async uploadResume(token:string,input:UploadInput){
        const id=this.id(input.jobRequestId);const file=input.fileBuffer;
        if(!Buffer.isBuffer(file)||file.length===0)throw new AppError(400,'RESUME_REQUIRED','Choose a non-empty PDF file.');
        if(file.length>MAX_RESUME_BYTES)throw new AppError(413,'RESUME_TOO_LARGE','Your PDF exceeds 10 MB.');
        if(input.mimeType!=='application/pdf'||file.toString('latin1',0,5)!=='%PDF-')throw new AppError(415,'RESUME_NOT_PDF','Please upload a PDF file only.');
        if(typeof input.originalName!=='string'||!input.originalName||input.originalName.length>1000)throw new ValidationError({message:'Provide a valid PDF filename.'});
        const prepared=await this.run(token,async(sql,owner)=>{await this.editable(sql,owner);const job=await this.owned(sql,owner,id);const crm=await readOwnerCrm(sql,owner.id);
            return {owner,job,folder:job.crm?(crm?.email??owner.email):owner.id};});
        if(input.expectedRef!==undefined&&prepared.job.resume_ref!==input.expectedRef)throw new ConflictError('The resume changed. Refresh before uploading.');
        const bucket=prepared.job.crm?'CRM_users_resumes':'resumes';
        const path=`${prepared.folder.replace(/[\\/]/g,'_')}/${id}_${randomUUID()}.pdf`;
        let attempted=false;let databaseWorkCompleted=false;
        try{
            attempted=true;const uploaded=await this.storage.uploadFile(bucket,path,file,'application/pdf');
            if(uploaded!==path)throw new AppError(502,'RESUME_STORAGE_FAILED','The PDF upload could not be confirmed.');
            const resumeUrl=this.storage.resolvePublicUrl(path,bucket);
            if(!resumeUrl)throw new AppError(502,'RESUME_STORAGE_FAILED','The uploaded PDF URL could not be resolved.');
            return await this.run(token,async(sql,owner)=>{
                await this.editable(sql,owner);const current=await this.owned(sql,owner,id,true);
                if(current.crm!==prepared.job.crm||current.user_id!==prepared.job.user_id||current.email!==prepared.job.email||current.resume_ref!==prepared.job.resume_ref)throw new ConflictError('The resume changed during upload. Refresh and retry.');
                if(current.crm){
                    await sql.query(`UPDATE public.crm_job_requests SET resume_url=$2${input.replace?',updated_at=now()':",application_status='ready'"} WHERE id=$1`,[id,resumeUrl]);
                    if(input.replace)await sql.query(`INSERT INTO public.crm_resumes(email,user_id,resume_name,resume_url,file_type,file_size) VALUES($1,$2,$3,$4,'pdf',$5)`,[prepared.folder,owner.id,input.originalName,resumeUrl,file.length]);
                }else{
                    await sql.query(`UPDATE public.job_requests SET resume_path=$2${input.replace?',resume_original_name=$3,updated_at=now()':",status='ready'"} WHERE id=$1`,input.replace?[id,resumeUrl,input.originalName]:[id,resumeUrl]);
                }
                databaseWorkCompleted=true;return {resumeUrl,fileName:input.originalName};
            });
        }catch(error){
            if(databaseWorkCompleted){
                // COMMIT may have succeeded despite a lost acknowledgement. Deleting
                // this object could break a live reference, so leave it for reconciliation.
                logger.warn({jobRequestId:id},'Resume commit acknowledgement uncertain; reconcile before storage cleanup');
                throw new AppError(503,'RESUME_COMMIT_UNCONFIRMED','The save could not be confirmed. Reload your resume before retrying.');
            }
            if(attempted){try{await this.storage.removeFile(bucket,path);}catch{logger.warn({jobRequestId:id},'Unused resume upload requires storage cleanup');}}
            if(error instanceof AppError)throw error;
            throw new AppError(503,'RESUME_WRITE_FAILED','The resume was not saved. Please retry.');
        }
    }
}
