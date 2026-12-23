import { readOwner,readOwnerCrm,safeOwnerEmails,type OwnerIdentity } from '../../repositories/ownerAccess.js';
import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { AppError,ConflictError,NotFoundError,UnauthorizedError,ValidationError } from '../../types/errors.js';
type Owner=OwnerIdentity;
interface Crm{email:string;company_application_email:string|null;credits_remaining:number;is_active:boolean}
export interface ExternalResume{resumeUrl:string|null;portfolioUrl:string|null;name:string|null;email:string}
interface Dependencies{lookupExternal(emails:string[]):Promise<ExternalResume|null>;resolveVideo(path:string,isCrm:boolean):string|null}
const profileColumns={firstName:'first_name',lastName:'last_name',phone:'phone',location:'location',jobTitle:'job_title',company:'company',bio:'bio'} as const;
export type OwnerProfileInput=Partial<Record<keyof typeof profileColumns,string>>;
export class OwnerWorkspaceService{
    constructor(private readonly database:AuthSql,private readonly dependencies:Dependencies){}
    private async run<T>(token:string,work:(sql:AuthSql,owner:Owner)=>Promise<T>){
        try{return await withAuthSession(this.database,token,async sql=>{
            return work(sql,await readOwner(sql));
        });}catch(error){
            if(['42883','42P01','42703'].includes((error as {code?:string}).code??''))throw new AppError(503,'OWNER_SCHEMA_SETUP_REQUIRED','Complete the owner API schema cutover before using this operation.');
            throw error;
        }
    }
    private async crm(sql:AuthSql,id:string){return readOwnerCrm(sql,id);}
    private async plan(sql:AuthSql,owner:Owner){
        const crm=await this.crm(sql,owner.id);
        const profile=(await sql.query<{tier:string|null;credits_remaining:number|null}>('SELECT tier,credits_remaining FROM public.profiles WHERE id=$1',[owner.id])).rows[0];
        const credits=crm?.credits_remaining??profile?.credits_remaining??0;
        const tier=profile?.tier==='career_identity'?'career_identity':profile?.tier==='digital_resume'||profile||crm?'digital_resume':null;
        return {ownerId:owner.id,credits,active:credits>0&&(!crm||crm.is_active===true),tier,
            userInfo:{isCRMUser:Boolean(crm),email:crm?.email??null,company_application_email:crm?.company_application_email??null}};
    }
    async getProfile(token:string){return this.run(token,async(sql,owner)=>{
        const profile=(await sql.query<Record<string,unknown>>('SELECT * FROM public.profiles WHERE id=$1',[owner.id])).rows[0];
        if(!profile)throw new NotFoundError('Profile');return profile;
    });}
    async updateProfile(token:string,input:OwnerProfileInput){
        const entries=Object.entries(input);
        if(!entries.length||entries.some(([key,value])=>!Object.hasOwn(profileColumns,key)||typeof value!=='string'||value.length>10000))throw new ValidationError({message:'Provide supported profile text fields.'});
        return this.run(token,async(sql,owner)=>{
            const values:unknown[]=[owner.id];const assignments=entries.map(([key,value])=>{values.push(value);return `"${profileColumns[key as keyof typeof profileColumns]}"=$${values.length}`;});
            const result=await sql.query<Record<string,unknown>>(`UPDATE public.profiles SET ${assignments.join(',')} WHERE id=$1 RETURNING *`,values);
            if(!result.rows.length)throw new NotFoundError('Profile');return result.rows[0];
        });
    }
    async getAnalytics(token:string,target:string,range:string){
        if(!['all','7d','30d'].includes(range))throw new ValidationError({message:'Provide a supported analytics range.'});
        if(target!=='all'&&!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(target))return this.run(token,async(_sql,owner)=>({ownerId:owner.id,title:'API Resume Analytics',titles:{},sessions:[],events:[]}));
        return this.run(token,async(sql,owner)=>{
            const crm=await readOwnerCrm(sql,owner.id);const safe=await safeOwnerEmails(sql,owner,[crm?.email,crm?.company_application_email]);
            const jobs=(await sql.query<{id:string;job_title:string}>(`SELECT id,job_title FROM public.job_requests WHERE user_id=$1::uuid
                UNION ALL SELECT id,job_title FROM public.crm_job_requests WHERE user_id=$1::uuid OR (user_id IS NULL AND lower(btrim(email))=ANY($2::text[]))`,[owner.id,safe])).rows;
            if(target!=='all'&&!jobs.some(job=>job.id===target.toLowerCase()))throw new NotFoundError('Resume');
            const ids=target==='all'?jobs.map(job=>job.id):[target.toLowerCase()];
            if(ids.length){const ambiguous=(await sql.query(`SELECT id FROM (SELECT id FROM public.job_requests WHERE id::text=ANY($1::text[]) UNION ALL SELECT id FROM public.crm_job_requests WHERE id::text=ANY($1::text[])) j GROUP BY id HAVING count(*)>1`,[ids])).rows;if(ambiguous.length)throw new ConflictError('Ambiguous resume IDs; review analytics ownership.');}
            const days=range==='7d'?7:range==='30d'?30:null;
            const sessions=(await sql.query<any>(`SELECT * FROM public.resume_sessions WHERE resume_id::text=ANY($1::text[]) AND ($2::int IS NULL OR started_at>=now()-$2::int*interval '1 day') ORDER BY started_at DESC LIMIT 1000`,[ids,days])).rows;
            const events=(await sql.query<any>(`SELECT e.*,coalesce((to_jsonb(e)->>'created_at')::timestamptz,(to_jsonb(e)->>'clicked_at')::timestamptz) AS created_at FROM public.resume_click_tracking e WHERE resume_id::text=ANY($1::text[]) AND ($2::int IS NULL OR coalesce((to_jsonb(e)->>'created_at')::timestamptz,(to_jsonb(e)->>'clicked_at')::timestamptz)>=now()-$2::int*interval '1 day') ORDER BY created_at DESC LIMIT 1000`,[ids,days])).rows;
            return {ownerId:owner.id,title:target==='all'?'Overall Performance':jobs.find(job=>job.id===target.toLowerCase())?.job_title||'Resume Analytics',titles:Object.fromEntries(jobs.filter(job=>ids.includes(job.id)).map(job=>[job.id,job.job_title||'Untitled'])),sessions,events};
        });
    }
    async getTier(token:string){return this.run(token,async(sql,owner)=>({tier:(await this.plan(sql,owner)).tier}));}
    async getPlan(token:string){return this.run(token,(sql,owner)=>this.plan(sql,owner));}
    private async snapshot(token:string){return this.run(token,async(sql,owner)=>{
        const plan=await this.plan(sql,owner);const isCrm=plan.userInfo.isCRMUser;
        const safe=await safeOwnerEmails(sql,owner,[plan.userInfo.email,plan.userInfo.company_application_email]);
        const portfolio=(await sql.query<{url:string}>('SELECT url FROM public.portfolio_settings WHERE user_id::text=$1 ORDER BY created_at DESC LIMIT 1',[owner.id])).rows[0]?.url??null;
        const table=isCrm?'crm_job_requests':'job_requests';const recordings=isCrm?'crm_recordings':'recordings';
        const path=isCrm?'resume_url':'resume_path';const status=isCrm?'application_status':'status';const video=isCrm?'video_url':'storage_path';
        const jobs=(await sql.query<any>(`SELECT j.id,j.job_title,j.job_description,j.${path} AS resume_url,j.${status} AS status,j.created_at,r.recording_path,
            (SELECT count(*)::int FROM public.resume_sessions s WHERE s.resume_id=j.id::text) AS view_count,
            (SELECT count(*)::int FROM public.resume_sessions s WHERE s.resume_id=j.id::text AND (s.video_clicked OR s.chat_opened OR s.pdf_downloaded OR s.portfolio_clicked)) AS engaged_count
            FROM public.${table} j LEFT JOIN LATERAL(SELECT ${video} AS recording_path FROM public.${recordings} r
                WHERE r.job_request_id=j.id ${isCrm?'AND (r.user_id=$1::uuid OR r.user_id IS NULL)':''} ORDER BY created_at DESC NULLS LAST LIMIT 1) r ON true
            WHERE j.user_id=$1::uuid ${isCrm?'OR (j.user_id IS NULL AND lower(btrim(j.email))=ANY($2::text[]))':''}
            ORDER BY j.created_at DESC NULLS LAST`,isCrm?[owner.id,safe]:[owner.id])).rows;
        const careercasts=jobs.map(job=>({id:job.id,job_title:job.job_title,job_description:job.job_description,created_at:job.created_at,
            resume_url:job.resume_url,resume_path:job.resume_url??null,status:job.status??'draft',recordings:job.recording_path?[{storage_path:job.recording_path}]:[],
            video_url:job.recording_path?this.dependencies.resolveVideo(job.recording_path,isCrm):null,view_count:job.view_count,engaged_count:job.engaged_count,vercel_portfolio_url:null as string|null}));
        return {...plan,portfolioSettingsUrl:portfolio,careercasts,externalResumeUrl:null as string|null,safeEmails:safe};
    });}
    async getHistory(token:string){return(await this.snapshot(token)).careercasts;}
    async getWorkspace(token:string){
        const {safeEmails,...result}=await this.snapshot(token);
        let external:ExternalResume|null=null;
        if(result.userInfo.isCRMUser&&safeEmails.length){try{external=await this.dependencies.lookupExternal(safeEmails);}catch{/* External fallback never changes account ownership or credits. */}}
        if(external){
            result.externalResumeUrl=external.resumeUrl;
            result.careercasts=result.careercasts.map(job=>({...job,resume_path:job.resume_path||external!.resumeUrl,vercel_portfolio_url:external!.portfolioUrl}));
            if(!result.careercasts.length&&external.resumeUrl){
                (result.careercasts as any[]).push({id:'api-resume',job_title:`${external.name?external.name+"'s":'Your'} Resume`,job_description:'',resume_path:external.resumeUrl,resume_url:external.resumeUrl,
                    status:'ready',created_at:new Date().toISOString(),recordings:[],view_count:0,engaged_count:0,vercel_portfolio_url:external.portfolioUrl,is_api_resume:true,owner_email:external.email});
            }
        }
        return result;
    }
}
