import { authenticatedFetch } from './appAuth';
import { apiUrl } from '../lib/apiBase';
export interface OwnerPayment {id:string;amount:number;currency:string;created_at:string;finished_at:string|null;status:string;transaction_id:string|null;paypal_order_id:string|null;payment_mode:string|null}
export interface OwnerBilling {credits:number;usageCount:number;payments:OwnerPayment[]}
export async function getOwnerBilling():Promise<OwnerBilling>{
  const response=await authenticatedFetch(apiUrl('/api/v1/billing'));const body=await response.json().catch(()=>null);
  if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Unable to load billing.');return body.data;
}
