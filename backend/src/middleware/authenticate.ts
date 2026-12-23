import type {Request,Response,NextFunction} from 'express';
import {createCustomSessionMiddleware} from './customSession.js';
import {getCustomAuthService,customAuthHttpOptions} from '../services/auth/authRuntime.js';
export interface AuthenticatedUser{id:string;email:string;role:'user'|'admin';roles?:string[]}
declare global{namespace Express{interface Request{user?:AuthenticatedUser}}}
export async function authenticate(req:Request,res:Response,next:NextFunction){await createCustomSessionMiddleware(getCustomAuthService,customAuthHttpOptions())(req,res,next);}
export async function authenticateOptional(req:Request,res:Response,next:NextFunction){await createCustomSessionMiddleware(getCustomAuthService,customAuthHttpOptions(),true)(req,res,next);}
