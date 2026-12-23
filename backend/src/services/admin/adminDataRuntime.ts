import {storageService} from '../storage/storage.service.js';
import {environment} from '../../config/environment.js';
import {getCustomAuthDatabase} from '../auth/authRuntime.js';
import {AdminDataService} from './adminData.service.js';
export function getAdminDataService(){return new AdminDataService(getCustomAuthDatabase(),async email=>{
 const url=new URL('/api/user-details',environment.crmBaseUrl);url.searchParams.set('email',email);
 const response=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!response.ok)return {resume:null,portfolio:null};
 const json=await response.json() as any;const data=Array.isArray(json)?json[0]:json;
 const resume=data?.data?.resume?.pdf_path?.[0]||data?.resume?.pdf_path?.[0];const portfolio=data?.data?.portfolio?.link||data?.portfolio?.link;
 return {resume:typeof resume==='string'?resume:null,portfolio:typeof portfolio==='string'?portfolio:null};
},storageService);}
