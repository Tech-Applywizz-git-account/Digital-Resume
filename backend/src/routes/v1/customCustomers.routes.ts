import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { createCustomSessionMiddleware,readAuthCookie,type AuthHttpOptions } from '../../middleware/customSession.js';
import type { CustomAuthService } from '../../services/auth/customAuth.service.js';
import type { AdminCustomersService } from '../../services/admin/adminCustomers.service.js';
import { ValidationError } from '../../types/errors.js';

export function createCustomCustomersRouter(getService:()=>AdminCustomersService,getAuth:()=>CustomAuthService,options:AuthHttpOptions){
    const router=Router();
    // Never accept legacy bearer/admin-email fallback for these new write APIs.
    router.use(createCustomSessionMiddleware(getAuth,options));
    router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
    router.get('/',asyncHandler(async(req,res)=>{
        res.json({data:await getService().listCustomers(readAuthCookie(req,options.secureCookies))});
    }));
    router.post('/',asyncHandler(async(req,res)=>{
        const input=z.object({email:z.string().trim().email().max(254)}).strict().safeParse(req.body);
        if(!input.success)throw new ValidationError(input.error.flatten());
        const result=await getService().addCustomer(readAuthCookie(req,options.secureCookies),input.data.email);
        res.status(201).json({data:result});
    }));
    router.patch('/:email/credits',asyncHandler(async(req,res)=>{
        const input=z.object({credits:z.number().int().min(0).max(2147483647)}).strict().safeParse(req.body);
        const email=z.string().trim().email().max(254).safeParse(req.params.email);
        if(!input.success||!email.success)throw new ValidationError({message:'Provide an account email and nonnegative integer balance.'});
        res.json({data:await getService().setCredits(readAuthCookie(req,options.secureCookies),email.data,input.data.credits)});
    }));
    return router;
}
