import {AppError} from '../../types/errors.js';
interface Storage {requireSourceUrl(url:string):string;publicDownloadUrl(bucket:string,path:string):Promise<string>}
/** Only configured source origins or validated application asset keys; never follows upstream redirects. */
export async function downloadPdf(url:string,storage:Storage,assetBase:string,transport:typeof fetch=fetch){
 const allowed=storage.requireSourceUrl(url);const target=new URL(allowed),base=new URL(assetBase);
 let source=allowed;
 const prefix=base.pathname.replace(/\/$/,'')+'/';
 if(target.origin===base.origin&&target.pathname.startsWith(prefix)){
  const parts=target.pathname.slice(prefix.length).split('/').map(decodeURIComponent);const bucket=parts.shift()!;
  source=await storage.publicDownloadUrl(bucket,parts.join('/'));
 }
 let response:Response;try{response=await transport(source,{redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw new AppError(502,'PDF_DOWNLOAD_FAILED','Could not download this resume. Please upload a replacement PDF.');}
 if(!response.ok){await response.body?.cancel();throw new AppError(response.status===403||response.status===404?response.status:502,'PDF_DOWNLOAD_FAILED','This resume is unavailable or access was denied. Please upload a replacement PDF.');}
 const limit=10*1024*1024;
 if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new AppError(413,'PDF_TOO_LARGE','Resume exceeds 10 MB.');}
 const reader=response.body?.getReader();if(!reader)throw new AppError(502,'PDF_INVALID','The downloaded file is not a PDF.');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new AppError(413,'PDF_TOO_LARGE','Resume exceeds 10 MB.');}chunks.push(value);}}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks);if(bytes.subarray(0,5).toString()!=='%PDF-')throw new AppError(415,'PDF_INVALID','The downloaded file is not a PDF. Please upload a replacement.');return bytes;
}
