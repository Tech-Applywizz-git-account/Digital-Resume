/** Add-only RDS schema plus reviewed S3 CORS and staging-expiration configuration. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {parse} from 'dotenv';import {Client} from 'pg';
import {S3Client,GetBucketCorsCommand,PutBucketCorsCommand,GetBucketLifecycleConfigurationCommand,PutBucketLifecycleConfigurationCommand} from '@aws-sdk/client-s3';
import assert from 'node:assert/strict';
if(process.argv[2]!=='--configure-direct-uploads')throw Error('Explicit setup flag required');
const root=new URL('../../../',import.meta.url),local=new URL('.migration-local/',root),dir=new URL('direct-uploads/',local);mkdirSync(dir,{recursive:true,mode:0o700});
const cfg=parse(readFileSync(new URL('aws-migration.env',local))),url=new URL(cfg.DATABASE_URL);assert(url.hostname.endsWith('.us-east-2.rds.amazonaws.com'));assert.equal(url.pathname,'/postgres');assert.equal(cfg.S3_BUCKET,'digitalresume-s3');assert.equal(cfg.S3_REGION,'us-east-2');
for(const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat'])url.searchParams.delete(key);
const db=new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:readFileSync(new URL('rds-global-bundle.pem',local),'utf8')},connectionTimeoutMillis:10000,statement_timeout:60000});
const s3=new S3Client({region:cfg.S3_REGION,credentials:{accessKeyId:cfg.S3_ACCESS_KEY_ID,secretAccessKey:cfg.S3_SECRET_ACCESS_KEY,...(cfg.S3_SESSION_TOKEN?{sessionToken:cfg.S3_SESSION_TOKEN}:{})}});
const Bucket=cfg.S3_BUCKET;let cors:any[],rules:any[];const report:any={};
try{
 try{cors=(await s3.send(new GetBucketCorsCommand({Bucket}))).CORSRules??[];}catch(error:any){if(error.name!=='NoSuchCORSConfiguration')throw error;cors=[];}
 try{rules=(await s3.send(new GetBucketLifecycleConfigurationCommand({Bucket}))).Rules??[];}catch(error:any){if(error.name!=='NoSuchLifecycleConfiguration')throw error;rules=[];}
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');writeFileSync(new URL(`before-${stamp}.json`,dir),JSON.stringify({cors,rules},null,2),{mode:0o600});
 await db.connect();assert.equal((await db.query("SELECT to_regnamespace('auth') IS NULL AS converted,to_regclass('public.auth_users') IS NOT NULL AS ready")).rows[0].converted,true);
 await db.query('BEGIN');
 for(const path of ['backend/migrations/auth/013_direct_uploads.sql','docs/migration/sql/rds/004_direct_upload_permissions.sql'])await db.query(readFileSync(new URL(path,root),'utf8').replace(/^BEGIN;$/m,'').replace(/COMMIT;\s*$/,''));
 await db.query('COMMIT');report.databaseConfigured=true;
 const nextCors=cors.filter(rule=>rule.ID!=='DigitalResumeDirectUploads');nextCors.push({ID:'DigitalResumeDirectUploads',AllowedOrigins:['https://digital-resume-bice.vercel.app','http://localhost:5174','http://localhost:5181'],AllowedMethods:['GET','HEAD','PUT'],AllowedHeaders:['content-type','x-amz-checksum-sha256','if-none-match','range'],ExposeHeaders:['ETag','Content-Length','Content-Range','Accept-Ranges'],MaxAgeSeconds:3600});
 await s3.send(new PutBucketCorsCommand({Bucket,CORSConfiguration:{CORSRules:nextCors}}));report.corsConfigured=true;
 const nextRules=rules.filter(rule=>rule.ID!=='DigitalResumeDirectUploadStaging');nextRules.push({ID:'DigitalResumeDirectUploadStaging',Status:'Enabled',Filter:{Prefix:'career-identity-submissions/_direct-uploads/'},Expiration:{Days:1},AbortIncompleteMultipartUpload:{DaysAfterInitiation:1}});
 await s3.send(new PutBucketLifecycleConfigurationCommand({Bucket,LifecycleConfiguration:{Rules:nextRules}}));report.stagingExpirationConfigured=true;
 report.existingObjectsChanged=0;console.log(JSON.stringify(report));
}catch(error:any){await db.query('ROLLBACK').catch(()=>{});report.code=error.code??error.name;console.log(JSON.stringify(report));process.exitCode=1;}finally{writeFileSync(new URL('configuration-result.json',dir),JSON.stringify(report),{mode:0o600});await db.end();s3.destroy();}
