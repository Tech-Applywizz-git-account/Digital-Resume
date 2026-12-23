import {S3Client,PutObjectCommand,DeleteObjectCommand,GetObjectCommand,HeadObjectCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {AppError,ForbiddenError} from '../../types/errors.js';
import {developmentAssetUrl} from './developmentAssetUrls.js';
import {createHash} from 'node:crypto';
export const storageBuckets=['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards','career-identity-submissions']as const;
type LogicalBucket=typeof storageBuckets[number];
export interface S3StorageOptions{region:string;bucket:string;endpoint?:string;forcePathStyle?:boolean;assetBaseUrl:string;developmentSourceBaseUrl?:string;credentials?:{accessKeyId:string;secretAccessKey:string;sessionToken?:string};mapping?:Partial<Record<LogicalBucket,{bucket:string;prefix:string}>>;allowedSourceOrigins?:string[]}
/** Stable app references; raw object storage stays private, download signatures are generated on demand. */
export class S3StorageService{
 private readonly client:S3Client;private readonly base:URL;
 constructor(private readonly options:S3StorageOptions){
  this.base=new URL(options.assetBaseUrl);if(!['http:','https:'].includes(this.base.protocol)||this.base.username||this.base.password||this.base.search||this.base.hash)throw new AppError(503,'S3_CONFIG','Configure a valid asset base URL.');
  if(!options.region||!options.bucket)throw new AppError(503,'S3_CONFIG','Configure region and bucket.');
  const marker='__storage_probe__';const locations=storageBuckets.map(bucket=>({bucket,...this.target(bucket,marker)}));
  const privateLocation=locations.find(item=>item.bucket==='career-identity-submissions')!;const privatePrefix=privateLocation.Key.slice(0,-marker.length);
  for(const location of locations.filter(item=>item.bucket!=='career-identity-submissions')){const prefix=location.Key.slice(0,-marker.length);if(location.Bucket===privateLocation.Bucket&&(prefix.startsWith(privatePrefix)||privatePrefix.startsWith(prefix)))throw new AppError(503,'S3_CONFIG','Private and public storage prefixes must not overlap.');}
  this.client=new S3Client({region:options.region,...(options.endpoint?{endpoint:options.endpoint}:{}),forcePathStyle:options.forcePathStyle??false,...(options.credentials?{credentials:options.credentials}:{}),requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 }
 private target(bucket:string,path:string){
  if(!storageBuckets.includes(bucket as LogicalBucket))throw new AppError(422,'STORAGE_BUCKET','Unknown storage bucket.');
  if(!path||path.startsWith('/')||/[\\\u0000-\u001f\u007f]/.test(path)||path.split('/').some(part=>!part||part==='.'||part==='..'))throw new AppError(422,'STORAGE_KEY','Invalid storage key.');
  const mapped=this.options.mapping?.[bucket as LogicalBucket]??{bucket:this.options.bucket,prefix:bucket};
  if(!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(mapped.bucket)||mapped.bucket.includes('..'))throw new AppError(503,'S3_CONFIG','Invalid S3 bucket mapping.');
  const prefix=mapped.prefix.replace(/\/$/,'');if(prefix&&(prefix.startsWith('/')||prefix.split('/').some(part=>!part||part==='.'||part==='..')||/[\\\u0000-\u001f]/.test(prefix)))throw new AppError(503,'S3_CONFIG','Invalid S3 prefix mapping.');
  const key=prefix?`${prefix}/${path}`:path;if(Buffer.byteLength(key)>1024)throw new AppError(422,'STORAGE_KEY','Storage key exceeds S3 limits.');return {Bucket:mapped.bucket,Key:key};
 }
 private publicBucket(bucket:string){if(bucket==='career-identity-submissions')throw new ForbiddenError('Private assets require authorized signing.');}
 resolvePublicUrl(path:string|null|undefined,bucket:string):string|null{
  if(!path)return null;
  if(/^https?:\/\//i.test(path)){const url=new URL(path);if(url.username||url.password)throw new AppError(422,'STORAGE_URL','Invalid asset URL.');return developmentAssetUrl(path,this.options.developmentSourceBaseUrl??'',this.options.assetBaseUrl);}
  this.publicBucket(bucket);this.target(bucket,path);return `${this.base.toString().replace(/\/$/,'')}/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`;
 }
 async uploadFile(bucket:string,path:string,file:Buffer,contentType:string){
  const target=this.target(bucket,path);if(!file.length||!contentType||/[\r\n]/.test(contentType))throw new AppError(422,'STORAGE_UPLOAD','Provide a nonempty file and valid content type.');
  await this.client.send(new PutObjectCommand({...target,Body:file,ContentType:contentType,CacheControl:'private, max-age=0'}));return path;
 }
 async removeFile(bucket:string,path:string){await this.client.send(new DeleteObjectCommand(this.target(bucket,path)));}
 /** Authorization must supply a server-generated key after checking account/job ownership. */
 async authorizeDirectUpload(bucket:string,path:string,size:number,contentType:string,checksumSHA256:string){
  if(!Number.isSafeInteger(size)||size<1||size>50*1024*1024||!['application/pdf','video/webm'].includes(contentType)||!/^[A-Za-z0-9+/]{43}=$/.test(checksumSHA256))throw new AppError(422,'STORAGE_UPLOAD_METADATA','Invalid upload metadata.');
  const command=new PutObjectCommand({...this.target(bucket,path),ContentLength:size,ContentType:contentType,ChecksumSHA256:checksumSHA256,IfNoneMatch:'*'});
  return {url:await getSignedUrl(this.client,command,{expiresIn:60,unhoistableHeaders:new Set(['x-amz-checksum-sha256']),signableHeaders:new Set(['content-type'])}),headers:{'Content-Type':contentType,'x-amz-checksum-sha256':checksumSHA256,'If-None-Match':'*'}};
 }
 /** Read a bounded, verified snapshot before finalizing; never trust browser completion claims. */
 async readDirectUpload(bucket:string,path:string,size:number,contentType:string,checksumSHA256:string){
  if(!Number.isSafeInteger(size)||size<1||size>50*1024*1024||!/^[A-Za-z0-9+/]{43}=$/.test(checksumSHA256))throw new AppError(422,'STORAGE_UPLOAD_METADATA','Invalid upload metadata.');
  const object=await this.client.send(new GetObjectCommand(this.target(bucket,path)),{abortSignal:AbortSignal.timeout(60000)});
  const body=object.Body?.transformToWebStream();
  if(!body||object.ContentLength!==size||object.ContentType!==contentType){await body?.cancel();throw new AppError(422,'STORAGE_UPLOAD_MISMATCH','Uploaded file does not match the authorized upload.');}
  const chunks:Buffer[]=[];let received=0;
  const reader=body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;const bytes=Buffer.from(value);received+=bytes.length;if(received>size)throw new AppError(413,'STORAGE_UPLOAD_TOO_LARGE','Uploaded file exceeds its authorized size.');chunks.push(bytes);}}
  finally{await reader.cancel();reader.releaseLock();}
  const bytes=Buffer.concat(chunks);
  if(received!==size||createHash('sha256').update(bytes).digest('base64')!==checksumSHA256)throw new AppError(422,'STORAGE_UPLOAD_MISMATCH','Uploaded file failed verification.');
  return bytes;
 }
 async signedDownloadUrl(bucket:string,path:string,expires=300){
  const target=this.target(bucket,path);if(!Number.isSafeInteger(expires)||expires<1||expires>3600)throw new AppError(422,'STORAGE_EXPIRY','Invalid download expiry.');return getSignedUrl(this.client,new GetObjectCommand(target),{expiresIn:expires});
 }
 async publicDownloadUrl(bucket:string,path:string,head=false){this.publicBucket(bucket);return head?getSignedUrl(this.client,new HeadObjectCommand(this.target(bucket,path)),{expiresIn:300}):this.signedDownloadUrl(bucket,path);}
 requireSourceUrl(path:string){
  path=developmentAssetUrl(path,this.options.developmentSourceBaseUrl??'',this.options.assetBaseUrl);
  let parsed:URL;try{parsed=new URL(path);}catch{throw new AppError(422,'CI_ASSET_HOST','This file cannot be used.');}
  if(parsed.username||parsed.password||!['https:','http:'].includes(parsed.protocol))throw new AppError(422,'CI_ASSET_HOST','This file cannot be used.');
  const base=this.base.pathname.replace(/\/$/,'')+'/';
  if(parsed.origin===this.base.origin&&parsed.pathname.startsWith(base)&&!parsed.search&&!parsed.hash){
   const parts=parsed.pathname.slice(base.length).split('/').map(decodeURIComponent);const bucket=parts.shift()??'';this.publicBucket(bucket);this.target(bucket,parts.join('/'));return path;
  }
  if(parsed.origin!==this.base.origin&&!parsed.search&&!parsed.hash&&this.options.allowedSourceOrigins?.includes(parsed.origin))return path;
  throw new AppError(422,'CI_ASSET_HOST','This file cannot be used. Upload it again from Digital Resume.');
 }
 async assetUrl(path:string){return URL.canParse(path)?this.requireSourceUrl(path):this.signedDownloadUrl('career-identity-submissions',path,3600);}
 close(){this.client.destroy();}
}
