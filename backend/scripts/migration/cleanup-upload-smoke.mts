/** Recover only the most recent generated AWS smoke-test owner after a crashed test process. */
import {readFileSync,writeFileSync} from 'node:fs';import {parse} from 'dotenv';import {Client} from 'pg';import assert from 'node:assert/strict';
import {S3Client,ListObjectsV2Command,DeleteObjectsCommand} from '@aws-sdk/client-s3';
if(process.argv[2]!=='--cleanup-last-smoke')throw Error('Explicit cleanup flag required');
const local=new URL('../../../.migration-local/',import.meta.url),cfg=parse(readFileSync(new URL('aws-migration.env',local))),journal=JSON.parse(readFileSync(new URL('aws-local-smoke-cleanup.json',local),'utf8'));
assert(/^[a-f0-9-]{36}$/.test(journal.owner));assert(/^aws-local-smoke-[a-f0-9-]+@example\.invalid$/.test(journal.email));assert.equal(cfg.S3_BUCKET,'digitalresume-s3');const url=new URL(cfg.DATABASE_URL);assert(url.hostname.endsWith('.us-east-2.rds.amazonaws.com'));assert.equal(url.pathname,'/postgres');
for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
const db=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:readFileSync(new URL('rds-global-bundle.pem',local),'utf8')},connectionTimeoutMillis:10000,keepAlive:true});const s3=new S3Client({region:cfg.S3_REGION,credentials:{accessKeyId:cfg.S3_ACCESS_KEY_ID,secretAccessKey:cfg.S3_SECRET_ACCESS_KEY}});
try{
 await db.connect();const owner=(await db.query('SELECT email FROM public.auth_users WHERE id=$1',[journal.owner])).rows[0];if(owner)assert.equal(owner.email,journal.email);
 let removed=0;
 for(const Prefix of [`resumes/${journal.owner}/`,`recordings/${journal.owner}/`,`career-identity-submissions/_direct-uploads/${journal.owner}/`,`career-identity-submissions/aws-local-smoke/${journal.owner}/`]){
  let ContinuationToken:string|undefined;
  do{const page=await s3.send(new ListObjectsV2Command({Bucket:cfg.S3_BUCKET,Prefix,ContinuationToken}));const objects=(page.Contents??[]).map(item=>({Key:item.Key!}));if(objects.length){const deleted=await s3.send(new DeleteObjectsCommand({Bucket:cfg.S3_BUCKET,Delete:{Objects:objects,Quiet:true}}));assert(!deleted.Errors?.length);removed+=objects.length;}ContinuationToken=page.NextContinuationToken;}while(ContinuationToken);
 }
 await db.query('BEGIN');await db.query('DELETE FROM public.recordings WHERE job_request_id IN(SELECT id FROM public.job_requests WHERE user_id=$1)',[journal.owner]);await db.query('DELETE FROM public.job_requests WHERE user_id=$1',[journal.owner]);await db.query('DELETE FROM public.claude_token_usage WHERE user_id=$1',[journal.owner]);await db.query('DELETE FROM public.crm_admins WHERE email=$1',[journal.email]);await db.query('DELETE FROM public.auth_users WHERE id=$1 AND email=$2',[journal.owner,journal.email]);await db.query('COMMIT');
 const counts=(await db.query('SELECT (SELECT count(*) FROM public.auth_users) AS users,(SELECT count(*) FROM public.auth_sessions) AS sessions')).rows[0];const report={recovered:true,objectsRemoved:removed,...counts};writeFileSync(new URL('direct-uploads/crashed-smoke-cleanup.json',local),JSON.stringify(report),{mode:0o600});console.log(JSON.stringify(report));
}catch(error:any){await db.query('ROLLBACK').catch(()=>{});console.log(JSON.stringify({recovered:false,code:error.code??error.name}));process.exitCode=1;}finally{await db.end();s3.destroy();}
