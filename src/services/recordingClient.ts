export interface RecordingContext{ownerId:string;jobId:string;recordingRef:string|null;recordingId:string|null;credits:number;isCRMUser:boolean}
export interface RecordingResult{jobRequestId:string;videoUrl:string;recordingId:string;credits:number}
interface Upload{jobRequestId:string;requestId:string;expectedRef:string|null;blob:Blob;durationSeconds:number}
/** Uses the shared cookie/CSRF transport; never accepts an owner or CRM flag. */
export function createRecordingClient(fetcher:(url:string,init?:RequestInit)=>Promise<Response>,url:(path:string)=>string){
 async function read<T>(path:string,init?:RequestInit):Promise<T>{
  const response=await fetcher(url(path),init);const body=await response.json().catch(()=>null);
  if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Unable to save your recording.');return body.data;
 }
 return {
  context:(id:string)=>read<RecordingContext>(`/api/v1/recordings/${encodeURIComponent(id)}/context`),
  upload:(input:Upload)=>{
   const form=new FormData();form.set('jobRequestId',input.jobRequestId);form.set('requestId',input.requestId);form.set('expectedRef',input.expectedRef??'');form.set('durationSeconds',String(input.durationSeconds));form.set('file',input.blob.slice(0,input.blob.size,'video/webm'),'recording.webm');
   return read<RecordingResult>('/api/v1/recordings/upload',{method:'POST',body:form});
  },
 };
}

/** Capture the recording target before asynchronous camera/upload work. */
export function bindRecordingSelection(read:()=>string|null,write:(value:string)=>void){
 let selected=read();
 const current=()=>{if(read()!==selected)throw new Error('Resume selection changed. Reload before uploading this recording.');return selected;};
 return {current,adopt:(value:string)=>{current();write(value);selected=value;}};
}
