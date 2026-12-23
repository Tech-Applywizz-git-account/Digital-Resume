import {it,expect,vi} from 'vitest';
const {send}=vi.hoisted(()=>({send:vi.fn()}));
vi.mock('../../src/services/appAuth',()=>({usesCustomAuth:true,authenticatedFetch:send}));
vi.mock('../../src/lib/apiBase',()=>({apiUrl:(path:string)=>path}));
import {adminRequest} from '../../src/features/admin/adminApi';
it('sends admin multipart bodies without a JSON content type and preserves JSON defaults',async()=>{
 send.mockImplementation(async()=>new Response(JSON.stringify({data:{ok:true}}),{status:200}));
 const form=new FormData();form.set('file',new Blob(['%PDF-test'],{type:'application/pdf'}),'Resume.pdf');await adminRequest('/data/customer/resume',{method:'POST',body:form});
 expect(new Headers(send.mock.calls[0][1].headers).has('Content-Type')).toBe(false);expect(send.mock.calls[0][1].body).toBe(form);
 await adminRequest('/data/tier',{method:'PATCH',body:JSON.stringify({toTier:'career_identity'})});expect(new Headers(send.mock.calls[1][1].headers).get('Content-Type')).toBe('application/json');
});
