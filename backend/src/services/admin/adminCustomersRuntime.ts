import { environment } from '../../config/environment.js';
import { getCustomAuthDatabase,getAuthMailer } from '../auth/authRuntime.js';
import { AdminCustomersService } from './adminCustomers.service.js';
export function getAdminCustomersService(){
    const mailer=getAuthMailer();
    return new AdminCustomersService(getCustomAuthDatabase(),{
        async lookupName(email){
            const url=new URL('/api/user-details',environment.crmBaseUrl);url.searchParams.set('email',email);
            const response=await fetch(url,{signal:AbortSignal.timeout(5000)});
            if(!response.ok)return null;
            const payload=await response.json() as any;const data=Array.isArray(payload)?payload[0]:payload;
            const name=data?.data?.name??data?.name;
            return typeof name==='string'?name:null;
        },
        ...(mailer?{sendAccessEmail:mailer.sendAccessEmail}:{}),
    });
}
