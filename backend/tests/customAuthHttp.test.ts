import express from 'express';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { createCustomAuthRouter } from '../src/routes/v1/customAuth.routes.js';
import { createCustomSessionMiddleware } from '../src/middleware/customSession.js';

describe('custom auth cookie and CSRF boundary',()=>{
    let db:PGlite;let server:Server;let base:string;
    const origin='http://localhost:5173';
    beforeAll(async()=>{
        db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));
        const adapt=(client:any):any=>({query:(sql:string,values?:unknown[])=>client.query(sql,values),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
        const service=new CustomAuthService(new AuthRepository(adapt(db)));
        await service.createAccount(['admin'],{email:'http@example.com',password:'HTTP-Test-Password!'});
        const app=express();app.use(express.json());
        app.use('/auth',createCustomAuthRouter(()=>service,{origins:[origin],secureCookies:false}));
        app.use('/exclusive',createCustomAuthRouter(()=>service,{origins:[origin],secureCookies:false,exclusive:true}));
        app.post('/exclusive/resolve-email',(_req,res)=>res.status(299).json({legacy:true}));
        app.use('/secure',createCustomAuthRouter(()=>service,{origins:[origin],secureCookies:true}));
        app.use('/protected',createCustomSessionMiddleware(()=>service,{origins:[origin],secureCookies:false}));
        app.get('/protected',(req,res)=>{res.json({user:req.user});});
        app.post('/protected',(req,res)=>{res.json({user:req.user});});
        app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
        server=createServer(app);
        await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
        const address=server.address();if (!address||typeof address==='string') throw new Error('No local address');
        base=`http://127.0.0.1:${address.port}`;
    },30000);
    afterAll(async()=>{if(server?.listening)await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));await db?.close();});
    const login=(path='/auth',requestOrigin=origin)=>fetch(`${base}${path}/login`,{method:'POST',headers:{'Content-Type':'application/json',Origin:requestOrigin},body:JSON.stringify({email:'http@example.com',password:'HTTP-Test-Password!'})});

    it('rejects foreign origins before creating a cookie session',async()=>{
        const response=await login('/auth','https://attacker.example');expect(response.status).toBe(403);
        expect(response.headers.get('set-cookie')).toBeNull();
    });
    it('uses HttpOnly cookies, never returns session tokens in JSON, and requires CSRF for logout',async()=>{
        const response=await login();expect(response.status).toBe(200);
        const setCookie=response.headers.get('set-cookie')!;
        expect(setCookie).toContain('HttpOnly');expect(setCookie).toContain('SameSite=Lax');
        const cookie=setCookie.split(';')[0];const body=await response.json() as any;
        expect(body.data.user.email).toBe('http@example.com');expect(body.data).not.toHaveProperty('token');
        const current=await fetch(`${base}/auth/session`,{headers:{Cookie:cookie}});expect(current.status).toBe(200);
        const missing=await fetch(`${base}/auth/logout`,{method:'POST',headers:{Cookie:cookie,Origin:origin}});expect(missing.status).toBe(403);
        const forged=await fetch(`${base}/auth/logout`,{method:'POST',headers:{Cookie:cookie,Origin:'https://attacker.example','X-CSRF-Token':body.data.csrfToken}});expect(forged.status).toBe(403);
        const logout=await fetch(`${base}/auth/logout`,{method:'POST',headers:{Cookie:cookie,Origin:origin,'X-CSRF-Token':body.data.csrfToken}});expect(logout.status).toBe(200);
        expect((await fetch(`${base}/auth/session`,{headers:{Cookie:cookie}})).status).toBe(401);
    });
    it('uses the secure host-only cookie name for production configuration',async()=>{
        const response=await login('/secure');expect(response.status).toBe(200);
        const cookie=response.headers.get('set-cookie')!;
        expect(cookie).toMatch(/^__Host-dr_session=/);expect(cookie).toContain('Secure');expect(cookie).toContain('Path=/');expect(cookie).not.toContain('Domain=');
    });
    it('rejects admin-header impersonation and ambiguous duplicate cookies',async()=>{
        expect((await fetch(`${base}/auth/session`,{headers:{'x-admin-email':'http@example.com'}})).status).toBe(401);
        const response=await login();const cookie=response.headers.get('set-cookie')!.split(';')[0];
        expect((await fetch(`${base}/auth/session`,{headers:{Cookie:`${cookie}; ${cookie}`}})).status).toBe(401);
    });
    it('authenticates protected APIs by cookie and requires CSRF on their mutations',async()=>{
        const response=await login();const cookie=response.headers.get('set-cookie')!.split(';')[0];
        const body=await response.json() as any;
        const current=await fetch(`${base}/protected`,{headers:{Cookie:cookie,'x-admin-email':'forged@example.com'}});
        expect(current.status).toBe(200);
        expect((await current.json() as any).user).toMatchObject({id:body.data.user.id,email:'http@example.com',role:'user',roles:['user']});
        expect((await fetch(`${base}/protected`,{method:'POST',headers:{Cookie:cookie,Origin:origin}})).status).toBe(403);
        expect((await fetch(`${base}/protected`,{method:'POST',headers:{Cookie:cookie,Origin:origin,'X-CSRF-Token':body.data.csrfToken}})).status).toBe(200);
        expect((await fetch(`${base}/protected`,{headers:{'x-admin-email':'http@example.com'}})).status).toBe(401);
    });
    it('requires CSRF/current password for changes and clears the cookie after revocation',async()=>{
        const response=await login();const cookie=response.headers.get('set-cookie')!.split(';')[0];
        const body=await response.json() as any;
        const change=(currentPassword:string,withCsrf=true)=>fetch(`${base}/auth/change-password`,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie,Origin:origin,...(withCsrf?{'X-CSRF-Token':body.data.csrfToken}:{})},body:JSON.stringify({currentPassword,password:'Changed-Password!1'})});
        expect((await change('HTTP-Test-Password!',false)).status).toBe(403);
        expect((await change('wrong-password')).status).toBe(422);
        expect((await fetch(`${base}/auth/session`,{headers:{Cookie:cookie}})).status).toBe(200);
        const changed=await change('HTTP-Test-Password!');expect(changed.status).toBe(200);
        expect(changed.headers.get('set-cookie')).toContain('Expires=Thu, 01 Jan 1970');
        expect((await fetch(`${base}/auth/session`,{headers:{Cookie:cookie}})).status).toBe(401);
    });

    it('retires the legacy email resolver in custom-only mode without falling through',async()=>{
        const result=await fetch(`${base}/exclusive/resolve-email`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'work@example.com'})});
        expect(result.status).toBe(410);
        expect(await result.json()).toMatchObject({error:{code:'LEGACY_AUTH_ENDPOINT_RETIRED'}});
    });

});
