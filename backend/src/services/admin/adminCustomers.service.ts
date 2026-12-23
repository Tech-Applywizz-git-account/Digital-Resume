import { randomUUID } from 'node:crypto';
import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { hashAuthPassword } from '../auth/customAuth.service.js';
import { AppError,ConflictError,ForbiddenError,NotFoundError,ValidationError } from '../../types/errors.js';

// Preserve the existing manual Add User password; never overwrite an existing account.
const initialPassword='Applywizz@123';
type Actor={id:string;email:string;role:'admin'|'super_admin'};
interface Dependencies {
    lookupName(email:string):Promise<string|null>;
    sendAccessEmail?: (email:string,password?:string)=>Promise<void>;
}
export class AdminCustomersService {
    constructor(private readonly database:AuthSql,private readonly dependencies:Dependencies){}
    private email(value:string){
        const email=typeof value==='string'?value.trim().toLowerCase():'';
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new ValidationError({message:'Enter a valid email.'});
        return email;
    }
    private async actor(sql:AuthSql):Promise<Actor>{
        const result=await sql.query<Actor>(`SELECT u.id,u.email,a.role FROM public.auth_users u
            JOIN public.crm_admins a ON lower(btrim(a.email))=u.email
            WHERE u.id=public.current_auth_user_id() AND a.role IN ('admin','super_admin') FOR SHARE OF u,a`);
        if(result.rows.length!==1)throw new ForbiddenError();return result.rows[0];
    }
    private async run<T>(token:string,work:(sql:AuthSql,actor:Actor)=>Promise<T>):Promise<T>{
        try{return await withAuthSession(this.database,token,async sql=>work(sql,await this.actor(sql)));}
        catch(error){
            const code=(error as {code?:string}).code;
            if(code==='23505')throw new ConflictError('This CRM account or email already exists.');
            if(['42883','42P01','42703','23503'].includes(code??''))throw new AppError(503,'CUSTOM_AUTH_CUTOVER_REQUIRED','Complete the custom-auth database cutover before using this operation.');
            throw error;
        }
    }
    async addCustomer(token:string,inputEmail:string){
        const email=this.email(inputEmail);
        // Authorize before external requests, then authorize again in the write transaction.
        await this.run(token,async sql=>{
            const ready=await sql.query<{ready:boolean}>(`SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.auth_users'::regclass
                AND tgname='on_custom_auth_user_created_users_table' AND tgenabled IN ('O','A')) AS ready`);
            if(!ready.rows[0].ready)throw new AppError(503,'CUSTOM_AUTH_CUTOVER_REQUIRED','Apply the account-provisioning cutover before creating users.');
        });
        let name:string|null=null;
        try{const found=await this.dependencies.lookupName(email);name=typeof found==='string'?found.slice(0,500):null;}catch{/* Name lookup never controls payment/access. */}
        const passwordHash=await hashAuthPassword(initialPassword);
        const result=await this.run(token,async(sql,actor)=>{
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('custom-onboarding:'||$1,0))",[email]);
            const duplicate=await sql.query(`SELECT email FROM public.digital_resume_by_crm
                WHERE lower(btrim(email))=$1 OR lower(btrim(company_application_email))=$1`,[email]);
            if(duplicate.rows.length)throw new ConflictError('This email is already registered in the CRM.');
            const accounts=await sql.query<{id:string}>('SELECT id FROM public.auth_users WHERE email=$1 FOR UPDATE',[email]);
            const isNewUser=!accounts.rows.length;const id=accounts.rows[0]?.id??randomUUID();
            if(isNewUser){
                const aliases=await sql.query('SELECT id FROM public.users WHERE lower(btrim(company_email))=$1',[email]);
                if(aliases.rows.length)throw new ConflictError('This company email already belongs to another account. Use its primary email.');
                await sql.query(`INSERT INTO public.auth_users(id,email,password_hash,hash_algorithm,status,email_verified_at)
                    VALUES($1,$2,$3,'scrypt','active',now())`,[id,email,passwordHash]);
            }
            const crm=await sql.query<{user_id:string}>(`INSERT INTO public.digital_resume_by_crm
                (email,user_id,credits_remaining,added_by,is_active,lead_name) VALUES($1,$2,4,$3,true,$4) RETURNING user_id`,[email,id,actor.email,name]);
            if(crm.rows[0]?.user_id!==id)throw new AppError(503,'CUSTOM_AUTH_CUTOVER_REQUIRED','CRM account linking still uses the legacy auth source.');
            await sql.query(`INSERT INTO public.crm_dashboard_stats(email,user_id,total_applications,total_recordings,total_resumes,total_views)
                VALUES($1,$2,0,0,0,0)`,[email,id]);
            return {email,userId:id,isNewUser};
        });
        // The database is committed before email. Failed mail never rolls back or re-grants access.
        let emailStatus:'accepted'|'failed'|'not_configured'='not_configured';
        if(this.dependencies.sendAccessEmail){
            try{await this.dependencies.sendAccessEmail(email,result.isNewUser?initialPassword:undefined);emailStatus='accepted';}
            catch{emailStatus='failed';}
        }
        return {...result,emailStatus};
    }
    async setCredits(token:string,inputEmail:string,credits:number){
        const email=this.email(inputEmail);
        if(!Number.isSafeInteger(credits)||credits<0||credits>2147483647)throw new ValidationError({message:'Credits must be a nonnegative integer.'});
        return this.run(token,async sql=>{
            const found=await sql.query<{email:string;user_id:string|null}>('SELECT email,user_id FROM public.digital_resume_by_crm WHERE lower(btrim(email))=$1',[email]);
            if(found.rows.length!==1){if(!found.rows.length)throw new NotFoundError('Customer');throw new ConflictError('Ambiguous CRM email; review the account.');}
            const target=found.rows[0];
            // Profile -> CRM is also the trigger's lock order. Never take the opposite order.
            if(target.user_id)await sql.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[target.user_id]);
            const locked=await sql.query<{user_id:string|null}>('SELECT user_id FROM public.digital_resume_by_crm WHERE email=$1 FOR UPDATE',[target.email]);
            if(locked.rows.length!==1||locked.rows[0].user_id!==target.user_id)throw new ConflictError('Account ownership changed; refresh and retry.');
            if(target.user_id){
                const linked=await sql.query<{n:number}>('SELECT count(*)::int AS n FROM public.digital_resume_by_crm WHERE user_id=$1',[target.user_id]);
                if(linked.rows[0].n!==1)throw new ConflictError('Multiple CRM rows share this account; review ownership first.');
                await sql.query('UPDATE public.profiles SET credits_remaining=$2,updated_at=now() WHERE id=$1',[target.user_id,credits]);
            }
            await sql.query('UPDATE public.digital_resume_by_crm SET credits_remaining=$2,last_sync_at=now() WHERE email=$1',[target.email,credits]);
            return {email:target.email,credits_remaining:credits};
        });
    }
    async listCustomers(token:string){
        return this.run(token,async sql=>(await sql.query(`SELECT c.email,c.user_id,c.credits_remaining,c.is_active,c.company_application_email,
            c.added_by,c.lead_name,c.user_created_at,c.last_sync_at,
            CASE WHEN p.full_name IS NULL THEN NULL ELSE jsonb_build_object('full_name',p.full_name) END AS profiles,
            CASE WHEN p.tier='career_identity' THEN 'career_identity' ELSE 'digital_resume' END AS tier,
            coalesce(p.tier_change_logs,'[]'::jsonb) AS tier_change_logs,r.resume_url,r.resume_name,j.id AS latest_job_request_id,
            NULL::text AS vercel_portfolio_url,NULL::text AS current_stage,NULL::text AS assigned_to_email
            FROM public.digital_resume_by_crm c
            LEFT JOIN LATERAL(SELECT full_name,tier,CASE WHEN jsonb_typeof(to_jsonb(profile_row)->'tier_change_logs')='array' THEN to_jsonb(profile_row)->'tier_change_logs' ELSE '[]'::jsonb END AS tier_change_logs
                FROM public.profiles profile_row WHERE id=c.user_id OR lower(btrim(email))=lower(btrim(c.email)) OR lower(btrim(email))=lower(btrim(c.company_application_email))
                ORDER BY (id=c.user_id) DESC NULLS LAST,(lower(btrim(email))=lower(btrim(c.email))) DESC NULLS LAST LIMIT 1) p ON true
            LEFT JOIN LATERAL(SELECT resume_url,resume_name FROM public.crm_resumes WHERE email=c.email ORDER BY created_at DESC NULLS LAST LIMIT 1) r ON true
            LEFT JOIN LATERAL(SELECT id FROM public.crm_job_requests WHERE email=c.email ORDER BY created_at DESC NULLS LAST LIMIT 1) j ON true
            ORDER BY c.user_created_at DESC`)).rows);
    }
}
