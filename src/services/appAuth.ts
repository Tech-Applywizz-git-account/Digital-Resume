import {createDirectUploadClient} from './directUploadClient';
import { apiUrl, API_BASE_URL } from '../lib/apiBase';
import { createBrowserAuthClient } from './browserAuthClient';
// The migrated application has one authentication authority.
const configuredProvider = import.meta.env.VITE_AUTH_PROVIDER;
if (configuredProvider && configuredProvider !== 'custom')
    throw new Error('This application requires custom authentication.');
export const usesCustomAuth = true;
export const browserAuth = createBrowserAuthClient(apiUrl);
/** Existing backend API calls can use cookies without fabricating a Supabase token. */
export async function authenticatedFetch(input: string, init: RequestInit = {}): Promise<Response> {
    {
        const path = API_BASE_URL && input.startsWith(API_BASE_URL + '/api/v1/') ? input.slice(API_BASE_URL.length) : input;
        // Preserve existing callers while routing multipart resume/admin uploads directly to S3.
        if(init.body instanceof FormData&&(path==='/api/v1/resumes/upload'||/^\/api\/v1\/admin\/data\/customers\/[^/]+\/resume$/.test(path))){
            const file=init.body.get('file');if(!(file instanceof File))return new Response(JSON.stringify({error:{message:'Choose a PDF file.'}}),{status:400});
            const metadata=path==='/api/v1/resumes/upload'?{kind:'resume',jobRequestId:init.body.get('jobRequestId'),replace:init.body.get('replace')==='true',originalName:file.name}:{kind:'admin_resume',email:decodeURIComponent(path.split('/')[6]),originalName:file.name};
            try{const data=await createDirectUploadClient((p,i)=>browserAuth.fetch(p,i),p=>p)(file,metadata);return new Response(JSON.stringify({data}),{status:201,headers:{'Content-Type':'application/json'}});}
            catch(error){return new Response(JSON.stringify({error:{message:error instanceof Error?error.message:'Upload failed.'}}),{status:(error as {status?:number}).status??502,headers:{'Content-Type':'application/json'}});}
        }
        return browserAuth.fetch(path, init);
    }
}
