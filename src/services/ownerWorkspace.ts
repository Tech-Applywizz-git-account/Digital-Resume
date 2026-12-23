import { authenticatedFetch } from './appAuth';
import { apiUrl } from '../lib/apiBase';
export interface OwnerPlan{
  ownerId:string;
  credits:number;
  active:boolean;
  tier:'digital_resume'|'career_identity'|null;
  userInfo:{isCRMUser:boolean;email:string|null;company_application_email:string|null};
}
export interface OwnerWorkspace extends OwnerPlan{
  careercasts:any[];
  portfolioSettingsUrl:string|null;
  externalResumeUrl:string|null;
}
async function read<T>(path:string):Promise<T>{
  const response=await authenticatedFetch(apiUrl(path));const body=await response.json().catch(()=>null);
  if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Unable to load your account data.');return body.data;
}
export const getOwnerPlan=()=>read<OwnerPlan>('/api/v1/workspace/plan');
export const getOwnerWorkspace=()=>read<OwnerWorkspace>('/api/v1/workspace');

export interface OwnerAnalytics{ownerId:string;title:string;titles:Record<string,string>;sessions:any[];events:any[]}
export const getOwnerAnalytics=(resumeId:string,range:string)=>read<OwnerAnalytics>(`/api/v1/workspace/analytics?resumeId=${encodeURIComponent(resumeId)}&range=${encodeURIComponent(range)}`);
