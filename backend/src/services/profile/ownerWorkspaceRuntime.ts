import { environment } from '../../config/environment.js';
import { getCustomAuthDatabase } from '../auth/authRuntime.js';
import { storageService } from '../storage/storage.service.js';
import { OwnerWorkspaceService } from './ownerWorkspace.service.js';
export function getOwnerWorkspaceService(){return new OwnerWorkspaceService(getCustomAuthDatabase(),{
    resolveVideo(path,isCrm){return storageService.resolvePublicUrl(path,storageService.getRecordingBucket(isCrm));},
    async lookupExternal(emails){
        const asset=(value:unknown)=>{if(typeof value!=='string')return null;try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?value:null;}catch{return null;}};
        for(const email of emails){
            try{
                const url=new URL('/api/user-details',environment.crmBaseUrl);url.searchParams.set('email',email);
                const response=await fetch(url,{signal:AbortSignal.timeout(4000)});if(!response.ok)continue;
                const payload=await response.json() as any;const item=Array.isArray(payload)?payload[0]:payload;if(!item)continue;
                const rawPortfolio=asset(item?.data?.portfolio?.link??item?.portfolio?.link);
                const hostname=rawPortfolio?new URL(rawPortfolio).hostname:'';
                const name=item?.data?.name??item?.name;
                return {email,resumeUrl:asset(item?.data?.resume?.pdf_path?.[0]??item?.resume?.pdf_path?.[0]),
                    portfolioUrl:hostname==='vercel.app'||hostname.endsWith('.vercel.app')?rawPortfolio:null,name:typeof name==='string'?name.slice(0,500):null};
            }catch{/* Match existing optional CRM fallback without failing the local workspace. */}
        }
        return null;
    },
});}
