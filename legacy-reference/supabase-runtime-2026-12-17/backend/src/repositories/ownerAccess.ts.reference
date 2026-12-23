import type { AuthSql } from './auth.repository.js';
import { ConflictError,UnauthorizedError } from '../types/errors.js';
export interface OwnerIdentity{id:string;email:string}
export interface OwnerCrm{email:string;user_id:string;company_application_email:string|null;credits_remaining:number;is_active:boolean}
export async function readOwner(sql:AuthSql):Promise<OwnerIdentity>{
    const owner=(await sql.query<OwnerIdentity>('SELECT id,email FROM public.auth_users WHERE id=public.current_auth_user_id()')).rows[0];
    if(!owner)throw new UnauthorizedError();return owner;
}
export async function readOwnerCrm(sql:AuthSql,id:string):Promise<OwnerCrm|null>{
    const rows=(await sql.query<OwnerCrm>('SELECT email,user_id,company_application_email,credits_remaining,is_active FROM public.digital_resume_by_crm WHERE user_id=$1',[id])).rows;
    if(rows.length>1)throw new ConflictError('Multiple CRM records reference this account; review ownership.');return rows[0]??null;
}
export async function safeOwnerEmails(sql:AuthSql,owner:OwnerIdentity,addresses:Array<string|null|undefined>){
    const raw=[...addresses,owner.email].filter((value):value is string=>Boolean(value)).map(value=>value.trim().toLowerCase());
    return(await sql.query<{email:string}>(`SELECT e.email FROM unnest($2::text[]) WITH ORDINALITY e(email,pos)
        WHERE NOT EXISTS(SELECT 1 FROM public.auth_users u WHERE u.email=e.email AND u.id<>$1::uuid)
        AND NOT EXISTS(SELECT 1 FROM public.digital_resume_by_crm c WHERE (lower(btrim(c.email))=e.email OR lower(btrim(c.company_application_email))=e.email) AND c.user_id IS DISTINCT FROM $1::uuid)
        AND NOT EXISTS(SELECT 1 FROM public.users u WHERE (lower(btrim(u.email))=e.email OR lower(btrim(u.company_email))=e.email) AND u.id IS DISTINCT FROM $1::uuid)
        GROUP BY e.email ORDER BY min(e.pos)`,[owner.id,raw])).rows.map(row=>row.email);
}
