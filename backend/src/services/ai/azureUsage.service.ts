import type {AuthSql} from '../../repositories/auth.repository.js';
import type {OwnerIdentity} from '../../repositories/ownerAccess.js';
import {withAuthSession} from '../../config/authQueryContext.js';
import {logger} from '../../logger/index.js';
import type {Completion} from './introduction.service.js';
/** Trusted server attribution only: callers derive the owner from a session or public resume. */
export class AzureUsageService{
 constructor(private readonly database:AuthSql){}
 async record(token:string|null,owner:OwnerIdentity,taskType:string,response:Completion|null,success:boolean){
  const claude=response?.provider==='anthropic';const table=claude?'claude_token_usage':'azure_token_usage';
  try{const work=async(sql:AuthSql)=>{
   if(!(await sql.query<{present:boolean}>(`SELECT to_regclass('public.${table}') IS NOT NULL AS present`)).rows[0]?.present)throw new Error('USAGE_SCHEMA_REQUIRED');
   const date=new Date().toISOString().slice(0,10);const values=[owner.id,owner.email,'digital_resume',date,taskType];
   await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('azure-usage:'||$1||':'||$2||':'||$3,0))",[owner.id,date,taskType]);
   const existing=await sql.query(`SELECT id FROM public.${table} WHERE user_id=$1 AND product=$2 AND task_date=$3::date AND task_type=$4 FOR UPDATE`,[owner.id,'digital_resume',date,taskType]);
   if(existing.rows.length>1)throw new Error('AMBIGUOUS_USAGE_ROWS');
   const count=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?Math.min(1e9,Math.max(0,Math.trunc(value))):0;
   const usage=success?response?.usage:undefined;const a=count(usage?.prompt_tokens),b=count(usage?.completion_tokens),c=count(usage?.total_tokens);
   const params=[...values,a,b,c,usage?String(a):'',usage?String(b):'',usage?String(c):'',response?.model??response?.deployment??'unknown',response?.deployment??null,response?.requestId??null,count(response?.responseTimeMs),success,success?null:'AI_PROVIDER_FAILED'];
   if(existing.rows.length)await sql.query(`UPDATE public.${table} SET email=$2,model=${claude?'CASE WHEN NOT $16 AND is_success THEN model ELSE $12 END':'$12'},deployment_name=${claude?'CASE WHEN NOT $16 AND is_success THEN deployment_name ELSE $13 END':'$13'},azure_request_id=coalesce($14,azure_request_id),
    total_input_tokens=coalesce(total_input_tokens,0)+$6::bigint,total_output_tokens=coalesce(total_output_tokens,0)+$7::bigint,total_completion_tokens=coalesce(total_completion_tokens,0)+$8::bigint,
    api_input_tokens_list=concat_ws(',',nullif(api_input_tokens_list,''),nullif($9,'')),api_output_tokens_list=concat_ws(',',nullif(api_output_tokens_list,''),nullif($10,'')),api_completion_tokens=concat_ws(',',nullif(api_completion_tokens,''),nullif($11,'')),
    response_time_ms=coalesce(response_time_ms,0)+$15::bigint,is_success=${claude?'coalesce(is_success,false) OR $16':'$16'},error_message=$17 WHERE user_id=$1 AND product=$3 AND task_date=$4::date AND task_type=$5`,params);
   else await sql.query(`INSERT INTO public.${table}(user_id,email,product,task_date,task_type,source,total_input_tokens,total_output_tokens,total_completion_tokens,api_input_tokens_list,api_output_tokens_list,api_completion_tokens,model,deployment_name,azure_request_id,response_time_ms,is_success,error_message)
    VALUES($1,$2,$3,$4::date,$5,'${claude?'Claude':'Azure OpenAI'}',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,params);
  };if(token)await withAuthSession(this.database,token,work);else await this.database.transaction(work);}catch{logger.warn('Introduction usage could not be recorded; verify the AI usage table schema and runtime grants');}
 }
}
