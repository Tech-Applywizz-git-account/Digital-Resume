/** Pure reference conversion. No database writes or object-copy claims. */
const buckets=new Set(['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards']);
export function rewriteStorageReference(value:string,sourceHosts:string[],assetBase:string):{value:string;changed:boolean;review?:string}{
 let source:URL;try{source=new URL(value);}catch{return {value,changed:false};}
 if(!sourceHosts.includes(source.hostname))return {value,changed:false};
 if(source.protocol!=='https:'||source.username||source.password)return {value,changed:false,review:'invalid_source_url'};
 const match=source.pathname.match(/^\/storage\/v1\/object\/(public|sign|authenticated)\/([^/]+)\/(.+)$/);
 if(!match)return {value,changed:false,review:'unsupported_storage_route'};
 let bucket:string,key:string;try{bucket=decodeURIComponent(match[2]);key=match[3].split('/').map(decodeURIComponent).join('/');}catch{return {value,changed:false,review:'invalid_encoding'};}
 if(!buckets.has(bucket))return {value,changed:false,review:'private_or_unknown_bucket'};
 if(!key||key.split('/').some(x=>!x||x==='.'||x==='..')||/[\\\u0000-\u001f\u007f]/.test(key))return {value,changed:false,review:'invalid_key'};
 const base=new URL(assetBase);if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('HTTPS asset base required');
 return {value:base.toString().replace(/\/$/,'')+'/'+bucket+'/'+key.split('/').map(encodeURIComponent).join('/'),changed:true};
}
export function rewriteStorageJson(value:unknown,sourceHosts:string[],assetBase:string):unknown{
 if(typeof value==='string')return rewriteStorageReference(value,sourceHosts,assetBase).value;
 if(Array.isArray(value))return value.map(item=>rewriteStorageJson(item,sourceHosts,assetBase));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewriteStorageJson(item,sourceHosts,assetBase)]));return value;
}
