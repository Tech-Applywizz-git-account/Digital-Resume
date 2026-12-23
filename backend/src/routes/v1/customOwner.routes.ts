import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,hasCustomAuthCookie,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { OwnerWorkspaceService } from '../../services/profile/ownerWorkspace.service.js';
import { ValidationError } from '../../types/errors.js';
type Auth=()=>CustomAuthService;
type Service=()=>OwnerWorkspaceService;
function ownerRouter(auth:Auth,options:AuthHttpOptions,managed?:(path:string)=>boolean){
    const router=Router();
    router.use((req,res,next)=>{
        const path=req.path.toLowerCase().replace(/\/+$/,'')||'/';
        if(managed&&(!managed(path))){next('router');return;}
        void createCustomSessionMiddleware(auth,options)(req,res,next);
    });
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});return router;
}
export function createCustomProfileRouter(service:Service,auth:Auth,options:AuthHttpOptions){
    const router=ownerRouter(auth,options,path=>path==='/');
    router.get('/',asyncHandler(async(req,res)=>res.json({success:true,data:await service().getProfile(readAuthCookie(req,options.secureCookies))})));
    const text=z.string().max(10000).optional();
    router.put('/',asyncHandler(async(req,res)=>{
        const input=z.object({firstName:text,lastName:text,phone:text,location:text,jobTitle:text,company:text,bio:text}).strict().refine(value=>Object.keys(value).length>0).safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        res.json({success:true,data:await service().updateProfile(readAuthCookie(req,options.secureCookies),input.data)});
    }));return router;
}
export function createCustomWorkspaceRouter(service:Service,auth:Auth,options:AuthHttpOptions){
    const router=ownerRouter(auth,options);
    router.get('/analytics',asyncHandler(async(req,res)=>{
        const target=typeof req.query.resumeId==='string'?req.query.resumeId:'all';const range=typeof req.query.range==='string'?req.query.range:'all';
        res.json({data:await service().getAnalytics(readAuthCookie(req,options.secureCookies),target,range)});
    }));
    router.get('/plan',asyncHandler(async(req,res)=>res.json({data:await service().getPlan(readAuthCookie(req,options.secureCookies))})));
    router.get('/',asyncHandler(async(req,res)=>res.json({data:await service().getWorkspace(readAuthCookie(req,options.secureCookies))})));
    return router;
}
export function createCustomTierRouter(service:Service,auth:Auth,options:AuthHttpOptions){
    const router=ownerRouter(auth,options,path=>path==='/me');
    router.get('/me',asyncHandler(async(req,res)=>res.json({data:await service().getTier(readAuthCookie(req,options.secureCookies))})));return router;
}
export function createCustomHistoryRouter(service:Service,auth:Auth,options:AuthHttpOptions){
    const router=ownerRouter(auth,options,path=>path==='/history');
    router.get('/history',asyncHandler(async(req,res)=>res.json({success:true,data:await service().getHistory(readAuthCookie(req,options.secureCookies))})));return router;
}
