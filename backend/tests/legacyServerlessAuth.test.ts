import {afterEach,expect,it,vi} from 'vitest';
// @ts-ignore Legacy JavaScript module is shared by the Vercel entry points.
import {requireAuth} from '../../lib/supabaseAuth.js';
afterEach(()=>vi.unstubAllEnvs());
it('retires legacy Vercel resume and subscription authority in custom-only mode',async()=>{
    vi.stubEnv('AUTH_PROVIDER','custom');
    let status=0;let body:any;
    const response:any={status:(value:number)=>{status=value;return response;},json:(value:unknown)=>{body=value;return response;}};
    expect(await requireAuth({headers:{}},response)).toBeNull();
    expect(status).toBe(410);
    expect(body.error.code).toBe('LEGACY_AUTH_ENDPOINT_RETIRED');
});
it('never reactivates retired handlers for an obsolete provider flag',async()=>{
    vi.stubEnv('AUTH_PROVIDER','supabase');let status=0;
    const response:any={status:(value:number)=>{status=value;return response;},json:()=>response};
    expect(await requireAuth({headers:{}},response)).toBeNull();expect(status).toBe(410);
});
