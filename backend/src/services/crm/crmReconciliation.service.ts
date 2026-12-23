import {z} from 'zod';
import type {AuthSql} from '../../repositories/auth.repository.js';
import {AppError} from '../../types/errors.js';
const emailSchema=z.string().trim().email().max(254);
const statuses=['already_linked','needs_admin_add','not_paid','restricted_account','needs_review','duplicate_source_email','invalid_record']as const;
type Status=typeof statuses[number];
export interface CrmReconciliationReport{status:'completed'|'already_running';mode:'reconcile_only';received:number;counts:Record<Status,number>;entries:Array<{email:string|null;status:Status;reason:string}>;writes:0}
/** Deliberately read-only: manual admin onboarding remains the only provisioning path. */
export class CrmReconciliationService{
 constructor(private readonly database:AuthSql,private readonly maximum=5000){if(!Number.isSafeInteger(maximum)||maximum<1||maximum>10000)throw new Error('Invalid CRM snapshot bound');}
 async run(loadSource:()=>Promise<unknown>):Promise<CrmReconciliationReport>{
  return this.database.transaction(async sql=>{
   await sql.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
   const report:CrmReconciliationReport={status:'completed',mode:'reconcile_only',received:0,counts:Object.fromEntries(statuses.map(s=>[s,0]))as Record<Status,number>,entries:[],writes:0};
   const lock=(await sql.query<{locked:boolean}>("SELECT pg_try_advisory_xact_lock(hashtextextended('careercast:crm-reconciliation:v1',0)) AS locked")).rows[0];
   if(!lock?.locked)return {...report,status:'already_running'};
   const source=await loadSource();if(!Array.isArray(source))throw new AppError(502,'CRM_SOURCE_INVALID','CRM source must be a complete row array.');if(source.length>this.maximum)throw new AppError(502,'CRM_SOURCE_LIMIT','CRM source exceeded the configured snapshot bound; no partial report was produced.');report.received=source.length;
   const add=(email:string|null,status:Status,reason:string)=>{report.counts[status]++;report.entries.push({email,status,reason});};
   const groups=new Map<string,number[]>();
   for(const row of source){
    const data=row&&typeof row==='object'&&!Array.isArray(row)?row as Record<string,unknown>:{};
    const email=emailSchema.safeParse(data.email);const value=data.digital_resume_sale_value;
    const amount=(typeof value==='number'||(typeof value==='string'&&value.trim()))?Number(value):NaN;
    if(!email.success||!Number.isFinite(amount)){add(email.success?email.data.toLowerCase():null,'invalid_record',!email.success?'invalid_email':'invalid_sale_value');continue;}
    const key=email.data.toLowerCase();const values=groups.get(key)??[];values.push(amount);groups.set(key,values);
   }
   const emails=[...groups.keys()];if(!emails.length)return report;
   const accounts=(await sql.query<any>('SELECT id,email,status,email_verified_at,disabled_until,deleted_at FROM public.auth_users WHERE lower(btrim(email))=ANY($1::text[])',[emails])).rows;
   const crm=(await sql.query<any>('SELECT email,user_id,company_application_email FROM public.digital_resume_by_crm WHERE lower(btrim(email))=ANY($1::text[]) OR lower(btrim(company_application_email))=ANY($1::text[])',[emails])).rows;
   const aliases=(await sql.query<any>('SELECT id,company_email FROM public.users WHERE lower(btrim(company_email))=ANY($1::text[])',[emails])).rows;
   const normalize=(v:unknown)=>typeof v==='string'?v.trim().toLowerCase():'';
   const now=Date.now();
   for(const [email,amounts]of groups){
    if(amounts.length!==1){add(email,'duplicate_source_email','duplicate_source_email');continue;}
    if(amounts[0]<=0){add(email,'not_paid','sale_value_not_positive');continue;}
    const auth=accounts.filter(a=>normalize(a.email)===email);const local=crm.filter(c=>normalize(c.email)===email);
    if(aliases.some(a=>normalize(a.company_email)===email&&(!auth[0]||a.id!==auth[0].id))||crm.some(c=>normalize(c.company_application_email)===email&&normalize(c.email)!==email)){add(email,'needs_review','company_email_requires_review');continue;}
    if(auth.length>1||local.length>1||local.length&&(auth.length!==1||!local[0].user_id||local[0].user_id!==auth[0].id)){add(email,'needs_review','inconsistent_account_link');continue;}
    const account=auth[0];if(account){const expired=account.disabled_until&&new Date(account.disabled_until).getTime()<=now;
     if(account.deleted_at||!account.email_verified_at||account.disabled_until&&!expired||!(account.status==='active'||account.status==='disabled'&&expired)){add(email,'restricted_account','account_restrictions_preserved');continue;}
    }
    if(local.length===1){add(email,'already_linked','existing_account_unchanged');continue;}
    add(email,'needs_admin_add',account?'existing_auth_requires_manual_crm_link':'manual_account_creation_required');
   }
   return report;
  });
 }
}
