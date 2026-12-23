/** Explicit non-destructive source→S3 copy. Private resumable ledger, full-byte verification. */
import {readFileSync,writeFileSync,mkdirSync,createReadStream,createWriteStream,unlinkSync,existsSync} from 'node:fs';import {parse} from 'dotenv';import {randomUUID,createHash} from 'node:crypto';import {Readable,Transform} from 'node:stream';import {pipeline} from 'node:stream/promises';
import {S3Client,HeadObjectCommand,PutObjectCommand,GetObjectCommand} from '@aws-sdk/client-s3';
if(process.argv[2]!=='--copy')throw Error('Explicit --copy required');
const maxArg=process.argv.find(x=>x.startsWith('--limit='));const limit=maxArg?Number(maxArg.split('=')[1]):Infinity;if(!(limit>0))throw Error('Invalid limit');
const dir=new URL('../../../.migration-local/storage-migration/',import.meta.url);const cfg=parse(readFileSync(new URL('../aws-migration.env',dir)));const source=new URL(cfg.SOURCE_SUPABASE_URL);
if(source.origin!=='https://qzzbvgdcnkmjargleluy.supabase.co'||source.pathname!=='/'||!cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY||cfg.S3_BUCKET!=='digitalresume-s3'||cfg.S3_REGION!=='us-east-2')throw Error('Reviewed source/destination required');
const summary=JSON.parse(readFileSync(new URL('live-source-summary.json',dir),'utf8'));if(!summary.complete)throw Error('Complete inventory required');
const manifest=JSON.parse(readFileSync(new URL('live-source-manifest.json',dir),'utf8'));
const allowed=new Set(['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards','career-identity-submissions']);
for(const x of manifest)if(!allowed.has(x.sourceBucket)||typeof x.sourceKey!=='string'||x.sourceKey.split('/').some((p:string)=>!p||p==='.'||p==='..')||x.destinationBucket!==cfg.S3_BUCKET||x.destinationKey!==x.sourceBucket+'/'+x.sourceKey)throw Error('Invalid manifest entry');
const ledgerFile=new URL('copy-ledger.json',dir);const ledger:any=existsSync(ledgerFile)?JSON.parse(readFileSync(ledgerFile,'utf8')):{version:1,objects:{}};
const spool=new URL('spool/',dir);mkdirSync(spool,{recursive:true,mode:0o700});const stateFile=new URL('copy-progress.json',dir);
const s3=new S3Client({region:cfg.S3_REGION,credentials:{accessKeyId:cfg.S3_ACCESS_KEY_ID,secretAccessKey:cfg.S3_SECRET_ACCESS_KEY},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
const send=(command:any)=>s3.send(command,{abortSignal:AbortSignal.timeout(180000)}) as Promise<any>;
let verified=0,skipped=0,failures=0,bytes=0,lastPrint=0,processed=0;let stop=false;
const persist=()=>{writeFileSync(ledgerFile,JSON.stringify(ledger,null,2)+'\n',{mode:0o600});const p={running:!stop,total:manifest.length,processed,verifiedThisRun:verified,skippedThisRun:skipped,failedThisRun:failures,bytesVerifiedThisRun:bytes,verifiedLedgerObjects:Object.values(ledger.objects).filter((x:any)=>x.status==='verified').length,updated:new Date().toISOString()};writeFileSync(stateFile,JSON.stringify(p,null,2)+'\n',{mode:0o600});if(Date.now()-lastPrint>15000||stop){console.log(JSON.stringify(p));lastPrint=Date.now();}};
const hashBody=async(body:any)=>{const hash=createHash('sha256');let n=0;for await(const c of body){hash.update(c);n+=c.length;}return {sha256:hash.digest('hex'),bytes:n};};
async function one(x:any){const id=x.sourceBucket+'/'+x.sourceKey;const fingerprint=JSON.stringify([x.bytes,x.sourceUpdatedAt]);const prior=ledger.objects[id];
 // Ledger skips only previously verified copies from the same inventory version; final live reconciliation is separate.
 if(prior?.status==='verified'&&prior.fingerprint===fingerprint){skipped++;processed++;persist();return;}
 let temp:URL|undefined;
 try{
  const src=await fetch(new URL('/storage/v1/object/authenticated/'+encodeURIComponent(x.sourceBucket)+'/'+x.sourceKey.split('/').map(encodeURIComponent).join('/'),source),{headers:{apikey:cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY},redirect:'error',signal:AbortSignal.timeout(180000)});
  if(!src.ok){const failure=await src.json().catch(()=>({})) as any;if(String(failure.statusCode)==='404'||failure.error==='not_found')throw Error('SOURCE_OBJECT_NOT_FOUND');throw Error('SOURCE_HTTP_'+src.status);}if(!src.body)throw Error('SOURCE_BODY_MISSING');temp=new URL(randomUUID()+'.part',spool);const h=createHash('sha256');let size=0;
  await pipeline(Readable.fromWeb(src.body as any),new Transform({transform(chunk,_encoding,done){h.update(chunk);size+=chunk.length;done(null,chunk);}}),createWriteStream(temp,{mode:0o600,flags:'wx'}));
  if(typeof x.bytes==='number'&&size!==x.bytes)throw Error('SOURCE_SIZE_CHANGED');const digest=h.digest('hex');let head:any;
  try{head=await send(new HeadObjectCommand({Bucket:x.destinationBucket,Key:x.destinationKey}));}catch(e:any){if(![403,404].includes(e.$metadata?.httpStatusCode))throw e;}
  const identity=createHash('sha256').update(id).digest('hex');
  if(head){if(head.Metadata?.['migration-source']!==identity||head.Metadata?.['migration-sha256']!==digest)throw Error('DESTINATION_CONFLICT');}
  else await send(new PutObjectCommand({Bucket:x.destinationBucket,Key:x.destinationKey,Body:createReadStream(temp),ContentLength:size,ChecksumSHA256:Buffer.from(digest,'hex').toString('base64'),ContentType:x.contentType||src.headers.get('content-type')||'application/octet-stream',CacheControl:'private, max-age=0',IfNoneMatch:'*',Metadata:{'migration-source':identity,'migration-sha256':digest}}));
  const result=await send(new GetObjectCommand({Bucket:x.destinationBucket,Key:x.destinationKey}));const checked=await hashBody(result.Body);if(checked.sha256!==digest||checked.bytes!==size)throw Error('DESTINATION_CONTENT_MISMATCH');
  ledger.objects[id]={status:'verified',fingerprint,bytes:size,sha256:digest,verifiedAt:new Date().toISOString()};verified++;bytes+=size;
 }catch(e:any){failures++;ledger.objects[id]={status:'failed',fingerprint,code:e.Code??(e.name==='Error'?e.message:e.name),httpStatus:e.$metadata?.httpStatusCode};if(e.message==='DESTINATION_CONFLICT'||[401,403].includes(e.$metadata?.httpStatusCode)||String(e.message).startsWith('SOURCE_HTTP_'))stop=true;}
 finally{if(temp&&existsSync(temp))unlinkSync(temp);processed++;persist();}
}
process.once('SIGINT',()=>{stop=true;});process.once('SIGTERM',()=>{stop=true;});
try{let index=0;await Promise.all(Array.from({length:3},async()=>{while(!stop&&index<manifest.length&&index<limit){const item=manifest[index++];await one(item);}}));stop=true;persist();if(failures)process.exitCode=1;}finally{s3.destroy();}
