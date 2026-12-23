import {Router} from 'express';
import {z} from 'zod';
import {asyncHandler} from '../../middleware/asyncHandler.js';
import {createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions} from '../../middleware/customSession.js';
import type {CustomAuthService} from '../auth/customAuth.service.js';
import type {CustomCareerIdentityAdminService} from './customAdmin.service.js';
import {ValidationError} from '../../types/errors.js';
const update=z.object({workflowStatus:z.enum(['submitted','in_progress','ready_for_review','changes_requested']).optional(),status:z.enum(['draft','published']).optional(),themeId:z.enum(['aurora','zenith','atlas']).optional(),content:z.record(z.unknown()).optional(),walletPassUrl:z.string().max(4000).optional(),clarity:z.object({projectId:z.string().nullable().optional(),accountEmail:z.string().email().nullable().optional(),accountType:z.enum(['company_zoho','client_personal']).nullable().optional(),status:z.enum(['disabled','pending','active']).optional(),notes:z.string().nullable().optional(),clientConsent:z.object({accepted:z.boolean(),acceptedAt:z.string().nullable().optional(),revokedAt:z.string().nullable().optional()}).strict().optional()}).strict().optional()}).strict();
const parse=<T>(schema:z.ZodType<T>,value:unknown)=>{const result=schema.safeParse(value);if(!result.success)throw new ValidationError(result.error.flatten());return result.data;};
export function createCustomCareerIdentityAdminRouter(getService:()=>CustomCareerIdentityAdminService,getAuth:()=>CustomAuthService,options:AuthHttpOptions){
 const router=Router();router.use(createCustomSessionMiddleware(getAuth,options));router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const token=(req:any)=>readAuthCookie(req,options.secureCookies);const user=(req:any)=>parse(z.string().uuid(),req.params.userId);const submission=(req:any)=>parse(z.string().uuid().optional(),req.get('X-CI-Submission-Id'));
 router.get('/requests',asyncHandler(async(req,res)=>{const filter=parse(z.object({workflowStatus:z.string().optional(),status:z.string().optional(),clarityStatus:z.string().optional()}).strict(),req.query);res.json({success:true,data:await getService().list(token(req),filter)});}));
 router.get('/requests/:userId',asyncHandler(async(req,res)=>{const query=parse(z.object({submissionId:z.string().uuid().optional()}).strict(),req.query);res.json({success:true,data:await getService().get(token(req),user(req),query.submissionId)});}));
 router.patch('/requests/:userId',asyncHandler(async(req,res)=>{
  const body=parse(update,req.body);const avatar=(body.content?.hero as any)?.profileImageUrl;
  if(avatar!==undefined&&avatar!==null&&(typeof avatar!=='string'||!/^\/Avatar_profile\/(?:[1-9]|1[0-6])\.jpg$/.test(avatar)))throw new ValidationError({message:'Choose a supported avatar.'});
  const raw=req.get('X-CI-Expected-Pending-Id');const expected=raw===undefined?undefined:raw===''||raw==='null'?null:parse(z.string().uuid(),raw);
  res.json({success:true,data:await getService().update(token(req),user(req),body,submission(req),expected)});
 }));
 router.post('/requests/:userId/auto-fill',asyncHandler(async(req,res)=>{res.json({success:true,data:await getService().autoFill(token(req),user(req),submission(req))});}));return router;
}
