/** Read-only Supabase Storage API inventory. Never uses Supabase SDK or writes source/target. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {parse} from 'dotenv';
if(process.argv[2]!=='--inventory')throw Error('Explicit --inventory required');
const root=new URL('../../../.migration-local/',import.meta.url),cfg=parse(readFileSync(new URL('aws-migration.env',root)));const source=new URL(cfg.SOURCE_SUPABASE_URL);
if(source.origin!=='https://qzzbvgdcnkmjargleluy.supabase.co'||source.pathname!=='/'||source.search||!cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY)throw Error('Expected production source origin and key');
if(cfg.S3_BUCKET!=='digitalresume-s3'||cfg.S3_REGION!=='us-east-2')throw Error('Expected destination');
const allowed=['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards','career-identity-submissions'];const directory=new URL('storage-migration/',root);mkdirSync(directory,{recursive:true,mode:0o700});
let requests=0;async function api(path:string,body?:unknown){if(++requests>30000)throw Error('INVENTORY_REQUEST_LIMIT');const r=await fetch(new URL('/storage/v1/'+path,source),{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{apikey:cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});if(!r.ok)throw Error('SOURCE_HTTP_'+r.status);return r.json();}
const started=new Date().toISOString();const objects:any[]=[];const summary:any={started,complete:false,sourceProject:'qzzbvgdcnkmjargleluy',destination:'digitalresume-s3',buckets:[]};
try{
 const buckets=await api('bucket');if(!Array.isArray(buckets))throw Error('INVALID_BUCKET_RESPONSE');const unknown=buckets.filter((b:any)=>!allowed.includes(b.id));if(unknown.length)throw Error('UNREVIEWED_SOURCE_BUCKETS');
 for(const bucket of buckets){
  const queue=[''];const visited=new Set<string>();const keys=new Set<string>();let totalBytes=0,processed=0,lastLog=Date.now();
  while(queue.length){const batch=queue.splice(0,6);await Promise.all(batch.map(async prefix=>{
   if(visited.has(prefix))throw Error('DUPLICATE_FOLDER');visited.add(prefix);
   for(let offset=0;;offset+=1000){const rows=await api('object/list/'+encodeURIComponent(bucket.id),{prefix,limit:1000,offset,sortBy:{column:'name',order:'asc'}});if(!Array.isArray(rows))throw Error('INVALID_LIST_RESPONSE');
    for(const item of rows){if(typeof item.name!=='string'||!item.name||item.name.includes('/')||item.name==='.'||item.name==='..')throw Error('INVALID_OBJECT_NAME');const key=prefix?prefix+'/'+item.name:item.name;
     if(item.id==null&&item.metadata==null){queue.push(key);continue;}
     if(keys.has(key))throw Error('DUPLICATE_OBJECT');keys.add(key);const bytes=item.metadata?.size??null;if(typeof bytes==='number')totalBytes+=bytes;
     objects.push({sourceBucket:bucket.id,sourceKey:key,destinationBucket:cfg.S3_BUCKET,destinationKey:bucket.id+'/'+key,bytes,contentType:item.metadata?.mimetype??null,sourceUpdatedAt:item.updated_at??null});
    }if(rows.length<1000)break;
   }processed++;
  }));if(Date.now()-lastLog>15000){console.log(JSON.stringify({progress:true,bucket:bucket.id,foldersProcessed:processed,objectsFound:keys.size}));lastLog=Date.now();}}
  summary.buckets.push({bucket:bucket.id,public:bucket.public,objects:keys.size,bytes:totalBytes});console.log(JSON.stringify({bucketComplete:bucket.id,objects:keys.size,bytes:totalBytes}));
 }
 summary.complete=true;summary.objects=objects.length;summary.requests=requests;summary.finished=new Date().toISOString();
 writeFileSync(new URL('live-source-manifest.json',directory),JSON.stringify(objects,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(summary));
}catch(error:any){summary.error=error.message;summary.partialObjects=objects.length;console.log(JSON.stringify(summary));process.exitCode=1;}
finally{writeFileSync(new URL('live-source-summary.json',directory),JSON.stringify(summary,null,2)+'\n',{mode:0o600});}
