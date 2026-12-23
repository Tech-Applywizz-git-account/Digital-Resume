import type { Request,Response,NextFunction } from 'express';
import { createHash,timingSafeEqual } from 'node:crypto';
import type { CustomAuthService } from '../services/auth/customAuth.service.js';
import { AppError,ForbiddenError,UnauthorizedError } from '../types/errors.js';

export interface AuthHttpOptions { origins:string[]; secureCookies:boolean; exclusive?:boolean }
const cookieName=(secure:boolean)=>secure ? '__Host-dr_session' : 'dr_session_dev';
export function hasCustomAuthCookie(req:Request,secure:boolean) {
    return (req.headers.cookie??'').split(';').some(part=>part.trim().startsWith(cookieName(secure)+'='));
}
export function readAuthCookie(req:Request,secure:boolean):string {
    const name=cookieName(secure);
    const values=(req.headers.cookie??'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(name+'='));
    if (values.length!==1) return '';
    const token=values[0].slice(name.length+1);
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : '';
}
export const csrfToken=(token:string)=>createHash('sha256').update('csrf:'+token).digest('hex');
export function isAllowedAuthOrigin(origin:string|undefined,origins:string[]) {
    return Boolean(origin && origin!=='null' && origin!=='*' && origins.includes(origin));
}
export function checkAuthOrigin(req:Request,options:AuthHttpOptions) {
    const origin=req.get('origin');
    if (!isAllowedAuthOrigin(origin,options.origins)) throw new ForbiddenError('Request origin is not allowed.');
}
export function checkAuthCsrf(req:Request,token:string,options:AuthHttpOptions) {
    checkAuthOrigin(req,options);
    const supplied=req.get('X-CSRF-Token')??'';
    if (!token || !/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(csrfToken(token),'hex'))) {
        throw new ForbiddenError('Invalid request token.');
    }
}
export function createCustomSessionMiddleware(getService:()=>Pick<CustomAuthService,'authenticate'>,options:AuthHttpOptions,optional=false) {
    return async(req:Request,_res:Response,next:NextFunction):Promise<void>=>{
        const token=readAuthCookie(req,options.secureCookies);
        if (!token) {if(optional)next();else next(new UnauthorizedError());return;}
        let user;
        try {user=await getService().authenticate(token);} catch {next(new AppError(503,'AUTH_UNAVAILABLE','Authentication is temporarily unavailable.'));return;}
        if (!user) {if(optional)next();else next(new UnauthorizedError());return;}
        try {
            if (!['GET','HEAD','OPTIONS'].includes(req.method)) checkAuthCsrf(req,token,options);
            // Existing routes use role=user for a verified base identity and check admin membership separately.
            req.user={id:user.id,email:user.email,role:'user',roles:user.roles};
            next();
        } catch(error) {next(error);}
    };
}
