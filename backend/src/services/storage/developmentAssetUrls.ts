const publicBuckets=new Set(['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards']);
/** Translate an explicitly configured stable asset origin for local testing; never edits DB values. */
export function developmentAssetUrl(value:string,sourceBase:string,targetBase:string):string{
 if(!sourceBase||!targetBase)return value;
 try{
  const source=new URL(sourceBase),target=new URL(targetBase),url=new URL(value);
  if([source,target,url].some(item=>!['http:','https:'].includes(item.protocol)||item.username||item.password||item.search||item.hash))return value;
  const prefix=source.pathname.replace(/\/$/,'')+'/';
  if(url.origin!==source.origin||!url.pathname.startsWith(prefix))return value;
  const parts=url.pathname.slice(prefix.length).split('/').map(decodeURIComponent);
  if(!publicBuckets.has(parts[0])||parts.length<2||parts.some(part=>!part||part==='.'||part==='..'||/[\\/\u0000-\u001f\u007f]/.test(part)))return value;
  return target.toString().replace(/\/$/,'')+'/'+parts.map(encodeURIComponent).join('/');
 }catch{return value;}
}
export function developmentAssetValues(value:unknown,sourceBase:string,targetBase:string):unknown{
 if(typeof value==='string')return developmentAssetUrl(value,sourceBase,targetBase);
 if(Array.isArray(value))return value.map(item=>developmentAssetValues(item,sourceBase,targetBase));
 if(value&&Object.getPrototypeOf(value)===Object.prototype)return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,developmentAssetValues(item,sourceBase,targetBase)]));
 return value;
}
