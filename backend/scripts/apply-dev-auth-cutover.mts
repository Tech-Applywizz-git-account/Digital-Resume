/** Explicit dev-only DDL cutover. No account mapping or customer-data updates. */
import dotenv from 'dotenv';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createAuthDatabase} from '../src/config/authDatabase.js';
dotenv.config({path:'.env',quiet:true});
if(process.argv[2]!=='--apply-dev'||process.env.NODE_ENV!=='development')throw new Error('Explicit development invocation required');
const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);
try{
 await db.sql.transaction(async sql=>{
  await sql.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s'");
  const counts=(await sql.query<any>('SELECT count(*)::int AS users,count(password_hash)::int AS passwords FROM public.auth_users')).rows[0];
  const drift=(await sql.query<any>(`SELECT count(*)::int AS n FROM auth.users s LEFT JOIN public.auth_users t ON t.id=s.id WHERE t.id IS NULL OR lower(btrim(s.email)) IS DISTINCT FROM t.email OR (s.encrypted_password ~ '^[$]2[aby][$]' AND s.encrypted_password IS DISTINCT FROM t.password_hash)`)).rows[0];
  if(drift.n)throw new Error('Review auth mapping/credential drift before cutover');
  const functions=(await sql.query("SELECT p.oid::regprocedure::text AS signature,pg_get_functiondef(p.oid) AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p')")).rows;
  const constraints=(await sql.query("SELECT conrelid::regclass::text AS relation,conname,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f'")).rows;
  const policies=(await sql.query("SELECT * FROM pg_policies WHERE schemaname='public'")).rows;
  const triggers=(await sql.query("SELECT tgrelid::regclass::text AS relation,tgname,pg_get_triggerdef(oid) AS definition FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN(SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)")).rows;
  const cronExists=(await sql.query<any>("SELECT to_regclass('cron.job') IS NOT NULL AS available")).rows[0].available;
  const jobs=cronExists?(await sql.query("SELECT jobid,active,schedule FROM cron.job WHERE command ILIKE '%sync-crm-users%' OR command ILIKE '%fresh-crm-sync%'")).rows:[];
  const directory=new URL('../../.migration-local/',import.meta.url);mkdirSync(directory,{recursive:true,mode:0o700});
  const snapshot=new URL(`dev-cutover-${Date.now()}.json`,directory);writeFileSync(snapshot,JSON.stringify({created:new Date().toISOString(),counts,functions,constraints,policies,triggers,jobs},null,2),{mode:0o600});
  for(const job of jobs as any[])if(job.active)await sql.query('SELECT cron.alter_job($1::bigint,active := false)',[job.jobid]);
  const source=readFileSync(new URL('../../docs/migration/sql/dev_auth_cutover.sql',import.meta.url),'utf8');
  if(!source.trimEnd().endsWith('ROLLBACK;'))throw new Error('Expected rollback-only reviewed source');
  await sql.query(source.replace(/^BEGIN;$/m,'').replace(/ROLLBACK;\s*$/,''));
  const after=(await sql.query<any>('SELECT count(*)::int AS users,count(password_hash)::int AS passwords FROM public.auth_users')).rows[0];
  if(JSON.stringify(counts)!==JSON.stringify(after))throw new Error('Unexpected identity counts changed');
  console.log(JSON.stringify({transactionChecksPassed:true,counts:after,matchingCronJobsPaused:jobs.filter((j:any)=>j.active).length,snapshotFile:snapshot.pathname}));
 });
 console.log(JSON.stringify({committed:true,scope:'development',mappedUsersAgain:false}));
}catch(error:any){console.log(JSON.stringify({committed:false,code:error.code??'DEV_CUTOVER_FAILED'}));process.exitCode=1;}
finally{await db.close();}
