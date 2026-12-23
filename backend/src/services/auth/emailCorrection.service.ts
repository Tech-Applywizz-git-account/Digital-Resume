import {createHash} from 'node:crypto';import type {AuthSql} from '../../repositories/auth.repository.js';import {AppError,ConflictError,RateLimitError,ValidationError} from '../../types/errors.js';
interface Input{awlId:string;phoneNumber:string;newEmail:string}
export class EmailCorrectionService{
 private attempts=new Map<string,{count:number;until:number}>();
 constructor(private database:AuthSql,private notify?:(newEmail:string,oldEmail:string,awlId:string)=>Promise<void>){}
 private limit(ip:string,lead:string){const now=Date.now();for(const [key,value]of this.attempts)if(value.until<=now)this.attempts.delete(key);for(const [scope,max]of [[`ip:${ip}`,30],[`lead:${ip}:${lead}`,5]]as const){const key=createHash('sha256').update(scope).digest('hex');const item=this.attempts.get(key)??{count:0,until:now+15*60000};if(++item.count>max)throw new RateLimitError();this.attempts.set(key,item);}if(this.attempts.size>10000)this.attempts.delete(this.attempts.keys().next().value!);}
 async correct(input:Input,ip:string){
  this.limit(ip,String(input.awlId).trim());const awl=typeof input.awlId==='string'?input.awlId.trim():'';const email=typeof input.newEmail==='string'?input.newEmail.trim().toLowerCase():'';
  const phone=(value:unknown)=>{let digits=String(value??'').replace(/\D/g,'');if(digits.length===11&&digits.startsWith('1'))digits=digits.slice(1);return digits;};
  if(!awl||awl.length>200||typeof input.phoneNumber!=='string'||input.phoneNumber.length>100||!phone(input.phoneNumber)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new ValidationError({message:'Provide an AWL ID, phone number and email.'});
  const invalid=()=>new AppError(400,'EMAIL_CORRECTION_VERIFICATION_FAILED','We could not verify your AWL ID and phone number.');
  let oldEmail='';
  try{await this.database.transaction(async sql=>{
   // Locks shared with account creation prevent an email being claimed mid-correction.
   await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('custom-onboarding:'||$1,0))",[email]);
   const rows=(await sql.query<any>(`SELECT email,user_id,payment_details FROM public.digital_resume_by_crm WHERE payment_details->'crm_data'->>'lead_id'=$1`,[awl])).rows;
   if(rows.length!==1||!rows[0].user_id||!phone(rows[0].payment_details?.crm_data?.phone_number)||phone(rows[0].payment_details.crm_data.phone_number)!==phone(input.phoneNumber))throw invalid();
   const crm=rows[0];oldEmail=crm.email;
   const account=(await sql.query<any>('SELECT id,email,deleted_at FROM public.auth_users WHERE id=$1 FOR UPDATE',[crm.user_id])).rows[0];
   if(!account||account.deleted_at)throw invalid();
   // Same profile -> CRM lock order as credit synchronization and admin writes.
   await sql.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[account.id]);
   await sql.query('SELECT id FROM public.users WHERE id=$1 FOR UPDATE',[account.id]);
   const locked=(await sql.query<any>("SELECT email,user_id,payment_details FROM public.digital_resume_by_crm WHERE email=$1 FOR UPDATE",[oldEmail])).rows[0];
   if(!locked||locked.user_id!==account.id||locked.payment_details?.crm_data?.lead_id?.toString()!==awl||phone(locked.payment_details?.crm_data?.phone_number)!==phone(input.phoneNumber))throw invalid();
   if(account.email!==oldEmail.trim().toLowerCase())throw new ConflictError('The account email link needs administrator review.');if(account.email===email)throw new ConflictError('This is already your current login email.');
   const conflict=(await sql.query(`SELECT id FROM public.auth_users WHERE email=$1 AND id<>$2::uuid
    UNION ALL SELECT id FROM public.users WHERE (lower(btrim(email))=$1 OR lower(btrim(company_email))=$1) AND id<>$2::uuid
    UNION ALL SELECT id FROM public.profiles WHERE lower(btrim(email))=$1 AND id<>$2::uuid
    UNION ALL SELECT user_id AS id FROM public.digital_resume_by_crm WHERE (lower(btrim(email))=$1 OR lower(btrim(company_application_email))=$1) AND user_id IS DISTINCT FROM $2::uuid`,[email,account.id])).rows;
   if(conflict.length)throw new ConflictError('This email address already belongs to another account.');
   const constraints=await sql.query(`SELECT 1 FROM pg_constraint WHERE contype='f' AND confrelid='public.digital_resume_by_crm'::regclass AND confupdtype<>'c'`);
   if(constraints.rows.length)throw new AppError(503,'EMAIL_CORRECTION_SETUP_REQUIRED','Complete the CRM email-reference cutover before correcting emails.');
   const catalog=(await sql.query<{table_name:string;column_name:string}>(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'`)).rows;const has=(table:string,column:string)=>catalog.some(row=>row.table_name===table&&row.column_name===column);
   // Fail closed on inconsistent child ownership before ON UPDATE CASCADE runs.
   for(const table of ['crm_job_requests','crm_recordings','crm_resumes','crm_dashboard_stats'])if(has(table,'email')&&has(table,'user_id')){
    if((await sql.query(`SELECT 1 FROM public.${table} WHERE email=$1 AND user_id IS NOT NULL AND user_id<>$2::uuid LIMIT 1`,[oldEmail,account.id])).rows.length)throw new ConflictError('CRM record ownership needs administrator review.');
   }
   await sql.query("UPDATE public.auth_users SET email=$2,email_verified_at=now(),status=CASE WHEN status='pending_verification' THEN 'active' ELSE status END,reset_token_hash=NULL,reset_expires_at=NULL,updated_at=now() WHERE id=$1",[account.id,email]);
   for(const table of ['users','profiles'])await sql.query(`UPDATE public.${table} SET email=$2 WHERE id=$1`,[account.id,email]);
   await sql.query('UPDATE public.digital_resume_by_crm SET email=$2 WHERE email=$1',[oldEmail,email]);
   for(const table of ['job_requests','crm_job_requests','crm_recordings','crm_resumes','crm_dashboard_stats','payment_details','users_by_form','portfolio_settings'])for(const column of ['email',...(table==='job_requests'?['candidate_email']:[])])if(has(table,column)&&has(table,'user_id'))await sql.query(`UPDATE public.${table} SET ${column}=$3 WHERE user_id::text=$1 AND lower(btrim(${column}))=lower(btrim($2))`,[account.id,oldEmail,email]);
   if(has('recordings','email')&&has('job_requests','user_id'))await sql.query('UPDATE public.recordings SET email=$3 WHERE job_request_id IN (SELECT id FROM public.job_requests WHERE user_id=$1) AND lower(btrim(email))=lower(btrim($2))',[account.id,oldEmail,email]);
   if(has('crm_admins','email'))await sql.query('UPDATE public.crm_admins SET email=$2 WHERE lower(btrim(email))=lower(btrim($1))',[oldEmail,email]);
   for(const [table,column]of [['notifications','user_email'],['scheduled_calls','candidate_email']]as const)if(has(table,column))await sql.query(`UPDATE public.${table} SET ${column}=$2 WHERE lower(btrim(${column}))=lower(btrim($1))`,[oldEmail,email]);
   await sql.query('UPDATE public.auth_sessions SET revoked_at=coalesce(revoked_at,now()) WHERE user_id=$1',[account.id]);
  });}catch(error){if(error instanceof AppError)throw error;if((error as {code?:string}).code==='23505')throw new ConflictError('This email address is already in use.');throw new AppError(503,'EMAIL_CORRECTION_FAILED','The email was not changed. Please contact support or retry.');}
  let emailStatus='not_configured';if(this.notify){try{await this.notify(email,oldEmail,awl);emailStatus='accepted';}catch{emailStatus='failed';}}return {emailStatus};
 }
}
