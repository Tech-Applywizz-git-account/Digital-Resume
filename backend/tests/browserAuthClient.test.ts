import { describe,expect,it,vi } from 'vitest';
import { createBrowserAuthClient } from '../../src/services/browserAuthClient';
const user={id:'755849fa-3a17-49d3-b546-1b2f865800e6',email:'owner@example.com',roles:['user']};
const csrf='a'.repeat(64);
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
describe('browser custom auth transport',()=>{
    it('uses cookies, keeps CSRF in memory and strips legacy identity headers',async()=>{
        const fetcher=vi.fn().mockResolvedValueOnce(reply({data:{user,csrfToken:csrf}})).mockResolvedValueOnce(reply({data:{ok:true}}));
        const client=createBrowserAuthClient(path=>`https://api.example.com${path}`,fetcher);
        expect(await client.login('work@example.com','Password!')).toEqual(user);
        expect(fetcher.mock.calls[0][1]).toMatchObject({credentials:'include',method:'POST'});
        await client.fetch('/api/v1/profile',{method:'PUT',headers:{Authorization:'Bearer stale','x-admin-email':'forged@example.com'},body:'{}'});
        const headers=new Headers(fetcher.mock.calls[1][1].headers);
        expect(headers.get('X-CSRF-Token')).toBe(csrf);expect(headers.has('Authorization')).toBe(false);expect(headers.has('x-admin-email')).toBe(false);
    });
    it('restores a session before sending a write after reload; never retries a mutation',async()=>{
        const fetcher=vi.fn().mockResolvedValueOnce(reply({data:{user,csrfToken:csrf}})).mockResolvedValueOnce(reply({error:{message:'Unavailable'}},503));
        const client=createBrowserAuthClient(path=>path,fetcher);
        const response=await client.fetch('/api/v1/profile',{method:'PUT',body:'{}'});
        expect(response.status).toBe(503);expect(fetcher).toHaveBeenCalledTimes(2);
        expect(fetcher.mock.calls[0][0]).toBe('/api/v1/auth/session');
    });
    it('treats 401 as logged out but surfaces network/server failures',async()=>{
        const fetcher=vi.fn().mockResolvedValueOnce(reply({},401)).mockRejectedValueOnce(new Error('network'));
        const client=createBrowserAuthClient(path=>path,fetcher);
        expect(await client.session()).toBeNull();await expect(client.session()).rejects.toThrow('network');
    });
    it('does not pretend logout succeeded when the server could not revoke it',async()=>{
        const fetcher=vi.fn().mockResolvedValueOnce(reply({data:{user,csrfToken:csrf}})).mockResolvedValueOnce(reply({error:{message:'Unavailable'}},503));
        const client=createBrowserAuthClient(path=>path,fetcher);await client.session();
        await expect(client.logout()).rejects.toThrow('Unavailable');
    });
    it('does not let a stale session-restore failure clear a successful new login',async()=>{
        let finish!:(response:Response)=>void;
        const pending=new Promise<Response>(resolve=>{finish=resolve;});
        const fetcher=vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(reply({data:{user,csrfToken:csrf}})).mockResolvedValueOnce(reply({data:{ok:true}}));
        const client=createBrowserAuthClient(path=>path,fetcher);const lost=vi.fn();client.onUnauthorized(lost);
        const restoring=client.session();await client.login('owner@example.com','Password!');finish(reply({},401));await restoring;
        expect(lost).not.toHaveBeenCalled();
        await client.fetch('/api/v1/profile',{method:'PUT',body:'{}'});
        expect(fetcher).toHaveBeenCalledTimes(3);expect(new Headers(fetcher.mock.calls[2][1].headers).get('X-CSRF-Token')).toBe(csrf);
    });
    it('rejects attempts to send session credentials outside the configured API',async()=>{
        const fetcher=vi.fn();const client=createBrowserAuthClient(path=>path,fetcher);
        await expect(client.fetch('https://foreign.example/api/v1/profile')).rejects.toThrow();expect(fetcher).not.toHaveBeenCalled();
    });
});
