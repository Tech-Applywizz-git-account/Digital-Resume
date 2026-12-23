/** Explicit AWS connectivity check: read-only RDS, synthetic S3 object only. */
import {readFileSync,writeFileSync} from 'node:fs';import {parse} from 'dotenv';import {Client} from 'pg';import {randomUUID} from 'node:crypto';import assert from 'node:assert/strict';
import {S3Client,PutObjectCommand,HeadObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
if(process.argv[2]!=='--check-aws')throw Error('Explicit --check-aws required');
const local=new URL('../../.migration-local/',import.meta.url),cfg=parse(readFileSync(new URL('aws-migration.env',local)));
const report:any={database:{ok:false},storage:{ok:false},databaseWrites:0,productionObjectsCopied:0};
let db:Client|undefined;
try{
 const url=new URL(cfg.DATABASE_URL);if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname.endsWith('.rds.amazonaws.com'))throw Error('RDS_HOST_REQUIRED');
 for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
 const response=await fetch('https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem',{redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('CA_DOWNLOAD_FAILED');const ca=await response.text();if(!ca.includes('BEGIN CERTIFICATE'))throw Error('INVALID_CA');writeFileSync(new URL('rds-global-bundle.pem',local),ca,{mode:0o600});
 db=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca},connectionTimeoutMillis:10000,statement_timeout:10000});await db.connect();await db.query('BEGIN READ ONLY');
 const info=(await db.query("SELECT current_database() AS database,current_setting('server_version') AS version,(SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls")).rows[0];assert.equal(info.tls,true);await db.query('ROLLBACK');report.database={ok:true,verifiedTLS:true,database:info.database,version:info.version};
}catch(error:any){report.database={ok:false,code:error.code??error.name??'RDS_CHECK_FAILED'};}
finally{await db?.end().catch(()=>{});}
let s3:S3Client|undefined,key:string|undefined,attempted=false;
try{
 if(cfg.S3_BUCKET!=='digitalresume-s3'||cfg.S3_REGION!=='us-east-2'||!cfg.S3_ACCESS_KEY_ID||!cfg.S3_SECRET_ACCESS_KEY)throw Error('AWS_S3_CONFIG_REQUIRED');
 s3=new S3Client({region:cfg.S3_REGION,credentials:{accessKeyId:cfg.S3_ACCESS_KEY_ID,secretAccessKey:cfg.S3_SECRET_ACCESS_KEY,...(cfg.S3_SESSION_TOKEN?{sessionToken:cfg.S3_SESSION_TOKEN}:{})},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
 key=`resumes/_migration-connectivity/${randomUUID()}.pdf`;const bytes=Buffer.from('%PDF-1.7\nDisposable DigitalResume connectivity check\n');attempted=true;
 await s3.send(new PutObjectCommand({Bucket:cfg.S3_BUCKET,Key:key,Body:bytes,ContentType:'application/pdf'}));const head=await s3.send(new HeadObjectCommand({Bucket:cfg.S3_BUCKET,Key:key}));assert.equal(head.ContentLength,bytes.length);
 const result=await s3.send(new GetObjectCommand({Bucket:cfg.S3_BUCKET,Key:key}));assert.deepEqual(Buffer.from(await result.Body!.transformToByteArray()),bytes);report.storage={ok:true,bucket:cfg.S3_BUCKET,region:cfg.S3_REGION,uploadHeadDownload:true};
}catch(error:any){report.storage={ok:false,code:error.Code??error.name??'S3_CHECK_FAILED',httpStatus:error.$metadata?.httpStatusCode};}
finally{
 if(s3&&key&&attempted){try{await s3.send(new DeleteObjectCommand({Bucket:cfg.S3_BUCKET,Key:key}));report.storage.cleanupDeleteSucceeded=true;}catch(error:any){report.storage.cleanupDeleteSucceeded=false;report.storage.cleanupCode=error.name;report.storage.cleanupKey=key;}}
 s3?.destroy();
}
writeFileSync(new URL('aws-connectivity-report.json',local),JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(report));if(!report.database.ok||!report.storage.ok||report.storage.cleanupDeleteSucceeded===false)process.exitCode=1;
