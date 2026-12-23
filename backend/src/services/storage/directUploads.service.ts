import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {z} from 'zod';
import type {AuthSql} from '../../repositories/auth.repository.js';
import {withAuthSession} from '../../config/authQueryContext.js';
import {readOwner} from '../../repositories/ownerAccess.js';
import {ResumeWriteService} from '../resume/resumeWrite.service.js';
import {RecordingWriteService} from '../recording/recordingWrite.service.js';
import {AdminDataService} from '../admin/adminData.service.js';
import {AppError,ConflictError,NotFoundError,ValidationError} from '../../types/errors.js';
import {logger} from '../../logger/index.js';

const metadata=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('resume'),jobRequestId:z.string().uuid(),originalName:z.string().min(1).max(1000),replace:z.boolean().default(false)}).strict(),
 z.object({kind:z.literal('recording'),jobRequestId:z.string().uuid(),requestId:z.string().uuid(),expectedRef:z.string().max(8192).nullable(),durationSeconds:z.number().int().min(0).max(86400)}).strict(),
 z.object({kind:z.literal('admin_resume'),email:z.string().email().max(254),originalName:z.string().min(1).max(1000)}).strict(),
]);
export const directUploadInput=z.object({metadata,bytes:z.number().int().min(1).max(50*1024*1024),checksumSHA256:z.string().regex(/^[A-Za-z0-9+/]{43}=$/)}).strict();
type Metadata=z.infer<typeof metadata>;
export interface DirectUploadStorage {
 authorizeDirectUpload(bucket:string,path:string,bytes:number,type:string,checksum:string):Promise<{url:string;headers:Record<string,string>}>;
 readDirectUpload(bucket:string,path:string,bytes:number,type:string,checksum:string):Promise<Buffer>;
 uploadFile(bucket:string,path:string,bytes:Buffer,type:string):Promise<string|null>;
 removeFile(bucket:string,path:string):Promise<void>;
 resolvePublicUrl(path:string,bucket:string):string|null;
}
interface Intent{id:string;owner_id:string;metadata:Metadata;context:any;staging_key:string;bytes:number;content_type:string;checksum_sha256:string;expires_at:string|Date;result:any}
const bucket='career-identity-submissions';
export class DirectUploadsService {
 constructor(private readonly database:AuthSql,private readonly storage:DirectUploadStorage){}
 private admin(sql:AuthSql){return new AdminDataService(sql,async()=>({resume:null,portfolio:null}),this.storage);}
 private async context(sql:AuthSql,token:string,input:Metadata){
  if(input.kind==='admin_resume')return this.admin(sql).resumeUploadContext(token,input.email);
  if(input.kind==='resume')return new ResumeWriteService(sql,this.storage).uploadContext(token,input.jobRequestId);
  return new RecordingWriteService(sql,this.storage).getContext(token,input.jobRequestId);
 }
 async authorize(token:string,raw:unknown){
  const parsed=directUploadInput.safeParse(raw);if(!parsed.success)throw new ValidationError(parsed.error.flatten());
  const input=parsed.data,m=input.metadata;
  if(m.kind!=='recording'&&input.bytes>10*1024*1024)throw new AppError(413,'RESUME_TOO_LARGE','Your PDF exceeds 10 MB.');
  const id=randomUUID(),type=m.kind==='recording'?'video/webm':'application/pdf';
  const intent=await withAuthSession(this.database,token,async sql=>{
   const owner=await readOwner(sql);const context=await this.context(sql,token,m);
   if(m.kind==='recording'){
    const recording=context as Awaited<ReturnType<RecordingWriteService['getContext']>>;
    if(recording.recordingRef&&this.storage.resolvePublicUrl(recording.recordingRef,recording.isCRMUser?'CRM_users_recordings':'recordings')===m.expectedRef)m.expectedRef=recording.recordingRef;
    if(!recording.recordingRef&&recording.credits<=0)throw new ConflictError('No recording credits remain.');
    if(recording.recordingRef!==m.expectedRef&&!recording.recordingRef?.includes('/'+m.requestId+'_'))throw new ConflictError('The recording changed. Reload before uploading.');
   }
   await sql.query("SELECT pg_advisory_xact_lock(hashtextextended('direct-upload-owner:'||$1,0))",[owner.id]);
   const count=await sql.query<{n:string}>('SELECT count(*) AS n FROM public.direct_uploads WHERE owner_id=$1 AND result IS NULL AND expires_at>now()',[owner.id]);
   if(Number(count.rows[0].n)>=10)throw new AppError(429,'UPLOAD_LIMIT','Too many pending uploads. Please wait before trying again.');
   const key=`_direct-uploads/${owner.id}/${id}`;
   await sql.query("INSERT INTO public.direct_uploads(id,owner_id,kind,metadata,context,staging_key,bytes,content_type,checksum_sha256,expires_at) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9,now()+interval '15 minutes')",[id,owner.id,m.kind,JSON.stringify(m),JSON.stringify(context),key,input.bytes,type,input.checksumSHA256]);
   return {key};
  });
  const upload=await this.storage.authorizeDirectUpload(bucket,intent.key,input.bytes,type,input.checksumSHA256);
  return {uploadId:id,...upload};
 }
 async finalize(token:string,id:string){
  if(!z.string().uuid().safeParse(id).success)throw new ValidationError({message:'Provide a valid upload ID.'});
  let cleanup:string|undefined;
  const result=await withAuthSession(this.database,token,async sql=>{
   const owner=await readOwner(sql);
   const intent=(await sql.query<Intent>('SELECT * FROM public.direct_uploads WHERE id=$1 AND owner_id=$2 FOR UPDATE',[id,owner.id])).rows[0];
   if(!intent)throw new NotFoundError('Upload');
   const m=intent.metadata,context=await this.context(sql,token,m);
   if(intent.result)return intent.result;
   if(new Date(intent.expires_at).getTime()<=Date.now())throw new AppError(410,'UPLOAD_EXPIRED','Upload authorization expired. Please upload again.');
   if(m.kind!=='recording'&&!isDeepStrictEqual(context,intent.context))throw new ConflictError('Resume ownership or content changed. Reload before uploading.');
   const bytes=await this.storage.readDirectUpload(bucket,intent.staging_key,intent.bytes,intent.content_type,intent.checksum_sha256);
   let saved:unknown;
   if(m.kind==='recording')saved=await new RecordingWriteService(sql,this.storage).uploadRecording(token,{...m,fileBuffer:bytes,mimeType:intent.content_type});
   else if(m.kind==='resume')saved=await new ResumeWriteService(sql,this.storage).uploadResume(token,{...m,expectedRef:intent.context.expectedRef,fileBuffer:bytes,mimeType:intent.content_type});
   else saved=await this.admin(sql).replaceResume(token,m.email,{buffer:bytes,name:m.originalName,mimeType:intent.content_type,expected:{userId:intent.context.target.user_id,email:intent.context.target.email,jobId:intent.context.job?.id??null,resumeUrl:intent.context.job?.resume_url??null}});
   await sql.query('UPDATE public.direct_uploads SET result=$2::jsonb,completed_at=now() WHERE id=$1',[id,JSON.stringify(saved)]);
   cleanup=intent.staging_key;return saved;
  });
  // Only remove staging after the DB transaction commits. Lost commit acknowledgements remain retryable.
  if(cleanup)try{await this.storage.removeFile(bucket,cleanup);}catch{logger.warn({uploadId:id},'Completed upload staging object requires cleanup');}
  return result;
 }
}
