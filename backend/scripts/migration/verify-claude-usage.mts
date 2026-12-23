/** Verify existing restored Claude rows; optionally grant the restricted runtime role access. */
import {readFileSync,writeFileSync} from 'node:fs';import {parse} from 'dotenv';import {Client} from 'pg';import assert from 'node:assert/strict';
const apply=process.argv[2]==='--verify-and-grant';if(!apply&&process.argv[2]!=='--verify')throw Error('Use --verify or --verify-and-grant');
const root=new URL('../../../',import.meta.url),local=new URL('.migration-local/',root),cfg=parse(readFileSync(new URL('aws-migration.env',local)));
assert.equal(cfg.SOURCE_SUPABASE_URL,'https://qzzbvgdcnkmjargleluy.supabase.co');
const response=await fetch(cfg.SOURCE_SUPABASE_URL+'/rest/v1/claude_token_usage?select=*&order=id&limit=1000',{headers:{apikey:cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,Prefer:'count=exact'},signal:AbortSignal.timeout(30000)});
assert.equal(response.status,200);const rows=await response.json() as any[];assert.equal(rows.length,Number(response.headers.get('content-range')?.split('/')[1]));assert(rows.length<1000);
writeFileSync(new URL('main-sync/claude-usage-source.json',local),JSON.stringify(rows),{mode:0o600});
const url=new URL(cfg.DATABASE_URL);assert(url.hostname.endsWith('.us-east-2.rds.amazonaws.com'));assert.equal(url.pathname,'/postgres');for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
const db=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:readFileSync(new URL('rds-global-bundle.pem',local),'utf8')},connectionTimeoutMillis:10000,statement_timeout:60000});
try{
 await db.connect();await db.query('BEGIN READ ONLY');assert.equal((await db.query("SELECT to_regnamespace('auth') IS NULL AS converted")).rows[0].converted,true);
 assert.equal(Number((await db.query('SELECT count(*) AS n FROM public.claude_token_usage')).rows[0].n),rows.length);
 for(const row of rows){const matched=await db.query('SELECT 1 FROM public.claude_token_usage t WHERE t.id=$1 AND to_jsonb(t)=to_jsonb(jsonb_populate_record(NULL::public.claude_token_usage,$2::jsonb))',[row.id,JSON.stringify(row)]);assert.equal(matched.rowCount,1);}
 await db.query('ROLLBACK');if(apply)await db.query(readFileSync(new URL('docs/migration/sql/rds/003_claude_usage.sql',root),'utf8'));
 const report={verified:true,rows:rows.length,allSourceFieldsMatched:true,runtimeGrantsApplied:apply,dataRowsChanged:0};writeFileSync(new URL('main-sync/claude-usage-result.json',local),JSON.stringify(report),{mode:0o600});console.log(JSON.stringify(report));
}catch(error:any){await db.query('ROLLBACK').catch(()=>{});console.log(JSON.stringify({verified:false,code:error.code??error.name}));process.exitCode=1;}finally{await db.end();}
