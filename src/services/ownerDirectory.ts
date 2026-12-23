import { authenticatedFetch } from './appAuth';
import { apiUrl } from '../lib/apiBase';
export async function getOwnerDirectory(company?:string):Promise<Array<{companyName:string;email:string}>>{
 const response=await authenticatedFetch(apiUrl('/api/v1/directory/hr'+(company?'?company='+encodeURIComponent(company):'')));const body=await response.json().catch(()=>null);
 if(!response.ok||!Array.isArray(body?.data))throw new Error(body?.error?.message||'Unable to load HR contacts.');return body.data;
}
