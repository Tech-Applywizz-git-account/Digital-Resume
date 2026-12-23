import { getBusinessOverview } from './businessOverview.service.js';
import { randomUUID } from 'node:crypto';
import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { hashAuthPassword } from '../auth/customAuth.service.js';
import { AppError,ConflictError,ForbiddenError,ValidationError } from '../../types/errors.js';
type Role='admin'|'super_admin';
interface Actor{id:string;email:string;role:Role}
export interface AdminAccount{email:string;role:Role;created_at:string}

export class AdminAccountsService{
    constructor(private readonly database:AuthSql){}
    private email(value:string){
        const email=typeof value==='string'?value.trim().toLowerCase():'';
        if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw new ValidationError({message:'Enter a valid email.'});
        return email;
    }
    private role(value:string):Role{
        if(value!=='admin'&&value!=='super_admin')throw new ValidationError({message:'Choose a supported admin role.'});return value;
    }
    private async actor(sql:AuthSql):Promise<Actor|null>{
        const result=await sql.query<Actor>(`SELECT u.id,u.email,a.role FROM public.auth_users u JOIN public.crm_admins a ON lower(btrim(a.email))=u.email
            WHERE u.id=public.current_auth_user_id() AND a.role IN ('admin','super_admin') FOR SHARE OF u,a`);
        if(result.rows.length>1)throw new ConflictError('Ambiguous admin membership; review the account.');return result.rows[0]??null;
    }
    private async run<T>(token:string,work:(sql:AuthSql)=>Promise<T>){
        try{return await withAuthSession(this.database,token,work);}
        catch(error){
            const code=(error as {code?:string}).code;
            if(code==='23505')throw new ConflictError('This account already exists or already has admin access.');
            if(['42883','42P01','42703','23503'].includes(code??''))throw new AppError(503,'CUSTOM_AUTH_CUTOVER_REQUIRED','Complete the custom-auth database cutover before managing admin accounts.');
            throw error;
        }
    }
    private async requireAdmin(sql:AuthSql,superOnly=false){
        const actor=await this.actor(sql);if(!actor||(superOnly&&actor.role!=='super_admin'))throw new ForbiddenError();return actor;
    }
    async getRole(token:string){return this.run(token,async sql=>(await this.actor(sql))?.role??null);}
    async listAccounts(token:string){
        return this.run(token,async sql=>{await this.requireAdmin(sql);return(await sql.query<AdminAccount>('SELECT email,role,created_at FROM public.crm_admins ORDER BY created_at DESC')).rows;});
    }
    async businessOverview(token:string){
        return this.run(token,async sql=>{
            await this.requireAdmin(sql,true);
            let readQueue:Promise<unknown>=Promise.resolve();
            return getBusinessOverview(async(table,columns,key='id')=>{
                // Identifiers originate only in the existing report's fixed reader calls.
                const identifiers=[table,key,...columns.split(',')];
                if(identifiers.some(value=>!/^[a-z_][a-z0-9_]*$/.test(value)))throw new Error('Invalid report identifier');
                const result=readQueue.then(()=>sql.query(`SELECT ${columns.split(',').map(value=>'"'+value+'"').join(',')} FROM public."${table}" ORDER BY "${key}"`));
                readQueue=result;return(await result).rows;
            });
        });
    }
    async addAccount(token:string,input:{email:string;password?:string;role?:string}){
        const email=this.email(input.email);const role=this.role(input.role??'admin');
        if(input.password!==undefined&&(typeof input.password!=='string'||input.password.length>128))throw new ValidationError({message:'Provide a supported password.'});
        return this.run(token,async sql=>{
            // Same lock as the legacy role-change function, before any membership row locks.
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('public.crm_admins.role_change',0))");
            const actor=await this.requireAdmin(sql);
            if(role==='super_admin'&&actor.role!=='super_admin')throw new ForbiddenError();
            const membership=await sql.query('SELECT email FROM public.crm_admins WHERE lower(btrim(email))=$1',[email]);
            if(membership.rows.length)throw new ConflictError('This account already has admin access.');
            // Share the onboarding email lock with customer creation to avoid duplicate identities.
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('custom-onboarding:'||$1,0))",[email]);
            const existing=await sql.query<{id:string}>('SELECT id FROM public.auth_users WHERE email=$1',[email]);
            if(!existing.rows.length){
                if(!input.password||input.password.length<6)throw new ValidationError({message:'Set a password of 6–128 characters for a new account.'});
                const alias=await sql.query(`SELECT id FROM public.users WHERE lower(btrim(company_email))=$1
                    UNION ALL SELECT user_id FROM public.digital_resume_by_crm WHERE lower(btrim(company_application_email))=$1`,[email]);
                if(alias.rows.length)throw new ConflictError('This company email is already associated with an account. Use its primary email.');
                const ready=await sql.query<{ready:boolean}>(`SELECT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.auth_users'::regclass
                    AND tgname='on_custom_auth_user_created_users_table' AND tgenabled IN ('O','A')) AS ready`);
                if(!ready.rows[0].ready)throw new AppError(503,'CUSTOM_AUTH_CUTOVER_REQUIRED','Apply the account-provisioning cutover before creating users.');
                await sql.query(`INSERT INTO public.auth_users(id,email,password_hash,hash_algorithm,status,email_verified_at)
                    VALUES($1,$2,$3,'scrypt','active',now())`,[randomUUID(),email,await hashAuthPassword(input.password)]);
            }
            // Existing hashes/restrictions and business entitlements are never modified.
            const added=await sql.query<AdminAccount>(`INSERT INTO public.crm_admins(email,role,added_by) VALUES($1,$2,$3) RETURNING email,role,created_at`,[email,role,actor.email]);
            return added.rows[0];
        });
    }
    async changeRole(token:string,inputEmail:string,inputRole:string){
        const email=this.email(inputEmail);const role=this.role(inputRole);
        return this.run(token,async sql=>{
            await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('public.crm_admins.role_change',0))");
            const actor=await this.requireAdmin(sql,true);
            const count=await sql.query<{n:number}>("SELECT count(*)::int AS n FROM public.crm_admins WHERE role='super_admin'");
            // Preserve the existing set_crm_admin_role guard, including self/no-op behavior.
            if(role==='admin'&&(actor.email===email||count.rows[0].n<=1))throw new ConflictError('You cannot demote yourself or the last Super Admin.');
            const target=await sql.query<AdminAccount>('SELECT email,role,created_at FROM public.crm_admins WHERE lower(btrim(email))=$1 FOR UPDATE',[email]);
            if(target.rows.length!==1||target.rows[0].role===role)throw new ConflictError('This account role changed or no longer exists. Refresh and try again.');
            return(await sql.query<AdminAccount>('UPDATE public.crm_admins SET role=$2 WHERE email=$1 RETURNING email,role,created_at',[target.rows[0].email,role])).rows[0];
        });
    }
}
