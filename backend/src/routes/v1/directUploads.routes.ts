import {Router} from 'express';
import {z} from 'zod';
import {createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import type {CustomAuthService} from '../../services/auth/customAuth.service.js';
import type {DirectUploadsService} from '../../services/storage/directUploads.service.js';
import {ValidationError} from '../../types/errors.js';
export function createDirectUploadsRouter(service:()=>DirectUploadsService,auth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(auth,options));router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.post('/authorize',asyncHandler(async(req,res)=>res.status(201).json({data:await service().authorize(readAuthCookie(req,options.secureCookies),req.body)})));
 router.post('/finalize',asyncHandler(async(req,res)=>{const input=z.object({uploadId:z.string().uuid()}).strict().safeParse(req.body);if(!input.success)throw new ValidationError(input.error.flatten());res.status(201).json({data:await service().finalize(readAuthCookie(req,options.secureCookies),input.data.uploadId)});}));
 return router;
}
