/** One-shot read-only worker. Run via scheduler later; no timer/API endpoint or Supabase imports. */
import 'dotenv/config';
import {open} from 'node:fs/promises';
import {createAuthDatabase} from '../config/authDatabase.js';
import {CrmReconciliationService} from '../services/crm/crmReconciliation.service.js';
import {readCrmFixture,readCrmPostgresSnapshot,runReconciliationWithRetry} from './crmReconciliationSupport.js';
import {AppError} from '../types/errors.js';
const usage='crm:reconcile --fixture <file.json> | --source-postgres [--max-records 5000] [--report <new-private-file.json>]';
let target:ReturnType<typeof createAuthDatabase>|undefined,source:ReturnType<typeof createAuthDatabase>|undefined;
try{
 const args=process.argv.slice(2);if(args.length===1&&args[0]==='--help'){console.log(usage);}else{
  let fixture:string|undefined,reportPath:string|undefined;let postgres=false,maximum=5000;
  for(let index=0;index<args.length;index++){
   const key=args[index];if(key==='--source-postgres'){if(postgres)throw new Error('Duplicate source');postgres=true;continue;}
   if(!['--fixture','--report','--max-records'].includes(key)||!args[index+1]||args[index+1].startsWith('--'))throw new Error('Invalid CLI arguments');const value=args[++index];
   if(key==='--fixture'){if(fixture)throw new Error('Duplicate fixture');fixture=value;}else if(key==='--report'){if(reportPath)throw new Error('Duplicate report');reportPath=value;}else{if(!/^\d+$/.test(value))throw new Error('Invalid record bound');maximum=Number(value);}
  }
  if(Boolean(fixture)===postgres)throw new Error('Choose exactly one source');
  const production=process.env.NODE_ENV==='production';
  target=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',production,process.env.DATABASE_CA_CERT);
  const service=new CrmReconciliationService(target.sql,maximum);
  let load:()=>Promise<unknown>;
  if(fixture){const path=fixture;load=()=>readCrmFixture(path,maximum);}else{
   source=createAuthDatabase(process.env.CRM_DATABASE_URL??'',process.env.CRM_DATABASE_SSL_MODE??'verify-full',production,process.env.CRM_DATABASE_CA_CERT);
   const connection=source;load=()=>readCrmPostgresSnapshot(connection.sql,maximum);
  }
  const report=await runReconciliationWithRetry(()=>service.run(load));
  // Detailed report contains emails: explicit private file only, never stdout. Never overwrite a file.
  if(reportPath){const file=await open(reportPath,'wx',0o600);try{await file.writeFile(JSON.stringify(report,null,2));}finally{await file.close();}}
  console.log(JSON.stringify({status:report.status,mode:report.mode,received:report.received,counts:report.counts,writes:0,detailedReportWritten:Boolean(reportPath)}));
 }
}catch(error){const code=error instanceof AppError?error.code:typeof (error as {code?:unknown}).code==='string'?(error as {code:string}).code:'CRM_WORKER_CONFIG_OR_RUN_FAILED';console.error(JSON.stringify({status:'failed',code,writes:0}));process.exitCode=1;}
finally{await Promise.allSettled([target?.close(),source?.close()]);}
