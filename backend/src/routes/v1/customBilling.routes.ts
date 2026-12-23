import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { OwnerBillingService } from '../../services/profile/ownerBilling.service.js';
export function createCustomBillingRouter(service:()=>OwnerBillingService,auth:()=>CustomAuthService,options:AuthHttpOptions){
    const router=Router();
    router.use(createCustomSessionMiddleware(auth,options));
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    router.get('/',asyncHandler(async(req,res)=>res.json({data:await service().getBilling(readAuthCookie(req,options.secureCookies))})));
    return router;
}
