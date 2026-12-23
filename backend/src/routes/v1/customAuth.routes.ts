import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { CustomAuthService } from '../../services/auth/customAuth.service.js';
import { UnauthorizedError, ValidationError } from '../../types/errors.js';
import { readAuthCookie,csrfToken,checkAuthOrigin,checkAuthCsrf,type AuthHttpOptions } from '../../middleware/customSession.js';

export function createCustomAuthRouter(getService:()=>CustomAuthService,options:AuthHttpOptions) {
    const router=Router();
    const cookieName=options.secureCookies ? '__Host-dr_session' : 'dr_session_dev';
    const cookieOptions={httpOnly:true,secure:options.secureCookies,sameSite:'lax' as const,path:'/'};
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    // Custom login resolves company addresses internally after checking account ambiguity.
    // Never fall through to the legacy PostgREST email resolver after cutover.
    router.post('/resolve-email',(_req,res,next)=>{
        res.status(410).json({error:{code:'LEGACY_AUTH_ENDPOINT_RETIRED',message:'Use the custom login endpoint with the entered email.'}});
    });
    const origin=(req:Request)=>checkAuthOrigin(req,options);
    const checkCsrf=(req:Request,token:string)=>checkAuthCsrf(req,token,options);
    function clear(res:Response) {res.clearCookie(cookieName,cookieOptions);}
    const login=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(1024)}).strict();
    router.post('/login',asyncHandler(async(req,res)=>{
        origin(req);const input=login.safeParse(req.body);
        if (!input.success) throw new ValidationError(input.error.flatten());
        const result=await getService().login(input.data.email,input.data.password,req.ip ?? 'unknown');
        res.cookie(cookieName,result.token,{...cookieOptions,maxAge:30*24*60*60*1000});
        res.json({success:true,data:{user:result.user,csrfToken:csrfToken(result.token)}});
    }));
    router.get('/session',asyncHandler(async(req,res)=>{
        const token=readAuthCookie(req,options.secureCookies);
        const user=token ? await getService().authenticate(token) : null;
        if (!user) {clear(res);throw new UnauthorizedError();}
        res.json({success:true,data:{user,csrfToken:csrfToken(token)}});
    }));
    router.post('/logout',asyncHandler(async(req,res)=>{
        const token=readAuthCookie(req,options.secureCookies);checkCsrf(req,token);
        await getService().logout(token);clear(res);res.json({success:true});
    }));
    router.post('/change-password',asyncHandler(async(req,res)=>{
        const token=readAuthCookie(req,options.secureCookies);checkCsrf(req,token);
        const input=z.object({currentPassword:z.string().min(1).max(1024),password:z.string().min(8).max(128)}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        await getService().changePassword(token,input.data.currentPassword,input.data.password,req.ip??'unknown');
        clear(res);res.json({success:true});
    }));
    router.post('/forgot-password',asyncHandler(async(req,res)=>{
        origin(req);const input=z.object({email:z.string().trim().email().max(254)}).strict().safeParse(req.body);
        if (!input.success) throw new ValidationError(input.error.flatten());
        res.json(await getService().requestPasswordReset(input.data.email,req.ip ?? 'unknown'));
    }));
    router.post('/reset-password',asyncHandler(async(req,res)=>{
        origin(req);const input=z.object({token:z.string().max(100),password:z.string().min(8).max(128)}).strict().safeParse(req.body);
        if (!input.success) throw new ValidationError(input.error.flatten());
        res.json(await getService().resetPassword(input.data.token,input.data.password));
        // Reset revokes server sessions; existing cookies are denied by /session.
    }));
    return router;
}
