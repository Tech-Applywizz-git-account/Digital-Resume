import { describe,expect,it,vi,beforeEach } from 'vitest';
import type { Request,Response } from 'express';
const state=vi.hoisted(()=>({legacyCalls:0,user:null as any,exclusive:false}));
vi.mock('../src/config/environment.js',()=>({environment:{nodeEnv:'test',logLevel:'silent'}}));
vi.mock('../src/services/auth/authRuntime.js',()=>({
    customAuthHttpOptions:()=>({secureCookies:false,origins:['http://localhost:5173'],exclusive:state.exclusive}),
    getCustomAuthService:()=>({authenticate:async()=>state.user}),
}));
import { authenticate,authenticateOptional } from '../src/middleware/authenticate.js';

describe('actual authentication middleware bridge',()=>{
    beforeEach(()=>{state.legacyCalls=0;state.user=null;state.exclusive=false;});
    async function run(cookie:string|undefined,optional=false) {
        const req={method:'GET',headers:{cookie,authorization:'Bearer valid-legacy','x-admin-email':'admin@example.com'}} as unknown as Request;
        let error:any;
        await (optional?authenticateOptional:authenticate)(req,{} as Response,value=>{error=value;});
        return {req,error};
    }
    it.each(['dr_session_dev=invalid',`dr_session_dev=${'A'.repeat(43)}; dr_session_dev=${'B'.repeat(43)}`,`dr_session_dev=${'A'.repeat(43)}`])('never falls back to legacy credentials for a rejected custom cookie: %s',async cookie=>{
        const result=await run(cookie);expect(result.error).toMatchObject({statusCode:401});
        expect(result.req.user).toBeUndefined();expect(state.legacyCalls).toBe(0);
    });
    it('keeps rejected optional sessions anonymous without trusting the legacy header',async()=>{
        const result=await run(`dr_session_dev=${'A'.repeat(43)}`,true);
        expect(result.error).toBeUndefined();expect(result.req.user).toBeUndefined();expect(state.legacyCalls).toBe(0);
    });
    it('uses the mapped custom identity and current roles when a custom cookie is valid',async()=>{
        state.user={id:'mapped-id',email:'mapped@example.com',roles:['super_admin','user']};
        const result=await run(`dr_session_dev=${'A'.repeat(43)}`);
        expect(result.error).toBeUndefined();expect(result.req.user).toMatchObject({id:'mapped-id',email:'mapped@example.com',roles:['super_admin','user']});
        expect(state.legacyCalls).toBe(0);
    });
    it('rejects legacy authority even when an obsolete staging option is false',async()=>{
        const result=await run(undefined);
        expect(result.error).toMatchObject({statusCode:401});expect(result.req.user).toBeUndefined();expect(state.legacyCalls).toBe(0);
    });
    it('rejects legacy bearer/admin authority after the custom-only cutover',async()=>{
        state.exclusive=true;const required=await run(undefined);expect(required.error).toMatchObject({statusCode:401});expect(state.legacyCalls).toBe(0);
        const optional=await run(undefined,true);expect(optional.error).toBeUndefined();expect(optional.req.user).toBeUndefined();expect(state.legacyCalls).toBe(0);
    });

});
