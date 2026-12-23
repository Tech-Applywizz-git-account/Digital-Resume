import {getCustomAuthDatabase} from '../auth/authRuntime.js';import {storageService} from '../storage/storage.service.js';import {environment} from '../../config/environment.js';import {PublicResumeService} from './publicResume.service.js';
export const getPublicResumeService=()=>new PublicResumeService(getCustomAuthDatabase(),{
 resolveAsset:(path,bucket)=>storageService.resolvePublicUrl(path,bucket),
 async lookupExternal(emails){for(const email of emails){try{
  const url=new URL('/api/user-details',environment.crmBaseUrl);url.searchParams.set('email',email);const response=await fetch(url,{signal:AbortSignal.timeout(4000)});if(!response.ok)continue;const json=await response.json() as any;const item=Array.isArray(json)?json[0]:json;if(!item)continue;
  const resumeUrl=item?.data?.resume?.pdf_path?.[0]??item?.resume?.pdf_path?.[0]??null;const portfolioUrl=item?.data?.portfolio?.link??item?.portfolio?.link??null;
  const name=item?.data?.full_name??item?.full_name??item?.data?.name??item?.name??item?.first_name??null;
  if(resumeUrl||portfolioUrl)return {email,resumeUrl,portfolioUrl,name:typeof name==='string'?name.slice(0,500):null};
 }catch{/* Preserve optional CRM fallback. */}}return null;},
});
