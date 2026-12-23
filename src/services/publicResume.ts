import {apiUrl} from '../lib/apiBase';import {authenticatedFetch} from './appAuth';
export interface PublicResume{castId:string;jobTitle:string|null;email:string|null;appEmail:string|null;userId:string|null;candidateName:string|null;resumeUrl:string|null;videoUrl:string|null;portfolioUrl:string|null;tier:'digital_resume'|'career_identity'|null;fileName:string;isCrm:boolean}
export async function getPublicResume(id:string|null,email?:string|null,signal?:AbortSignal):Promise<PublicResume>{
 const path=id&&id!=='profile'&&id!=='api-resume'?`/api/v1/public/resumes/${encodeURIComponent(id)}`:`/api/v1/public/resumes/profile?email=${encodeURIComponent(email??'')}`;
 const response=await fetch(apiUrl(path),{signal,credentials:'omit'});const body=await response.json().catch(()=>null);if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Resume unavailable.');return body.data;
}
export async function saveOwnerPortfolio(id:string,url:string){
 const response=await authenticatedFetch(apiUrl(`/api/v1/resumes/${encodeURIComponent(id)}/portfolio`),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});const body=await response.json().catch(()=>null);
 if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Unable to save your portfolio.');return body.data as {url:string};
}
