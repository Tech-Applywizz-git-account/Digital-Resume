/** Read-only audit of known reference fields using the production Storage/API credential. */
import {readFileSync,writeFileSync} from 'node:fs';
import {parse} from 'dotenv';
import {planStorageValue} from './verifiedStorageReferences.js';
if(process.argv[2]!=='--audit')throw Error('Explicit --audit required');
const root=new URL('../../../.migration-local/',import.meta.url),storage=new URL('storage-migration/',root);
const cfg=parse(readFileSync(new URL('aws-migration.env',root)));
const origin=new URL(cfg.SOURCE_SUPABASE_URL);
if(origin.origin!=='https://qzzbvgdcnkmjargleluy.supabase.co'||!cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY)throw Error('Unexpected source');
const manifest=JSON.parse(readFileSync(new URL('live-source-manifest.json',storage),'utf8'));
const ledger=JSON.parse(readFileSync(new URL('copy-ledger.json',storage),'utf8')).objects;
const verified=new Set<string>(manifest.filter((x:any)=>ledger[x.destinationKey]?.status==='verified'&&ledger[x.destinationKey].fingerprint===JSON.stringify([x.bytes,x.sourceUpdatedAt])).map((x:any)=>x.destinationKey));
const fields=[['crm_job_requests','resume_url'],['crm_recordings','video_url'],['crm_resumes','resume_url'],['job_requests','resume_path'],['profiles','career_identity_data'],['recordings','storage_path'],['career_identity_submissions','resume_asset_ref'],['career_identity_submissions','video_asset_ref']];
const summaries=[];const unresolved=[];
for(const [table,field] of fields){
 let offset=0,matched=0,planned=0,issues=0;
 while(true){
  const url=new URL('/rest/v1/'+table,origin);url.searchParams.set('select','id,'+field);url.searchParams.set('order','id.asc');url.searchParams.set('offset',String(offset));url.searchParams.set('limit','500');url.searchParams.set(field,'not.is.null');
  const response=await fetch(url,{headers:{apikey:cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+cfg.SOURCE_SUPABASE_SERVICE_ROLE_KEY},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error(`${table}.${field}: HTTP ${response.status}`);
  const rows=await response.json();if(!Array.isArray(rows))throw Error('Invalid response');
  for(const row of rows){const plan=planStorageValue(row[field],verified);if(plan.changed||plan.issues.length)matched++;planned+=plan.changed;if(plan.issues.length){issues+=plan.issues.length;unresolved.push({table,field,id:row.id,value:row[field],issues:plan.issues});}}
  offset+=rows.length;if(rows.length<500)break;if(offset>100000)throw Error('Audit row limit');
 }
 summaries.push({table,field,rows:offset,matched,planned,issues});
}
const report={checkedAt:new Date().toISOString(),verifiedObjects:verified.size,fields:summaries,unresolved};
writeFileSync(new URL('live-reference-audit.json',storage),JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({fields:summaries,unresolvedRows:unresolved.length}));
