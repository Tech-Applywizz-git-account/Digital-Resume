import {z} from 'zod';
import type {AuthSql} from '../../repositories/auth.repository.js';
import {AppError,ConflictError,ValidationError} from '../../types/errors.js';
const eventNames=['page_load','play_intro','lets_talk','portfolio_click','pdf_download','session_end'] as const;
const payload=z.object({resume_id:z.string().trim().min(1).max(200),session_id:z.string().trim().min(1).max(128),event_type:z.enum(eventNames),duration_seconds:z.number().finite().min(0).max(2147483647).optional()}).strict();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Public anonymous engagement; no auth session or per-click duplicate writes. */
export class PublicTrackingService{
 constructor(private readonly database:AuthSql,private readonly country:(ip:string)=>Promise<string>){}
 async track(body:unknown,context:{ip:string;userAgent:string}){
  const parsed=payload.safeParse(body);if(!parsed.success)throw new ValidationError(parsed.error.flatten());
  const input=parsed.data;const result={success:true,event:input.event_type,session_id:input.session_id};
  if(!uuid.test(input.resume_id))return {...result,skipped:true};
  let country='Unknown';if(input.event_type==='page_load'){try{country=(await this.country(context.ip)).slice(0,100)||'Unknown';}catch{/* Geo failure must not discard engagement. */}}
  const end=input.event_type==='session_end';const duration=end?Math.round(input.duration_seconds??0):0;
  try{
   const saved=await this.database.query(`INSERT INTO public.resume_sessions
    (resume_id,session_id,ip_address,country,device,video_clicked,chat_opened,portfolio_clicked,pdf_downloaded,duration_seconds,started_at,ended_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),CASE WHEN $11 THEN now() ELSE NULL END)
    ON CONFLICT(session_id) DO UPDATE SET
     country=CASE WHEN coalesce(resume_sessions.country,'Unknown')='Unknown' AND EXCLUDED.country<>'Unknown' THEN EXCLUDED.country ELSE resume_sessions.country END,
     video_clicked=coalesce(resume_sessions.video_clicked,false) OR EXCLUDED.video_clicked,
     chat_opened=coalesce(resume_sessions.chat_opened,false) OR EXCLUDED.chat_opened,
     portfolio_clicked=coalesce(resume_sessions.portfolio_clicked,false) OR EXCLUDED.portfolio_clicked,
     pdf_downloaded=coalesce(resume_sessions.pdf_downloaded,false) OR EXCLUDED.pdf_downloaded,
     duration_seconds=greatest(coalesce(resume_sessions.duration_seconds,0),EXCLUDED.duration_seconds),
     ended_at=CASE WHEN $11 THEN greatest(resume_sessions.ended_at,EXCLUDED.ended_at) ELSE resume_sessions.ended_at END
    WHERE resume_sessions.resume_id=EXCLUDED.resume_id RETURNING id`,[
     input.resume_id.toLowerCase(),input.session_id,context.ip.slice(0,100),country,/Mobile/i.test(context.userAgent)?'Mobile':'Desktop',
     input.event_type==='play_intro',input.event_type==='lets_talk',input.event_type==='portfolio_click',input.event_type==='pdf_download',duration,end]);
   if(!saved.rows.length)throw new ConflictError('This visitor session belongs to another resume.');
  }catch(error){if(['42P01','42703','42P10','42501'].includes((error as {code?:string}).code??''))throw new AppError(503,'TRACKING_SETUP_REQUIRED','Tracking is temporarily unavailable.');throw error;}
  return {...result,...(end?{duration_seconds:duration}:{})};
 }
}
