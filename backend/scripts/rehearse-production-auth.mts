/** Isolated local snapshot only. Never reads DATABASE_URL. */
import {Client} from 'pg';import {readFileSync,writeFileSync} from 'node:fs';import {userInfo} from 'node:os';
if(process.argv[2]!=='--local-snapshot')throw Error('Use --local-snapshot');
const dir=new URL('../../.migration-local/restore-test/',import.meta.url),host=readFileSync(new URL('socket-path',dir),'utf8').trim();
if(!/^\/tmp\/ccrestore\.[A-Za-z0-9]+$/.test(host))throw Error('Invalid local socket');
const db=new Client({host,port:55437,user:userInfo().username,database:'careercast_auth_rehearsal'});let phase='preflight';const report:any={committed:false,scope:'local snapshot only'};
function body(source:string){if(!/^BEGIN;$/m.test(source)||!/(COMMIT|ROLLBACK);\s*$/.test(source))throw Error('Unexpected SQL boundaries');return source.replace(/^BEGIN;$/m,'').replace(/(COMMIT|ROLLBACK);\s*$/,'');}
const file=(name:string)=>body(readFileSync(new URL('../migrations/auth/'+name,import.meta.url),'utf8'));
try{
 await db.connect();await db.query("SET statement_timeout='60s'");const target=(await db.query('SELECT current_database() AS name,inet_server_addr() AS ip')).rows[0];if(target.name!=='careercast_auth_rehearsal'||target.ip!==null)throw Error('Wrong target');
 report.source=(await db.query(`SELECT count(*)::int AS users,count(*) FILTER(WHERE email IS NULL OR btrim(email)='')::int AS missing_emails,count(*) FILTER(WHERE nullif(encrypted_password,'') IS NOT NULL AND NOT(encrypted_password ~ '^[$]2[aby][$](0[4-9]|1[0-4])[$][./A-Za-z0-9]{53}$'))::int AS unsupported_passwords FROM auth.users`)).rows[0];
 report.duplicateEmailGroups=(await db.query('SELECT count(*)::int AS n FROM(SELECT lower(btrim(email)) FROM auth.users GROUP BY lower(btrim(email)) HAVING count(*)>1)t')).rows[0].n;
 if(report.source.missing_emails||report.source.unsupported_passwords||report.duplicateEmailGroups)throw Error('Source identity review required');
 if((await db.query("SELECT to_regclass('public.auth_users') IS NOT NULL AS present")).rows[0].present)throw Error('Fresh clone required');
 const counts=async()=>{const out:any={};for(const {tablename}of(await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('auth_users','auth_sessions') ORDER BY tablename")).rows)out[tablename]=Number((await db.query('SELECT count(*) AS n FROM public."'+tablename.replaceAll('"','""')+'"')).rows[0].n);return out;};
 const credits=async()=>(await db.query('SELECT (SELECT sum(credits_remaining) FROM public.profiles)::text AS profiles,(SELECT sum(credits_remaining) FROM public.digital_resume_by_crm)::text AS crm')).rows[0];
 const before=await counts(),balance=await credits();const sql=file('schema.sql')+'\n'+file('012_map_supabase_users_into_empty_auth.sql')+'\n'+file('005_repoint_auth_references.sql')+'\n'+readFileSync(new URL('../../docs/migration/sql/production_snapshot_usage_policy.sql',import.meta.url),'utf8')+'\n'+['006_replace_supabase_session_checks.sql','007_auth_account_provisioning.sql','008_existing_profile_fields.sql','009_atomic_recording_credits.sql','010_script_regeneration.sql','011_crm_email_update_cascade.sql'].map(file).join('\n');
 for(const commit of [false,true]){
  phase=commit?'isolated commit':'rollback rehearsal';await db.query('BEGIN');
  try{await db.query(sql);
   const drift=(await db.query("SELECT count(*)::int AS n FROM auth.users s FULL JOIN public.auth_users t ON s.id=t.id WHERE s.id IS NULL OR t.id IS NULL OR lower(btrim(s.email)) IS DISTINCT FROM t.email OR nullif(s.encrypted_password,'') IS DISTINCT FROM t.password_hash")).rows[0].n;if(drift)throw Error('Identity drift');
   if(JSON.stringify(before)!==JSON.stringify(await counts())||JSON.stringify(balance)!==JSON.stringify(await credits()))throw Error('Business data drift');
   report.results=(await db.query('SELECT count(*)::int AS users,count(password_hash)::int AS passwords,(SELECT count(*)::int FROM public.auth_sessions) AS sessions FROM public.auth_users')).rows[0];if(report.results.sessions)throw Error('Unexpected sessions');
   await db.query(commit?'COMMIT':'ROLLBACK');if(commit)report.committed=true;else report.rollbackVerified=!(await db.query("SELECT to_regclass('public.auth_users') IS NOT NULL AS present")).rows[0].present;
  }catch(error){await db.query('ROLLBACK');throw error;}
 }
 report.businessTableCountsUnchanged=Object.keys(before).length;report.creditTotalsUnchanged=true;console.log(JSON.stringify(report));
}catch(error:any){report.phase=phase;report.errorCode=error.code??'REHEARSAL_FAILED';report.errorMessage=String(error.message).replace(/[^\s@]+@[^\s@]+/g,'<email>').slice(0,300);console.log(JSON.stringify(report));process.exitCode=1;}
finally{writeFileSync(new URL('auth-conversion-rehearsal.json',dir),JSON.stringify(report,null,2)+'\n',{mode:0o600});await db.end();}
