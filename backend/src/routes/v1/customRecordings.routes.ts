import {Router} from 'express';
import multer from 'multer';
import {z} from 'zod';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';
import type {CustomAuthService} from '../../services/auth/customAuth.service.js';
import {MAX_RECORDING_BYTES,type RecordingWriteService} from '../../services/recording/recordingWrite.service.js';
import {AppError,ValidationError} from '../../types/errors.js';
export function createCustomRecordingsRouter(service:()=>RecordingWriteService,auth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(auth,options));router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const token=(req:Parameters<typeof readAuthCookie>[0])=>readAuthCookie(req,options.secureCookies);
 router.get('/:jobId/context',asyncHandler(async(req,res)=>{const id=z.string().uuid().safeParse(req.params.jobId);if(!id.success)throw new ValidationError({message:'Provide a valid resume ID.'});res.json({data:await service().getContext(token(req),id.data)});}));
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:MAX_RECORDING_BYTES+1,files:1,fields:4,fieldSize:10000}}).single('file');
 router.post('/upload',(req,res,next)=>upload(req,res,error=>{
  if(error instanceof multer.MulterError){next(new AppError(error.code==='LIMIT_FILE_SIZE'?413:400,'RECORDING_UPLOAD_INVALID',error.code==='LIMIT_FILE_SIZE'?'Your video exceeds 50 MB.':'Invalid recording upload.'));return;}next(error);
 }),asyncHandler(async(req,res)=>{
  const input=z.object({jobRequestId:z.string().uuid(),requestId:z.string().uuid(),expectedRef:z.string().max(8192).transform(value=>value||null),durationSeconds:z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(86400))}).strict().safeParse(req.body);
  if(!input.success)throw new ValidationError(input.error.flatten());if(!req.file)throw new AppError(400,'RECORDING_REQUIRED','Choose a WebM video.');
  res.status(201).json({success:true,data:await service().uploadRecording(token(req),{...input.data,fileBuffer:req.file.buffer,mimeType:req.file.mimetype})});
 }));return router;
}
