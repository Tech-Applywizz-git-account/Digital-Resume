import {z} from 'zod';
import type {PublicSchedulingService} from '../../services/careerIdentity/publicScheduling.service.js';
import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,hasCustomAuthCookie,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { CustomCareerIdentityProfileService } from '../../services/careerIdentity/customProfile.service.js';
import { NotFoundError,ValidationError } from '../../types/errors.js';
type Service=()=>CustomCareerIdentityProfileService;
export function createPublicCareerIdentityRouter(service:Service,scheduling?:()=>PublicSchedulingService){
 const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 if(scheduling)router.post('/:castId/scheduled-calls',asyncHandler(async(req,res)=>{
  const input=z.object({hrEmail:z.string().email().max(254),meetingTime:z.string().max(50),meetingLink:z.string().max(8192)}).strict().safeParse(req.body);if(!input.success)throw new ValidationError(input.error.flatten());
  res.status(201).json({data:await scheduling().schedule(String(req.params.castId),input.data)});
 }));
 router.get('/:castId/assets/:kind',asyncHandler(async(req,res)=>{const url=await service().publicAsset(req.params.castId as string,req.params.kind as string);if(!url)throw new NotFoundError('Published Career Identity asset');res.redirect(302,url);}));
 router.get('/:castId',asyncHandler(async(req,res)=>{res.json({success:true,data:await service().publicProfile(req.params.castId as string)});}));return router;
}
export function createCustomCareerIdentityProfileRouter(service:Service,auth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use((req,res,next)=>{
  if(req.path.toLowerCase().replace(/\/+$/,'')!=='/profile'){next('router');return;}
  void createCustomSessionMiddleware(auth,options)(req,res,next);
 });
 router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.get('/profile',asyncHandler(async(req,res)=>{if(typeof req.query.resume_id!=='string'||!req.query.resume_id)throw new ValidationError({message:'resume_id is required'});res.json({success:true,data:await service().getProfile(readAuthCookie(req,options.secureCookies),req.query.resume_id)});}));
 router.patch('/profile',asyncHandler(async(req,res)=>{if(typeof req.body?.resume_id!=='string'||!req.body.resume_id)throw new ValidationError({message:'resume_id is required'});res.json({success:true,data:await service().updateProfile(readAuthCookie(req,options.secureCookies),req.body.resume_id,req.body)});}));return router;
}
