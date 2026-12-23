type Fetcher=(url:string,init?:RequestInit)=>Promise<Response>;
/** Cookie/CSRF transport is only used for small API requests; never send it to signed S3 URLs. */
export function createDirectUploadClient(authenticated:Fetcher,url:(path:string)=>string,storageFetch:Fetcher=(...args)=>fetch(...args)){
 async function post(path:string,body:unknown){
  const response=await authenticated(url(path),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const payload=await response.json().catch(()=>null);
  if(!response.ok||!payload?.data){const error=new Error(payload?.error?.message||'Unable to save your upload.');Object.assign(error,{status:response.status});throw error;}
  return payload.data;
 }
 return async(file:Blob,metadata:Record<string,unknown>)=>{
  const limit=metadata.kind==='recording'?50*1024*1024:10*1024*1024;
  if(!file.size||file.size>limit)throw new Error(metadata.kind==='recording'?'Choose a WebM recording up to 50 MB.':'Choose a PDF up to 10 MB.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
  const checksumSHA256=btoa(String.fromCharCode(...Array.from(digest)));
  const intent=await post('/api/v1/uploads/authorize',{metadata,bytes:file.size,checksumSHA256});
  let uploaded:Response|undefined;
  // If the first PUT succeeded but its response was lost, create-only retry returns 412.
  for(let attempt=0;attempt<2;attempt++)try{uploaded=await storageFetch(intent.url,{method:'PUT',credentials:'omit',headers:intent.headers,body:file,redirect:'error'});if(uploaded.ok||uploaded.status===412)break;if(uploaded.status<500)break;}catch(error){if(attempt===1)throw error;}
  if(!uploaded||(!uploaded.ok&&uploaded.status!==412))throw new Error('File upload failed. Please try again.');
  for(let attempt=0;;attempt++)try{return await post('/api/v1/uploads/finalize',{uploadId:intent.uploadId});}catch(error){const status=(error as {status?:number}).status;if(attempt>=1||(status!==undefined&&status<500))throw error;}
 };
}
