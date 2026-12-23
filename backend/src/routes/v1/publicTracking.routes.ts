import {Router} from 'express';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {isAllowedAuthOrigin} from '../../middleware/customSession.js';
import {ForbiddenError} from '../../types/errors.js';
import type {PublicTrackingService} from '../../services/analytics/publicTracking.service.js';
export function createPublicTrackingRouter(service:()=>PublicTrackingService,origins:string[]){
 const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.post('/',asyncHandler(async(req,res)=>{
  if(req.headers.origin&&!isAllowedAuthOrigin(req.headers.origin,origins))throw new ForbiddenError('Unrecognized application origin.');
  res.json(await service().track(req.body,{ip:req.ip??'unknown',userAgent:req.get('user-agent')??''}));
 }));return router;
}
