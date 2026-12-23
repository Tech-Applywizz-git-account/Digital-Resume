import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,hasCustomAuthCookie,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { CustomCareerIdentityOwnerService } from '../../services/careerIdentity/customOwner.service.js';
/** Mount at /career-identity before the legacy router. Only cookie-owned exact endpoints are intercepted. */
export function createCustomCareerIdentityOwnerRouter(service:()=>CustomCareerIdentityOwnerService,auth:()=>CustomAuthService,options:AuthHttpOptions){
    const router=Router();
    router.use((req,res,next)=>{
        const path=req.path.toLowerCase().replace(/\/+$/,'');
        const managed=path==='/viewer'||path==='/dashboard'||path==='/submissions'||path==='/appearance'||path==='/consent'||/^\/submissions\/[^/]+$/.test(path);
        if(!managed){next('router');return;}
        void createCustomSessionMiddleware(auth,options)(req,res,next);
    });
    const token=(req:Parameters<typeof readAuthCookie>[0])=>readAuthCookie(req,options.secureCookies);
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    router.get('/viewer',asyncHandler(async(req,res)=>{res.json({success:true,data:await service().viewer(token(req))});}));
    router.get('/dashboard',asyncHandler(async(req,res)=>{res.json({success:true,data:await service().dashboard(token(req))});}));
    router.post('/submissions',asyncHandler(async(req,res)=>{res.status(201).json({success:true,data:await service().submit(token(req),req.body??{})});}));
    router.delete('/submissions/:submissionId',asyncHandler(async(req,res)=>{await service().withdraw(token(req),req.params.submissionId as string);res.status(204).end();}));
    router.patch('/appearance',asyncHandler(async(req,res)=>{await service().appearance(token(req),req.body??{});res.status(204).end();}));
    router.patch('/consent',asyncHandler(async(req,res)=>{
        if(typeof req.body?.accepted!=='boolean'){res.status(422).json({success:false,message:'Consent must be true or false.'});return;}
        await service().consent(token(req),req.body.accepted);res.json({success:true});
    }));
    return router;
}
