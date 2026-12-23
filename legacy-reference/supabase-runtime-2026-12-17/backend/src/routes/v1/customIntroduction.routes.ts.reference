import {Router} from 'express';import {z} from 'zod';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';
import type {CustomAuthService} from '../../services/auth/customAuth.service.js';
import type {IntroductionService} from '../../services/ai/introduction.service.js';
import {ValidationError} from '../../types/errors.js';
export function createCustomIntroductionRouter(service:()=>IntroductionService,auth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(auth,options));router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.post('/',asyncHandler(async(req,res)=>{
  const input=z.object({prompt:z.string().min(1).max(100000),taskType:z.enum(['generate_introduction','rerecording']).default('generate_introduction')}).strict().safeParse(req.body);
  if(!input.success)throw new ValidationError(input.error.flatten());res.json({data:await service().generate(readAuthCookie(req,options.secureCookies),input.data)});
 }));return router;
}
