import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { readOwner,readOwnerCrm,safeOwnerEmails } from '../../repositories/ownerAccess.js';
import { AppError } from '../../types/errors.js';
export interface OwnerPayment {
    id:string;amount:number;currency:string;created_at:string;finished_at:string|null;
    status:string;transaction_id:string|null;paypal_order_id:string|null;payment_mode:string|null;
}
export interface OwnerBilling {credits:number;usageCount:number;payments:OwnerPayment[]}
export class OwnerBillingService {
    constructor(private readonly database:AuthSql){}
    async getBilling(token:string):Promise<OwnerBilling>{
        try{return await withAuthSession(this.database,token,async sql=>{
            const owner=await readOwner(sql);const crm=await readOwnerCrm(sql,owner.id);
            const profile=(await sql.query<{credits_remaining:number|null}>('SELECT credits_remaining FROM public.profiles WHERE id=$1',[owner.id])).rows[0];
            const emails=crm?await safeOwnerEmails(sql,owner,[crm.email,crm.company_application_email]):[];
            const count=await sql.query<{n:number}>(crm?
                'SELECT count(*)::int AS n FROM public.crm_job_requests WHERE user_id=$1::uuid OR (user_id IS NULL AND lower(btrim(email))=ANY($2::text[]))':
                'SELECT count(*)::int AS n FROM public.job_requests WHERE user_id=$1::uuid',crm?[owner.id,emails]:[owner.id]);
            const payments=(await sql.query<OwnerPayment>(`SELECT p.id,p.amount,p.currency,p.created_at,to_jsonb(p)->>'finished_at' AS finished_at,p.status,
                to_jsonb(p)->>'transaction_id' AS transaction_id,to_jsonb(p)->>'paypal_order_id' AS paypal_order_id,to_jsonb(p)->>'payment_mode' AS payment_mode
                FROM public.payment_details p WHERE user_id=$1::uuid ORDER BY created_at DESC,id DESC`,[owner.id])).rows.map(row=>({...row,amount:Number(row.amount)}));
            return {credits:Number(crm?.credits_remaining??profile?.credits_remaining??0),usageCount:Number(count.rows[0]?.n??0),payments};
        });}catch(error){
            if(['42883','42P01','42703'].includes((error as {code?:string}).code??''))throw new AppError(503,'OWNER_SCHEMA_SETUP_REQUIRED','Complete the owner billing schema cutover before using billing.');
            throw error;
        }
    }
}
