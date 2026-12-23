import {createHash,randomUUID} from 'node:crypto';
import type {AuthSql} from '../../repositories/auth.repository.js';
import {readOwner,readOwnerCrm,safeOwnerEmails,type OwnerIdentity} from '../../repositories/ownerAccess.js';
import {withAuthSession} from '../../config/authQueryContext.js';
import {AppError,ConflictError,NotFoundError,ValidationError} from '../../types/errors.js';
import {logger} from '../../logger/index.js';
// Matches both existing recording buckets (read-only dev catalog audit).
export const MAX_RECORDING_BYTES=50*1024*1024;
interface Storage{
 uploadFile(bucket:string,path:string,file:Buffer,type:string):Promise<string|null>;
 removeFile(bucket:string,path:string):Promise<void>;
 resolvePublicUrl(path:string,bucket:string):string|null;
}
interface Job{id:string;user_id:string|null;email:string|null;crm:boolean}
interface Recording{id:string;ref:string|null;user_id?:string|null;email:string|null;duration:number|null;size:string|number|null}
interface Input{jobRequestId:string;requestId:string;expectedRef:string|null;fileBuffer:Buffer;mimeType:string;durationSeconds:number}
export class RecordingWriteService{
 constructor(private readonly database:AuthSql,private readonly storage:Storage){}
 private id(value:string){const id=typeof value==='string'?value.trim().toLowerCase():'';if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))throw new ValidationError({message:'Provide a valid recording request ID.'});return id;}
 private async run<T>(token:string,work:(sql:AuthSql,owner:OwnerIdentity)=>Promise<T>){
  try{return await withAuthSession(this.database,token,async sql=>work(sql,await readOwner(sql)));}
  catch(error){const code=(error as {code?:string;detail?:string}).code;
   if(code==='P0001'&&(error as {detail?:string}).detail==='RECORDING_CREDITS_REQUIRED')throw new ConflictError('No recording credits remain.');
   if(['42883','42P01','42703','23503'].includes(code??''))throw new AppError(503,'RECORDING_SETUP_REQUIRED','Complete the recording database cutover before using this operation.');throw error;
  }
 }
 private async state(sql:AuthSql,owner:OwnerIdentity,id:string,lock=false){
  const suffix=lock?' FOR UPDATE':'';
  const crmRows=(await sql.query<Omit<Job,'crm'>>(`SELECT id,user_id,email FROM public.crm_job_requests WHERE id=$1${suffix}`,[id])).rows;
  const rows=(await sql.query<Omit<Job,'crm'>>(`SELECT id,user_id,email FROM public.job_requests WHERE id=$1${suffix}`,[id])).rows;
  if(crmRows.length+rows.length>1)throw new ConflictError('Ambiguous resume ID; review the records.');
  const job:Job|undefined=crmRows[0]?{...crmRows[0],crm:true}:rows[0]?{...rows[0],crm:false}:undefined;
  const crm=await readOwnerCrm(sql,owner.id);
  const safe=crm?await safeOwnerEmails(sql,owner,[crm.email,crm.company_application_email]):[];
  if(!job||!(job.user_id===owner.id||(job.crm&&job.user_id===null&&job.email&&safe.includes(job.email.trim().toLowerCase()))))throw new NotFoundError('Resume');
  if(job.crm&&(!crm||!safe.includes(crm.email.trim().toLowerCase())))throw new ConflictError('The CRM account link needs review.');
  const recordings=(await sql.query<Recording>(job.crm?`SELECT id,video_url AS ref,user_id,email,duration,file_size AS size FROM public.crm_recordings WHERE job_request_id=$1${suffix}`:`SELECT id,storage_path AS ref,email,duration_seconds AS duration,size_bytes AS size FROM public.recordings WHERE job_request_id=$1${suffix}`,[id])).rows;
  if(recordings.length>1)throw new ConflictError('Multiple recordings reference this resume; review them before replacing.');
  const recording=recordings[0]??null;
  if(recording&&job.crm&&((recording.user_id!==null&&recording.user_id!==owner.id)||(recording.user_id===null&&(!recording.email||!safe.includes(recording.email.trim().toLowerCase())))))throw new ConflictError('Recording ownership is inconsistent.');
  const balance=job.crm?crm?.credits_remaining:(await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.profiles WHERE id=$1',[owner.id])).rows[0]?.credits_remaining;
  return {job,recording,credits:balance??0,folder:job.crm?crm!.email:owner.id,ownerId:owner.id};
 }
 async getContext(token:string,jobId:string){const id=this.id(jobId);return this.run(token,async(sql,owner)=>{const state=await this.state(sql,owner,id);return {ownerId:owner.id,jobId:id,recordingRef:state.recording?.ref??null,recordingId:state.recording?.id??null,credits:state.credits,isCRMUser:state.job.crm};});}
 private async ready(sql:AuthSql,crm:boolean){
  const result=await sql.query<{ready:boolean}>(`SELECT count(*)=1 AS ready FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
   WHERE t.tgrelid=$1::regclass AND NOT t.tgisinternal AND t.tgtype=7 AND t.tgenabled IN ('O','A')
    AND t.tgfoid='public.consume_credit_on_recording()'::regprocedure
    AND obj_description(p.oid,'pg_proc')='digital-resume:atomic-recording-credits:v1'`,[crm?'public.crm_recordings':'public.recordings']);
  if(!result.rows[0]?.ready)throw new AppError(503,'RECORDING_SETUP_REQUIRED','Apply the atomic recording credit cutover first.');
 }
 async uploadRecording(token:string,input:Input){
  const id=this.id(input.jobRequestId),request=this.id(input.requestId),file=input.fileBuffer;
  if(!Buffer.isBuffer(file)||file.length<5)throw new AppError(415,'RECORDING_INVALID','Choose a non-empty WebM video.');
  if(file.length>MAX_RECORDING_BYTES)throw new AppError(413,'RECORDING_TOO_LARGE','Your video exceeds 50 MB.');
  if(!/^video\/webm(?:;.*)?$/i.test(input.mimeType)||!file.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])))throw new AppError(415,'RECORDING_INVALID','Choose a WebM video.');
  if(!Number.isSafeInteger(input.durationSeconds)||input.durationSeconds<0||input.durationSeconds>86400||!(input.expectedRef===null||(typeof input.expectedRef==='string'&&input.expectedRef.length<=8192)))throw new ValidationError({message:'Provide a valid recording duration and previous reference.'});
  const digest=createHash('sha256').update(file).update(`:${input.durationSeconds}`).digest('hex');
  const prepared=await this.run(token,async(sql,owner)=>{const state=await this.state(sql,owner,id);await this.ready(sql,state.job.crm);return state;});
  const bucket=prepared.job.crm?'CRM_users_recordings':'recordings';
  // Stable identity for retries; each attempt uploads to a unique key so failed
  // concurrent retries can clean only their own file. The digest detects changed bodies.
  const prefix=`${prepared.folder.replace(/[\\/]/g,'_')}/${id}/${request}_${digest}_`;
  const matches=(recording:Recording|null)=>Boolean(recording?.ref?.startsWith(this.storage.resolvePublicUrl(prefix,bucket)??'\0')&&recording.duration===input.durationSeconds&&Number(recording.size)===file.length);
  const result=(state:typeof prepared)=>({jobRequestId:id,videoUrl:state.recording!.ref!,recordingId:state.recording!.id,credits:state.credits});
  if(matches(prepared.recording))return result(prepared);
  if((prepared.recording?.ref??null)!==input.expectedRef)throw new ConflictError('The recording changed. Reload before replacing it.');
  if(!prepared.recording&&prepared.credits<=0)throw new ConflictError('No recording credits remain.');
  const path=`${prefix}${randomUUID()}.webm`;let attempted=false,workCompleted=false;
  try{
   attempted=true;const uploaded=await this.storage.uploadFile(bucket,path,file,'video/webm');
   if(uploaded!==path)throw new AppError(502,'RECORDING_STORAGE_FAILED','The video upload could not be confirmed.');
   const videoUrl=this.storage.resolvePublicUrl(path,bucket);if(!videoUrl)throw new AppError(502,'RECORDING_STORAGE_FAILED','The video URL could not be resolved.');
   const saved=await this.run(token,async(sql,owner)=>{
    // Serialize recording writers per owner; locks follow profile -> CRM -> job.
    await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('recording-owner:'||$1,0))",[owner.id]);
    await sql.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[owner.id]);
    await sql.query('SELECT user_id FROM public.digital_resume_by_crm WHERE user_id=$1 FOR UPDATE',[owner.id]);
    const current=await this.state(sql,owner,id,true);await this.ready(sql,current.job.crm);
    if(current.job.crm!==prepared.job.crm||current.job.user_id!==prepared.job.user_id||current.job.email!==prepared.job.email||current.folder!==prepared.folder)throw new ConflictError('Resume ownership changed during upload.');
    if(matches(current.recording))return {data:result(current),used:false};
    if((current.recording?.ref??null)!==input.expectedRef||current.recording?.id!==prepared.recording?.id)throw new ConflictError('The recording changed during upload. Reload and retry.');
    if(!current.recording&&current.credits<=0)throw new ConflictError('No recording credits remain.');
    let recordingId=current.recording?.id??randomUUID();
    if(current.job.crm){
     if(current.recording)await sql.query(`UPDATE public.crm_recordings SET email=$2,user_id=$3,video_url=$4,duration=$5,file_size=$6,status='completed',updated_at=now() WHERE id=$1`,[recordingId,current.folder,owner.id,videoUrl,input.durationSeconds,file.length]);
     else await sql.query(`INSERT INTO public.crm_recordings(id,email,user_id,job_request_id,video_url,duration,file_size,status) VALUES($1,$2,$3,$4,$5,$6,$7,'completed')`,[recordingId,current.folder,owner.id,id,videoUrl,input.durationSeconds,file.length]);
    }else{
     if(current.recording)await sql.query('UPDATE public.recordings SET email=$2,storage_path=$3,duration_seconds=$4,size_bytes=$5 WHERE id=$1',[recordingId,owner.email,videoUrl,input.durationSeconds,file.length]);
     else await sql.query('INSERT INTO public.recordings(id,job_request_id,email,storage_path,duration_seconds,size_bytes) VALUES($1,$2,$3,$4,$5,$6)',[recordingId,id,owner.email,videoUrl,input.durationSeconds,file.length]);
    }
    await sql.query(`UPDATE public.${current.job.crm?'crm_job_requests':'job_requests'} SET ${current.job.crm?'application_status':'status'}='recorded',updated_at=now() WHERE id=$1`,[id]);
    const after=await this.state(sql,owner,id);workCompleted=true;return {data:result(after),used:true};
   });
   if(!saved.used){try{await this.storage.removeFile(bucket,path);}catch{logger.warn({jobRequestId:id},'Unused recording retry requires cleanup');}}
   return saved.data;
  }catch(error){
   if(workCompleted){logger.warn({jobRequestId:id},'Recording commit acknowledgement uncertain; reconcile before cleanup');throw new AppError(503,'RECORDING_COMMIT_UNCONFIRMED','The save could not be confirmed. Retry the same upload or reload the recording.');}
   if(attempted){try{await this.storage.removeFile(bucket,path);}catch{logger.warn({jobRequestId:id},'Unused recording upload requires cleanup');}}
   if(error instanceof AppError)throw error;throw new AppError(503,'RECORDING_WRITE_FAILED','The recording was not saved. Please retry.');
  }
 }
}
