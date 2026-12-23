/** Final converted public schema only, into the prepared empty RDS database. */
import {parse} from 'dotenv';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {Client} from 'pg';
import {fileURLToPath} from 'node:url';
const archive=process.argv[3];
if(process.argv[2]!=='--restore-final' || !archive || !existsSync(archive))throw Error('Usage: --restore-final /absolute/path/to/converted.dump');
const root=new URL('../../../.migration-local/',import.meta.url);
const cfg=parse(readFileSync(new URL('aws-migration.env',root)));
const url=new URL(cfg.DATABASE_URL);
if(!url.hostname.endsWith('.us-east-2.rds.amazonaws.com')||url.pathname!=='/postgres')throw Error('Unexpected RDS target');
const caPath=fileURLToPath(new URL('rds-global-bundle.pem',root));
for(const k of ['sslmode','sslrootcert','sslcert','sslkey','uselibpqcompat'])url.searchParams.delete(k);
const db=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:readFileSync(caPath,'utf8')},connectionTimeoutMillis:10000});
try{
 await db.connect();
 const state=(await db.query("SELECT current_database() AS db,(SELECT count(*)::int FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p','v','m','S','f')) AS objects,(SELECT count(*)::int FROM pg_proc WHERE pronamespace='public'::regnamespace) AS functions,(SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='public') AS owner")).rows[0];
 if(state.db!=='postgres'||state.objects||state.functions||state.owner!=='digital_resume_owner')throw Error('Expected prepared empty RDS public schema');
}finally{await db.end();}
const candidates=['/opt/homebrew/opt/libpq/bin/pg_restore','/opt/homebrew/opt/postgresql@17/bin/pg_restore'];
const restore=candidates.find(existsSync)??'pg_restore';
const listed=spawnSync(restore,['--list',archive],{encoding:'utf8',maxBuffer:16*1024*1024});
if(listed.status!==0)throw Error('Cannot read archive');
const lines=listed.stdout.split('\n');
if(!lines.some(l=>/ TABLE DATA public auth_users /.test(l))||!lines.some(l=>/ TABLE DATA public auth_sessions /.test(l)))throw Error('Converted auth tables absent in archive');
const selected=lines.map(l=>l.includes(' SCHEMA - public ')?';'+l:l).join('\n');
const listPath=fileURLToPath(new URL('final-rds-restore.list',root));writeFileSync(listPath,selected,{mode:0o600});
const env={...process.env};for(const k of Object.keys(env)){if(k.startsWith('PG'))delete env[k];}
Object.assign(env,{PGHOST:url.hostname,PGPORT:url.port||'5432',PGDATABASE:'postgres',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGSSLMODE:'verify-full',PGSSLROOTCERT:caPath,PGCONNECT_TIMEOUT:'15'});
const restored=spawnSync(restore,['--dbname=postgres','--schema=public','--no-owner','--no-privileges','--role=digital_resume_owner','--exit-on-error','--single-transaction','--use-list='+listPath,archive],{env,encoding:'utf8',maxBuffer:16*1024*1024});
writeFileSync(new URL('final-rds-restore.log',root),restored.stderr??'',{mode:0o600});
if(restored.status!==0)throw Error('Restore failed; transaction rolled back. Inspect private restore log.');
console.log('Final public restore committed. Apply reviewed permissions and verify before switching application traffic.');
