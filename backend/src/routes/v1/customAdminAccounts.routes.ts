import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,hasCustomAuthCookie,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { AdminAccountsService } from '../../services/admin/adminAccounts.service.js';
import { ValidationError } from '../../types/errors.js';

/** Handle staged custom-cookie requests; default-provider routes remain below this router. */
export function createCustomAdminAccountsRouter(getService:()=>AdminAccountsService,getAuth:()=>CustomAuthService,options:AuthHttpOptions){
    const router=Router();
    router.use((req,res,next)=>{
        const path=req.path.toLowerCase().replace(/\/+$/,'')||'/';
        const managed=path==='/me'||path==='/business-overview'||path==='/accounts'||path.startsWith('/accounts/');
        if(!managed){next('router');return;}
        void createCustomSessionMiddleware(getAuth,options)(req,res,next);
    });
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    const token=(req:Parameters<typeof readAuthCookie>[0])=>readAuthCookie(req,options.secureCookies);
    router.get('/me',asyncHandler(async(req,res)=>res.json({data:{role:await getService().getRole(token(req))}})));
    router.get('/business-overview',asyncHandler(async(req,res)=>res.json({data:await getService().businessOverview(token(req))})));
    router.get('/accounts',asyncHandler(async(req,res)=>res.json({data:await getService().listAccounts(token(req))})));
    router.post('/accounts',asyncHandler(async(req,res)=>{
        const input=z.object({email:z.string().trim().email().max(254),password:z.string().max(128).optional(),role:z.enum(['admin','super_admin']).default('admin')}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        res.status(201).json({data:await getService().addAccount(token(req),input.data)});
    }));
    router.patch('/accounts/:email/role',asyncHandler(async(req,res)=>{
        const input=z.object({role:z.enum(['admin','super_admin'])}).strict().safeParse(req.body);
        const email=z.string().trim().email().max(254).safeParse(req.params.email);
        if(!input.success||!email.success)throw new ValidationError({message:'Enter a valid account email and role.'});
        res.json({data:await getService().changeRole(token(req),email.data,input.data.role)});
    }));
    return router;
}
