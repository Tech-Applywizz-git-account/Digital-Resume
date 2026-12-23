import {Router} from 'express';import {asyncHandler} from '../../middleware/asyncHandler.js';import type {PublicResumeService} from '../../services/resume/publicResume.service.js';import {ValidationError} from '../../types/errors.js';
export function createPublicResumeRouter(service:()=>PublicResumeService){const router=Router();router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 router.get('/profile',asyncHandler(async(req,res)=>{if(typeof req.query.email!=='string')throw new ValidationError({message:'Provide a profile email.'});res.json({data:await service().resolveProfile(req.query.email)});}));
 router.get('/:id',asyncHandler(async(req,res)=>res.json({data:await service().resolve(String(req.params.id))})));return router;}
