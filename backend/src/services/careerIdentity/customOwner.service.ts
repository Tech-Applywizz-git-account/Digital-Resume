import type { AuthSql } from '../../repositories/auth.repository.js';
import { readOwner, readOwnerCrm, safeOwnerEmails } from '../../repositories/ownerAccess.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { AppError, ConflictError, ForbiddenError } from '../../types/errors.js';
interface Dependencies {
    sourceUrl(path:string,bucket:string):string;
    assetUrl(path:string):Promise<string>;
    requireSourceUrl(path:string):string;
    theme():string;
    avatar(emails:string[]):Promise<{gender:string;profileImageUrl:string|null}|null>;
}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const sources=[
    {jobs:'crm_job_requests',status:'application_status',resume:'resume_url',recordings:'crm_recordings',video:'video_url',resumeBucket:'CRM_users_resumes',videoBucket:'CRM_users_recordings'},
    {jobs:'job_requests',status:'status',resume:'resume_path',recordings:'recordings',video:'storage_path',resumeBucket:'resumes',videoBucket:'recordings'},
] as const;
/** All relational work uses the cookie session's SQL identity; storage stays behind existing helpers. */
export class CustomCareerIdentityOwnerService {
    constructor(private readonly database:AuthSql,private readonly dependencies:Dependencies){}
    private async run<T>(token:string,work:(sql:AuthSql,owner:{id:string;email:string},profile:any)=>Promise<T>):Promise<T>{
        try{return await withAuthSession(this.database,token,async sql=>{
            const owner=await readOwner(sql);
            const profile=(await sql.query<any>('SELECT * FROM public.profiles WHERE id=$1',[owner.id])).rows[0];
            if(profile?.tier!=='career_identity')throw new ForbiddenError('Career Identity access required');
            return work(sql,owner,profile);
        });}catch(error){
            const code=(error as {code?:string}).code;
            if(code==='40001')throw new ConflictError((error as Error).message);
            if(['42883','42P01','42703','42501'].includes(code??''))throw new AppError(503,'CI_OWNER_SETUP_REQUIRED','Career Identity is temporarily unavailable. Please contact support.');
            throw error;
        }
    }
    private async project(sql:AuthSql,owner:string){return(await sql.query<any>('SELECT * FROM public.career_identity_projects WHERE user_id=$1',[owner])).rows[0]??null;}
    private async submission(sql:AuthSql,project:string|undefined,id:string|null){
        if(!id||!project)return null;
        return(await sql.query<any>('SELECT * FROM public.career_identity_submissions WHERE project_id=$1 AND id=$2',[project,id])).rows[0]??null;
    }
    private async eligible(sql:AuthSql,owner:string){
        const result=[];
        for(const source of sources){
            const jobs=(await sql.query<any>(`SELECT id,created_at,${source.status} AS status,${source.resume} AS resume FROM public.${source.jobs} WHERE user_id=$1 ORDER BY created_at DESC,id ASC`,[owner])).rows;
            const candidates=jobs.map((job,index)=>({job,recordingNumber:jobs.length-index})).filter(({job})=>job.status==='recorded'&&job.resume?.trim());
            if(!candidates.length)continue;
            const videos=(await sql.query<any>(`SELECT id,job_request_id,${source.video} AS video FROM public.${source.recordings} WHERE job_request_id=ANY($1::uuid[]) AND ${source.video} IS NOT NULL ${source.recordings==='crm_recordings'?'AND (user_id=$2::uuid OR user_id IS NULL)':''} ORDER BY created_at DESC,id DESC`,source.recordings==='crm_recordings'?[candidates.map(({job})=>job.id),owner]:[candidates.map(({job})=>job.id)])).rows;
            for(const {job,recordingNumber} of candidates){
                const video=videos.find(row=>row.job_request_id===job.id&&row.video?.trim());if(!video)continue;
                result.push({castId:job.id,source:source.jobs,recordingNumber,createdAt:job.created_at instanceof Date?job.created_at.toISOString():job.created_at,recordingId:video.id,recordingSource:source.recordings,
                    resumeUrl:this.dependencies.sourceUrl(job.resume,source.resumeBucket),videoUrl:this.dependencies.sourceUrl(video.video,source.videoBucket)});
            }
        }
        return result.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.castId.localeCompare(b.castId));
    }
    async viewer(token:string){return withAuthSession(this.database,token,async sql=>{
        const owner=await readOwner(sql);
        const memberships=(await sql.query<{email:string}>("SELECT email FROM public.crm_admins WHERE lower(btrim(email))=$1 AND role IN ('admin','super_admin')",[owner.email])).rows;
        if(memberships.length>1)throw new ConflictError('Ambiguous admin membership; review the account.');
        return {isAdmin:memberships.length===1};
    });}
    async dashboard(token:string){return this.run(token,async(sql,owner,profile)=>{
        const project=await this.project(sql,owner.id),eligible=await this.eligible(sql,owner.id),legacy=profile?.career_identity_data;
        const pending=await this.submission(sql,project?.id,project?.pending_submission_id??null),published=await this.submission(sql,project?.id,project?.published_submission_id??null);
        const hero=published?published.content?.hero:legacy?.status==='published'?legacy.content?.hero:null;
        const name=profile?.full_name?.trim()||[profile?.first_name,profile?.last_name].filter(Boolean).join(' ').trim();
        const publishedId=project?.published_submission_id?project.id:legacy?.status==='published'?legacy.castId||legacy.resumeId||eligible[0]?.castId:null;
        const recordingFor=(submission:any)=>{const entry=submission&&eligible.find(item=>item.castId===submission.source_cast_id&&item.source===submission.source_type);return entry?{number:entry.recordingNumber,createdAt:entry.createdAt}:null;};
        const workflow=legacy?.workflowStatus??'not_submitted';
        const withdrawn=project&&!pending&&!publishedId&&workflow!=='not_submitted'&&(await sql.query('SELECT id FROM public.career_identity_submissions WHERE project_id=$1 AND workflow_status=\'withdrawn\' LIMIT 1',[project.id])).rows.length>0;
        return {eligible,publishedId,publishedRecording:recordingFor(published),appearance:published?{submissionId:published.id,themeId:published.theme_id,avatar:hero?.profileImageUrl??null}:null,
            summary:{name:hero?.fullName?.trim()||name||null,email:profile?.email??null},workflowStatus:pending?.workflow_status??(publishedId?'published':withdrawn?'not_submitted':workflow),
            pending:pending?{id:pending.id,castId:pending.source_cast_id,submittedAt:pending.submitted_at,recording:recordingFor(pending),resumeUrl:await this.dependencies.assetUrl(pending.resume_asset_ref),videoUrl:await this.dependencies.assetUrl(pending.video_asset_ref)}:null,
            clarity:project?.clarity_settings??legacy?.clarity??null};
    });}
    async submit(token:string,input:Record<string,unknown>){return this.run(token,async(sql,owner,profile)=>{
        const {castId,source,recordingId,resumeUrl,videoUrl,idempotencyKey,expectedPendingId}=input;
        if(typeof idempotencyKey!=='string'||!uuid.test(idempotencyKey)||(expectedPendingId!=null&&(typeof expectedPendingId!=='string'||!uuid.test(expectedPendingId))))throw new AppError(422,'CI_INVALID_SELECTION','Invalid submission confirmation. Reopen the picker.');
        const project=await this.project(sql,owner.id);
        if(project){
            const retry=(await sql.query<any>('SELECT id,source_cast_id,source_type,recording_id FROM public.career_identity_submissions WHERE project_id=$1 AND idempotency_key=$2',[project.id,idempotencyKey])).rows[0];
            if(retry){if(retry.source_cast_id!==castId||retry.source_type!==source||retry.recording_id!==recordingId)throw new ConflictError('This confirmation was already used for another selection.');return {id:retry.id};}
        }
        if((project?.pending_submission_id??null)!==(expectedPendingId??null))throw new ConflictError('The pending submission changed. Refresh and try again.');
        const check=async()=>{
            const selected=(await this.eligible(sql,owner.id)).find(item=>item.castId===castId&&item.source===source);
            if(!selected||selected.recordingId!==recordingId||selected.resumeUrl!==resumeUrl||selected.videoUrl!==videoUrl)throw new ConflictError('The selected files changed. Reopen the picker and preview them again.');return selected;
        };
        const selected=await check();
        const prior=await this.submission(sql,project?.id,project?.pending_submission_id??project?.published_submission_id??null),legacy=profile?.career_identity_data;
        const theme=prior?.theme_id??legacy?.themeId;
        const content={...(prior?.content??legacy?.content??{})};delete content.walletPassUrl;delete content.walletCardUrl;
        if(!prior&&!content.hero?.profileImageUrl&&profile?.email){
            try{
                const crm=await readOwnerCrm(sql,owner.id);
                const emails=await safeOwnerEmails(sql,owner,[crm?.email,crm?.company_application_email,profile.email]);
                const avatar=await this.dependencies.avatar(emails);if(avatar)content.hero={...content.hero,...avatar};
            }catch(error){
                // PostgreSQL failures must abort the transaction; optional network lookup may fail harmlessly.
                if((error as {code?:string}).code)throw error;
            }
        }
        const current=await check();
        let saved:any;
        try{saved=(await sql.query<any>('SELECT * FROM public.ci_submit($1::uuid,$2::uuid,$3::jsonb)',[owner.id,expectedPendingId??null,JSON.stringify({
            idempotency_key:idempotencyKey,source_type:selected.source,source_cast_id:selected.castId,recording_source:selected.recordingSource,recording_id:selected.recordingId,
            resume_asset_ref:this.dependencies.requireSourceUrl(current.resumeUrl),video_asset_ref:this.dependencies.requireSourceUrl(current.videoUrl),content,
            theme_id:['aurora','zenith','atlas'].includes(theme)?theme:this.dependencies.theme(),clarity_settings:legacy?.clarity??{},
        })])).rows[0];}catch(error){
            if(['40001','42883','42P01','42703','42501'].includes((error as {code?:string}).code??''))throw error;
            throw new AppError(502,'CI_SUBMISSION_SAVE_FAILED','Could not save your submission. Please try again.');
        }
        if(!saved?.id)throw new AppError(502,'CI_SUBMISSION_UNCONFIRMED','Unable to confirm the submission. Please retry.');return {id:saved.id as string};
    });}
    async withdraw(token:string,id:string){
        if(!uuid.test(id))throw new AppError(422,'CI_INVALID_SUBMISSION','Invalid submission ID.');
        return this.run(token,async(sql,owner)=>{await sql.query('SELECT public.ci_withdraw_submission($1::uuid,$2::uuid)',[owner.id,id]);});
    }
    async appearance(token:string,input:Record<string,unknown>){
        const {submissionId,themeId,avatar}=input;
        if(typeof submissionId!=='string'||!uuid.test(submissionId)||!['aurora','zenith','atlas'].includes(themeId as string)||(avatar!==undefined&&avatar!==null&&(typeof avatar!=='string'||!/^\/Avatar_profile\/(?:[1-9]|1[0-6])\.jpg$/.test(avatar))))throw new AppError(422,'CI_INVALID_APPEARANCE','Choose a supported theme and avatar.');
        return this.run(token,async(sql,owner)=>{await sql.query('SELECT public.ci_update_appearance($1::uuid,$2::uuid,$3::text,$4::text,$5::boolean)',[owner.id,submissionId,themeId,avatar??null,avatar!==undefined]);});
    }
    async consent(token:string,accepted:boolean){return this.run(token,async(sql,owner)=>{await sql.query('SELECT public.ci_update_consent($1::uuid,$2::boolean)',[owner.id,accepted]);});}
}
