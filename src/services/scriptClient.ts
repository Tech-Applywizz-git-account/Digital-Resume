export interface ScriptContext{ownerId:string;jobId:string;description:string|null;regenerateCount:number}
export function createScriptClient(fetcher:(url:string,init?:RequestInit)=>Promise<Response>,url:(path:string)=>string){
 async function read<T>(path:string,init?:RequestInit):Promise<T>{const response=await fetcher(url(path),init);const body=await response.json().catch(()=>null);if(!response.ok||!body?.data)throw new Error(body?.error?.message||'Unable to save your script.');return body.data;}
 return {
  context:(id:string)=>read<ScriptContext>(`/api/v1/resumes/${encodeURIComponent(id)}/script`),
  save:(id:string,input:{script:string;speed:number;regenerate:boolean;expectedDescription:string|null})=>read<ScriptContext>(`/api/v1/resumes/${encodeURIComponent(id)}/script`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),
 };
}
