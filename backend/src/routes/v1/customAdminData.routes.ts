import multer from 'multer';
import {Router} from 'express';
import {z} from 'zod';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';
import type {CustomAuthService} from '../../services/auth/customAuth.service.js';
import type {AdminDataService} from '../../services/admin/adminData.service.js';
import {AppError,ValidationError} from '../../types/errors.js';
export function createCustomAdminDataRouter(getService:()=>AdminDataService,getAuth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(getAuth,options));router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const target=z.object({email:z.string().trim().email().max(254).optional(),userId:z.string().uuid().optional()}).strict();
 router.patch('/tier',asyncHandler(async(req,res)=>{
  const parsed=target.extend({toTier:z.enum(['digital_resume','career_identity']),reason:z.string().max(4000).optional()}).refine(v=>v.email||v.userId).safeParse(req.body);if(!parsed.success)throw new ValidationError(parsed.error.flatten());
  res.json({data:await getService().switchTier(readAuthCookie(req,options.secureCookies),parsed.data)});
 }));
 router.get('/tier-logs',asyncHandler(async(req,res)=>{const parsed=target.safeParse(req.query);if(!parsed.success)throw new ValidationError(parsed.error.flatten());res.json({data:await getService().tierLogs(readAuthCookie(req,options.secureCookies),parsed.data)});}));
 router.get('/usage',asyncHandler(async(req,res)=>{res.json({data:await getService().usage(readAuthCookie(req,options.secureCookies))});}));
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024+1,files:1,fields:0}}).single('file');
 router.post('/customers/:email/resume',(req,res,next)=>upload(req,res,error=>{if(error instanceof multer.MulterError){next(new AppError(error.code==='LIMIT_FILE_SIZE'?413:400,'RESUME_UPLOAD_INVALID','Invalid PDF upload.'));return;}next(error);}),asyncHandler(async(req,res)=>{
  const email=z.string().trim().email().max(254).safeParse(req.params.email);if(!email.success||!req.file)throw new ValidationError({message:'Choose a customer and PDF file.'});
  res.status(201).json({data:await getService().replaceResume(readAuthCookie(req,options.secureCookies),email.data,{buffer:req.file.buffer,name:req.file.originalname,mimeType:req.file.mimetype})});
 }));
 router.post('/customers/:email/refresh',asyncHandler(async(req,res)=>{const parsed=z.string().trim().email().max(254).safeParse(req.params.email);if(!parsed.success)throw new ValidationError(parsed.error.flatten());if(Object.keys(req.body??{}).length)throw new ValidationError({message:'Only the customer email is accepted'});res.json({data:await getService().refresh(readAuthCookie(req,options.secureCookies),parsed.data)});}));
 return router;
}
