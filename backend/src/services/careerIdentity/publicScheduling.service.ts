import type {AuthSql} from '../../repositories/auth.repository.js';import {NotFoundError,ValidationError} from '../../types/errors.js';
interface ProfileReader{publicProfile(id:string):Promise<any>}
export class PublicSchedulingService{
 constructor(private database:AuthSql,private profiles:ProfileReader){}
 async schedule(castId:string,input:{hrEmail:string;meetingTime:string;meetingLink:string}){
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.hrEmail)||input.hrEmail.length>254||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input.meetingTime)||!Number.isFinite(Date.parse(input.meetingTime)))throw new ValidationError({message:'Provide a valid interview email and time.'});
  try{const url=new URL(input.meetingLink);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||input.meetingLink.length>8192)throw new Error();}catch{throw new ValidationError({message:'Provide an HTTP or HTTPS meeting link.'});}
  const publicProfile=await this.profiles.publicProfile(castId);const owner=publicProfile.profile?.userId;if(!owner||publicProfile.tier!=='career_identity')throw new NotFoundError('Published profile');
  return this.database.transaction(async sql=>{
   const profile=(await sql.query<any>('SELECT to_jsonb(p) AS data FROM public.profiles p WHERE id=$1 FOR SHARE',[owner])).rows[0]?.data;
   const project=(await sql.query<any>('SELECT published_submission_id FROM public.career_identity_projects WHERE user_id=$1 FOR SHARE',[owner])).rows[0];
   if(!profile?.email||profile.tier!=='career_identity'||(!project?.published_submission_id&&profile.career_identity_data?.status!=='published'))throw new NotFoundError('Published profile');
   const result=await sql.query<{id:string}>(`INSERT INTO public.scheduled_calls(candidate_email,candidate_name,hr_email,meeting_time,meeting_link) VALUES($1,$2,$3,$4,$5) RETURNING id`,[profile.email,profile.full_name||profile.first_name||publicProfile.derived?.candidateName||'Candidate',input.hrEmail.trim().toLowerCase(),input.meetingTime,input.meetingLink]);
   await sql.query('INSERT INTO public.notifications(user_email,is_read,message) VALUES($1,false,$2)',[profile.email,`New interview scheduled with HR (${input.hrEmail.trim().toLowerCase()}) for ${input.meetingTime.slice(0,10)}.`]);
   return {id:result.rows[0].id};
  });
 }
}
