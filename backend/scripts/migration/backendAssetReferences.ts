export const vercelAssetBase='https://digital-resume-backend.vercel.app/api/v1/assets';
const sources=new Set(['https://digital-resume-5d10.onrender.com','http://localhost:4001']);
const buckets=new Set(['resumes','recordings','CRM_users_resumes','CRM_users_recordings','wallet-cards']);
/** Exact application asset origins only; external CRM/Supabase links remain unchanged. */
export function planBackendAssetValue(value:unknown,verified:ReadonlySet<string>){
 const issues:string[]=[];let changed=0;
 function visit(item:unknown):unknown{
  if(typeof item==='string'){
   let url:URL;try{url=new URL(item);}catch{return item;}
   if(!sources.has(url.origin)||!url.pathname.startsWith('/api/v1/assets/'))return item;
   if(item!==item.trim()||url.username||url.password||url.search||url.hash){issues.push('invalid_asset_url');return item;}
   let parts:string[];try{parts=url.pathname.slice('/api/v1/assets/'.length).split('/').map(decodeURIComponent);}catch{issues.push('invalid_encoding');return item;}
   if(!buckets.has(parts[0])||parts.length<2||parts.some(part=>!part||part==='.'||part==='..'||/[\\/\u0000-\u001f\u007f]/.test(part))){issues.push('private_or_invalid_asset_key');return item;}
   if(!verified.has(parts.join('/'))){issues.push('destination_not_verified');return item;}
   changed++;return vercelAssetBase+'/'+parts.map(encodeURIComponent).join('/');
  }
  if(Array.isArray(item))return item.map(visit);
  if(item&&typeof item==='object')return Object.fromEntries(Object.entries(item).map(([key,child])=>[key,visit(child)]));return item;
 }
 return {value:visit(value),changed,issues};
}
