export interface BrowserAuthUser {
  id: string;
  email: string;
  roles: string[];
  firstName?: string;
  lastName?: string;
  name?: string;
  tier?: 'digital_resume' | 'career_identity' | null;
  isCrm?: boolean;
  crmEmail?: string;
}
export class AuthRequestError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}
/** Browser owns the HttpOnly cookie; only CSRF/user presentation state lives here. */
export function createBrowserAuthClient(url: (path: string) => string, transport: typeof fetch = (...args) => fetch(...args)) {
  let csrf: string | null = null;
  let generation=0;
  const listeners=new Set<() => void>();
  const clear=()=>{++generation;csrf=null;listeners.forEach(listener=>listener());};
  const read=async(response: Response)=>{
    const body=await response.json().catch(()=>null);
    if(!response.ok) throw new AuthRequestError(body?.error?.message || body?.message || `Request failed (${response.status}).`,response.status);
    return body;
  };
  async function session(): Promise<BrowserAuthUser | null> {
    const started=generation;
    const response=await transport(url('/api/v1/auth/session'),{credentials:'include',cache:'no-store'});
    if(response.status===401){if(started===generation)clear();return null;}
    const body=await read(response);
    if(!body?.data?.user?.id || !/^[a-f0-9]{64}$/.test(body?.data?.csrfToken ?? '')) throw new Error('Invalid session response.');
    if(started===generation)csrf=body.data.csrfToken;
    return body.data.user;
  }
  async function request(path: string,init: RequestInit={}): Promise<Response> {
    if(!path.startsWith('/api/v1/') || path.includes('://') || path.includes('\\')) throw new Error('Use a configured backend API path.');
    const method=(init.method || 'GET').toUpperCase();
    const headers=new Headers(init.headers);
    headers.delete('Authorization');headers.delete('x-admin-email');headers.delete('X-CSRF-Token');
    if(!['GET','HEAD','OPTIONS'].includes(method)) {
      if(!csrf && !await session()) throw new AuthRequestError('Sign in to continue.',401);
      headers.set('X-CSRF-Token',csrf!);
    }
    const started=generation;
    const response=await transport(url(path),{...init,method,headers,credentials:'include',cache:'no-store'});
    if(response.status===401&&started===generation)clear();
    return response;
  }
  async function post(path: string,body: unknown) {
    return read(await transport(url(`/api/v1/auth/${path}`),{method:'POST',credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
  }
  return {
    session,
    fetch:request,
    onUnauthorized(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};},
    async login(email: string,password: string): Promise<BrowserAuthUser> {
      ++generation;
      const body=await post('login',{email:email.trim().toLowerCase(),password});
      if(!body?.data?.user?.id || !/^[a-f0-9]{64}$/.test(body?.data?.csrfToken ?? ''))throw new Error('Invalid login response.');
      csrf=body.data.csrfToken;return body.data.user;
    },
    async logout() {
      if(!csrf && !await session())return;
      await read(await request('/api/v1/auth/logout',{method:'POST'}));clear();
    },
    async changePassword(currentPassword:string,password:string) {
      await read(await request('/api/v1/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword,password})}));clear();
    },
    async requestPasswordReset(email:string){await post('forgot-password',{email});},
    async resetPassword(token:string,password:string){await post('reset-password',{token,password});clear();},
  };
}
