import {Router} from 'express';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {ValidationError} from '../../types/errors.js';
import {downloadPdf} from '../../services/storage/pdfDownload.service.js';
import {storageService} from '../../services/storage/storage.service.js';
import {environment} from '../../config/environment.js';
export function createPdfDownloadRouter(){const router=Router();router.get('/',asyncHandler(async(req,res)=>{
 if(typeof req.query.url!=='string'||req.query.url.length>8000)throw new ValidationError({message:'Provide a resume URL.'});
 const bytes=await downloadPdf(req.query.url,storageService,environment.s3AssetBaseUrl);
 res.set({'Content-Type':'application/pdf','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).send(bytes);
}));return router;}
