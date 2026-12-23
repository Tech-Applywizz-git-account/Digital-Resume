import {Router} from 'express';import {z} from 'zod';import {asyncHandler} from '../../middleware/asyncHandler.js';import {ValidationError} from '../../types/errors.js';import type {PublicChatService} from '../../services/ai/publicChat.service.js';
export function createPublicChatRouter(service:()=>PublicChatService){const router=Router();router.post('/',asyncHandler(async(req,res)=>{
 const input=z.object({resumeId:z.string().min(1).max(100),profileEmail:z.string().email().max(254).optional(),resumeText:z.string().min(1).max(100000),question:z.string().min(1).max(10000),messages:z.array(z.object({role:z.enum(['user','assistant']),content:z.string().max(10000)}).strict()).max(100).default([]),recruiterMode:z.boolean().default(false)}).strict().safeParse(req.body);
 if(!input.success)throw new ValidationError(input.error.flatten());res.set('Cache-Control','no-store');res.json(await service().answer(input.data));
}));return router;}
