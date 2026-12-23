/** Dev cutover readback; optional narrowly scoped orphan smoke-draft cleanup. */
import dotenv from 'dotenv';import assert from 'node:assert/strict';import {createAuthDatabase} from '../src/config/authDatabase.js';
dotenv.config({quiet:true});if(process.env.NODE_ENV!=='development')throw new Error('DEV_ONLY');
const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);
try{
 if(process.argv.includes('--cleanup-test-drafts'))await db.sql.query('DELETE FROM public.job_requests j WHERE j.email LIKE $1 AND j.job_title=$2 AND j.job_description=$3 AND NOT EXISTS(SELECT 1 FROM public.auth_users u WHERE u.id=j.user_id)',['dev-ui-%@example.invalid','Disposable dev test','No files or providers invoked']);
 const r=(await db.sql.query<any>(`SELECT
 (SELECT count(*)::int FROM public.auth_users) AS users,
 (SELECT count(password_hash)::int FROM public.auth_users) AS passwords,
 (SELECT count(*)::int FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace) AS old_auth_fks,
 (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p') AND (p.prosrc ~ 'auth[.]' OR p.prosrc ~ 'request[.]jwt')) AS old_auth_functions,
 (SELECT count(*)::int FROM pg_policies WHERE schemaname='public' AND (coalesce(qual,'') ~ 'auth[.]|request[.]jwt' OR coalesce(with_check,'') ~ 'auth[.]|request[.]jwt')) AS old_auth_policies,
 obj_description('public.consume_credit_on_recording()'::regprocedure,'pg_proc') AS credit_version,
 (SELECT count(*)::int FROM public.auth_users WHERE email LIKE 'dev-ui-%@example.invalid') AS retained_smoke_accounts,
 (SELECT count(*)::int FROM public.job_requests WHERE email LIKE 'dev-ui-%@example.invalid' AND job_title='Disposable dev test') AS retained_smoke_drafts`)).rows[0];
 for(const k of ['old_auth_fks','old_auth_functions','old_auth_policies','retained_smoke_accounts','retained_smoke_drafts'])assert.equal(r[k],0,k);
 assert.equal(r.credit_version,'digital-resume:atomic-recording-credits:v1');console.log(JSON.stringify({ok:true,...r}));
}catch(error:any){console.log(JSON.stringify({ok:false,code:error.code??'STATE_CHECK_FAILED'}));process.exitCode=1;}finally{await db.close();}
