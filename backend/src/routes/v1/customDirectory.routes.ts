import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { OwnerDirectoryService } from '../../services/profile/ownerDirectory.service.js';
import { ValidationError } from '../../types/errors.js';
export function createCustomDirectoryRouter(service:()=>OwnerDirectoryService,auth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(auth,options));
 router.get('/',asyncHandler(async(req,res)=>{
  const company=req.query.company;if(company!==undefined&&typeof company!=='string')throw new ValidationError({message:'Invalid company.'});
  res.set('Cache-Control','no-store').json({data:await service().read(readAuthCookie(req,options.secureCookies),company as string|undefined)});
 }));return router;
}
