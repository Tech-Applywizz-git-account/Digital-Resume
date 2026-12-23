import {environment} from '../../config/environment.js';
import {AppError} from '../../types/errors.js';
import {S3StorageService,storageBuckets,type S3StorageOptions} from './s3Storage.service.js';
let s3:S3StorageService|undefined;
function s3Storage(){
 if(!s3){
  let mapping:S3StorageOptions['mapping'];
  if(environment.s3BucketMapping){try{const parsed=JSON.parse(environment.s3BucketMapping);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();for(const [key,value]of Object.entries(parsed)){const item=value as any;if(!storageBuckets.includes(key as any)||!item||typeof item.bucket!=='string'||typeof item.prefix!=='string')throw new Error();}mapping=parsed;}catch{throw new AppError(503,'S3_CONFIG','Invalid S3 bucket mapping.');}}
  if(environment.nodeEnv==='production')for(const raw of [environment.s3AssetBaseUrl,environment.s3Endpoint].filter(Boolean)){if(!raw.startsWith('https://'))throw new AppError(503,'S3_CONFIG','Production storage endpoints require HTTPS.');}
  if(Boolean(environment.s3AccessKeyId)!==Boolean(environment.s3SecretAccessKey)||(environment.s3SessionToken&&!environment.s3AccessKeyId))throw new AppError(503,'S3_CONFIG','Provide both storage credential values or use the IAM provider chain.');
  const credentials=environment.s3AccessKeyId?{accessKeyId:environment.s3AccessKeyId,secretAccessKey:environment.s3SecretAccessKey,...(environment.s3SessionToken?{sessionToken:environment.s3SessionToken}:{})}:undefined;
  s3=new S3StorageService({region:environment.s3Region,bucket:environment.s3Bucket,endpoint:environment.s3Endpoint||undefined,forcePathStyle:environment.s3ForcePathStyle,assetBaseUrl:environment.s3AssetBaseUrl,developmentSourceBaseUrl:environment.nodeEnv==='development'?environment.s3AssetSourceBaseUrl:undefined,mapping,credentials,allowedSourceOrigins:environment.storageAllowedSourceOrigins.split(',').map(s=>s.trim()).filter(Boolean)});
 }return s3;
}
export class StorageService{
 resolvePublicUrl(path:string|null|undefined,bucket:string){return s3Storage().resolvePublicUrl(path,bucket);}
 getResumeBucket(isCrm:boolean){return isCrm?'CRM_users_resumes':'resumes';}
 getRecordingBucket(isCrm:boolean){return isCrm?'CRM_users_recordings':'recordings';}
 uploadFile(bucket:string,path:string,file:Buffer,contentType:string){return s3Storage().uploadFile(bucket,path,file,contentType);}
 removeFile(bucket:string,path:string){return s3Storage().removeFile(bucket,path);}
 authorizeDirectUpload(bucket:string,path:string,size:number,type:string,checksum:string){return s3Storage().authorizeDirectUpload(bucket,path,size,type,checksum);}
 readDirectUpload(bucket:string,path:string,size:number,type:string,checksum:string){return s3Storage().readDirectUpload(bucket,path,size,type,checksum);}
 signedDownloadUrl(bucket:string,path:string,expires=3600){return s3Storage().signedDownloadUrl(bucket,path,expires);}
 publicDownloadUrl(bucket:string,path:string,head=false){return s3Storage().publicDownloadUrl(bucket,path,head);}
 requireSourceUrl(path:string){return s3Storage().requireSourceUrl(path);}
 assetUrl(path:string){return s3Storage().assetUrl(path);}
}
export const storageService=new StorageService();
