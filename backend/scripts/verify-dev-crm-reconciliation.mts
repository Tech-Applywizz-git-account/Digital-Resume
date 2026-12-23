/** Actual dev PostgreSQL, two concurrent connections; no CRM source network or writes. */
import dotenv from 'dotenv';import assert from 'node:assert/strict';import {createAuthDatabase} from '../src/config/authDatabase.js';import {CrmReconciliationService} from '../src/services/crm/crmReconciliation.service.js';
dotenv.config({quiet:true});if(process.env.NODE_ENV!=='development')throw new Error('DEV_ONLY');const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);
const snapshot=async()=>(await db.sql.query<any>(`SELECT (SELECT count(*)::int FROM public.auth_users) AS users,(SELECT md5(string_agg(id::text||coalesce(password_hash,''),'|' ORDER BY id)) FROM public.auth_users) AS credentials,(SELECT coalesce(sum(credits_remaining),0)::text FROM public.digital_resume_by_crm) AS crm_credits,(SELECT coalesce(sum(credits_remaining),0)::text FROM public.profiles) AS profile_credits`)).rows[0];
try{
 const before=await snapshot();const service=new CrmReconciliationService(db.sql);let release!:()=>void,ready!:()=>void;const held=new Promise<void>(resolve=>release=resolve),locked=new Promise<void>(resolve=>ready=resolve);
 const first=service.run(async()=>{ready();await held;return[{email:'crm-reconciliation-check@example.invalid',digital_resume_sale_value:1}];});
 // Fail early if first cannot acquire its lock; do not leave the gate hanging.
 await Promise.race([locked,first.then(()=>{throw new Error('First worker did not acquire lock');})]);
 let second;try{second=await service.run(async()=>{throw new Error('Overlapping source must never run');});assert.equal(second.status,'already_running');}finally{release();}
 const report=await first;assert.equal(report.status,'completed');assert.equal(report.counts.needs_admin_add,1);
 await assert.rejects(service.run(async()=>{throw new Error('Synthetic source failure');}));assert.equal((await service.run(async()=>[])).status,'completed');
 assert.deepEqual(await snapshot(),before);console.log(JSON.stringify({ok:true,checks:['two real PostgreSQL connections','overlapping worker skipped','manual onboarding reported','source failure releases lock','credentials and credit totals unchanged'],writes:0}));
}catch(error:any){console.log(JSON.stringify({ok:false,code:error.code??'CRM_RECONCILIATION_CHECK_FAILED'}));process.exitCode=1;}finally{await db.close();}
