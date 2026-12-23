import {useEffect,useRef,useState} from 'react';
import {authenticatedFetch} from '../services/appAuth';import {apiUrl} from '../lib/apiBase';
import {createScriptClient,type ScriptContext} from '../services/scriptClient';
import {bindRecordingSelection,createRecordingClient} from '../services/recordingClient';
import {isSafeUUID} from '../utils/uuidHelpers';import {buildSelectionPrompt,callOpenAI} from '../utils/aiHelpers';
import {extractTextFromBuffer} from '../utils/textExtraction';
interface View{text:string;speed:number;setText:(value:string)=>void;setSpeed:(value:number)=>void;setHasRecording:(value:boolean)=>void;setGenerating:(value:boolean)=>void;setRewriting:(value:boolean)=>void;setError:(value:string|null)=>void}
const scripts=createScriptClient(authenticatedFetch,apiUrl),recordings=createRecordingClient(authenticatedFetch,apiUrl);
export function useCustomScriptFlow(enabled:boolean,ownerId:string|undefined,view:View){
 const options=useRef(view);options.current=view;const identity=useRef(ownerId);identity.current=ownerId;
 const epoch=useRef(0),context=useRef<ScriptContext|null>(null),selection=useRef<ReturnType<typeof bindRecordingSelection>|null>(null);
 const [ready,setReady]=useState(false);
 function check(version:number,owner:string){if(epoch.current!==version||identity.current!==owner)throw new Error('Your account changed. Reload before continuing.');selection.current!.current();}
 async function save(text:string,speed:number,regenerate:boolean,version:number,owner:string){
  check(version,owner);const current=context.current;if(!current)throw new Error('Script access is still loading.');
  const saved=await scripts.save(current.jobId,{script:text,speed,regenerate,expectedDescription:current.description});check(version,owner);if(saved.ownerId!==owner)throw new Error('Your account changed.');context.current=saved;return saved;
 }
 async function generate(rewrite=false,source?:string){
  const owner=ownerId,version=epoch.current;if(!owner||!context.current)return;
  const state=options.current;rewrite?state.setRewriting(true):state.setGenerating(true);state.setError(null);
  try{
   check(version,owner);const text=source??localStorage.getItem('resumeFullText');if(!text)throw new Error('Upload your resume before generating a script.');
   const task=localStorage.getItem('recording_task_type');localStorage.removeItem('recording_task_type');
   const result=await callOpenAI(buildSelectionPrompt(text),null,null,task==='rerecording'?'rerecording':'generate_introduction');check(version,owner);
   const speed=options.current.speed;const saved=await save(result,speed,rewrite,version,owner);
   options.current.setText(result);localStorage.setItem('teleprompterText',result);localStorage.setItem('careercast_jobDescription',saved.description??'');
  }catch(error:any){if(epoch.current===version&&identity.current===owner)options.current.setError(error.message||'Unable to generate your script.');}
  finally{if(epoch.current===version&&identity.current===owner){options.current.setGenerating(false);options.current.setRewriting(false);}}
 }
 useEffect(()=>{
  if(!enabled)return;const version=++epoch.current;setReady(false);context.current=null;
  if(!ownerId)return;const owner=ownerId;selection.current=bindRecordingSelection(()=>localStorage.getItem('current_job_request_id'),id=>localStorage.setItem('current_job_request_id',id));
  options.current.setGenerating(true);options.current.setError(null);
  const load=async()=>{
   try{
    let id=selection.current!.current();
    if(!id||!isSafeUUID(id)){
     const key=`pending_step2_job_${owner}`;let requestId=localStorage.getItem(key);if(!requestId||!isSafeUUID(requestId)){requestId=crypto.randomUUID();localStorage.setItem(key,requestId);}
     const response=await authenticatedFetch(apiUrl('/api/v1/resumes/create-job-request'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobTitle:'New Digital Resume',jobDescription:'Generated from resume analysis',requestId})});
     const body=await response.json().catch(()=>null);check(version,owner);if(!response.ok||!isSafeUUID(body?.data?.id))throw new Error(body?.error?.message||'Unable to prepare your resume.');id=body.data.id;selection.current!.adopt(id!);localStorage.removeItem(key);
    }
    const [saved,recording]=await Promise.all([scripts.context(id!),recordings.context(id!)]);check(version,owner);
    if(saved.ownerId!==owner||recording.ownerId!==owner)throw new Error('Your account changed.');context.current=saved;options.current.setHasRecording(Boolean(recording.recordingId));setReady(true);
    if(saved.description?.trim()&&saved.description!=='Generated from resume analysis'){
     const match=saved.description.match(/^\[\[SPEED:([\d.]+)\]\]\s*([\s\S]*)/);const text=match?match[2]:saved.description;const speed=match?Number(match[1]):options.current.speed;
     options.current.setText(text);if(Number.isFinite(speed)&&speed>=0.5&&speed<=2){options.current.setSpeed(speed);localStorage.setItem('teleprompterSpeed',String(speed));}
     localStorage.setItem('teleprompterText',text);localStorage.setItem('careercast_jobDescription',saved.description);return;
    }
    let text=localStorage.getItem('resumeFullText');
    if(!text){const resumeUrl=localStorage.getItem('uploadedResumeUrl');if(!resumeUrl)throw new Error('Upload your resume before generating a script.');
     const external=resumeUrl.startsWith('http')&&!resumeUrl.includes(window.location.host);const response=await fetch(external?`${apiUrl('/api/v1/public/pdf')}?url=${encodeURIComponent(resumeUrl)}`:resumeUrl);if(!response.ok)throw new Error('Unable to fetch your resume.');
     const buffer=await response.arrayBuffer();check(version,owner);text=await extractTextFromBuffer(buffer,resumeUrl.split('?')[0]);check(version,owner);localStorage.setItem('resumeFullText',text);
    }
    await generate(false,text);
   }catch(error:any){if(epoch.current===version&&identity.current===owner)options.current.setError(error.message||'Unable to load your script.');}
   finally{if(epoch.current===version&&identity.current===owner)options.current.setGenerating(false);}
  };void load();return()=>{epoch.current++;};
 },[enabled,ownerId]);
 async function start(){
  if(!ready||!ownerId){options.current.setError('Script access is still loading.');return false;}
  const owner=ownerId,version=epoch.current;
  try{const saved=await save(options.current.text,options.current.speed,false,version,owner);localStorage.setItem('teleprompterText',options.current.text);localStorage.setItem('teleprompterSpeed',String(options.current.speed));localStorage.setItem('careercast_jobDescription',saved.description??'');return true;}
  catch(error:any){if(epoch.current===version&&identity.current===owner)options.current.setError(error.message||'Unable to save your script.');return false;}
 }
 return {generate,start,ready};
}
