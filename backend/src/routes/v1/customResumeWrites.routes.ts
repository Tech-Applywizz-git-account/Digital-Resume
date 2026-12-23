import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,hasCustomAuthCookie,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import { MAX_RESUME_BYTES,type ResumeWriteService } from '../../services/resume/resumeWrite.service.js';
import { AppError,ValidationError } from '../../types/errors.js';
export function createCustomResumeWritesRouter(service:()=>ResumeWriteService,auth:()=>CustomAuthService,options:AuthHttpOptions){
    const router=Router();
    router.use((req,res,next)=>{
        const path=req.path.toLowerCase().replace(/\/+$/,'');
        const managed=path==='/create-job-request'||path==='/upload'||/^\/[^/]+\/(description|script|portfolio)$/.test(path);
        if(!managed){next('router');return;}
        void createCustomSessionMiddleware(auth,options)(req,res,next);
    });
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    const token=(req:Parameters<typeof readAuthCookie>[0])=>readAuthCookie(req,options.secureCookies);
    router.post('/create-job-request',asyncHandler(async(req,res)=>{
        const input=z.object({jobTitle:z.string().min(1).max(2000),jobDescription:z.string().max(100000),requestId:z.string().uuid().optional()}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        res.status(201).json({success:true,data:await service().createJobRequest(token(req),input.data)});
    }));
    const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_RESUME_BYTES+1,files:1,fields:3}}).single('file');
    router.post('/upload',(req,res,next)=>upload(req,res,error=>{
        if(error instanceof multer.MulterError){next(new AppError(error.code==='LIMIT_FILE_SIZE'?413:400,'RESUME_UPLOAD_INVALID',error.code==='LIMIT_FILE_SIZE'?'Your PDF exceeds 10 MB.':'Invalid resume upload.'));return;}
        next(error);
    }),asyncHandler(async(req,res)=>{
        const input=z.object({jobRequestId:z.string().uuid(),replace:z.enum(['true','false']).optional()}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        if(!req.file)throw new AppError(400,'RESUME_REQUIRED','Choose a non-empty PDF file.');
        res.status(201).json({success:true,data:await service().uploadResume(token(req),{
            jobRequestId:input.data.jobRequestId,replace:input.data.replace==='true',fileBuffer:req.file.buffer,originalName:req.file.originalname,mimeType:req.file.mimetype,
        })});
    }));
    router.put('/:jobRequestId/portfolio',asyncHandler(async(req,res)=>{
        const input=z.object({url:z.string().max(8192)}).strict().safeParse(req.body);if(!input.success)throw new ValidationError(input.error.flatten());
        res.json({data:await service().savePortfolio(token(req),String(req.params.jobRequestId),input.data.url)});
    }));
    router.get('/:jobRequestId/script',asyncHandler(async(req,res)=>{res.json({data:await service().getScript(token(req),String(req.params.jobRequestId))});}));
    router.put('/:jobRequestId/script',asyncHandler(async(req,res)=>{
        const input=z.object({script:z.string().min(1).max(99970),speed:z.number().min(0.5).max(2),regenerate:z.boolean(),expectedDescription:z.string().max(100000).nullable()}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        res.json({data:await service().saveScript(token(req),String(req.params.jobRequestId),input.data)});
    }));
    router.put('/:jobRequestId/description',asyncHandler(async(req,res)=>{
        const input=z.object({jobDescription:z.string().max(100000)}).strict().safeParse(req.body);const id=z.string().uuid().safeParse(req.params.jobRequestId);
        if(!input.success||!id.success)throw new ValidationError({message:'Provide a valid job request and description.'});
        await service().updateDescription(token(req),id.data,input.data.jobDescription);res.json({success:true,message:'Updated successfully'});
    }));
    return router;
}
