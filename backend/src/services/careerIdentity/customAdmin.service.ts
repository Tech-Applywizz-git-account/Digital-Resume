import type {AuthSql} from '../../repositories/auth.repository.js';
import {withAuthSession} from '../../config/authQueryContext.js';
import {AppError,ConflictError,ForbiddenError} from '../../types/errors.js';
import {CareerIdentityAdminCore} from './customAdminCore.js';
export class CustomCareerIdentityAdminService {
 constructor(private database:AuthSql){}
 private async run<T>(token:string,work:(sql:AuthSql,core:CareerIdentityAdminCore,actor:string)=>Promise<T>){
  try{return await withAuthSession(this.database,token,async sql=>{
   const admins=await sql.query<{id:string}>(`SELECT u.id FROM public.auth_users u JOIN public.crm_admins a ON lower(btrim(a.email))=u.email WHERE u.id=public.current_auth_user_id() AND a.role IN ('admin','super_admin') FOR SHARE OF u,a`);
   if(admins.rows.length!==1)throw new ForbiddenError('Admin access required');return work(sql,new CareerIdentityAdminCore(sql),admins.rows[0].id);
  });}catch(error){const code=(error as {code?:string}).code;if(code==='40001')throw new ConflictError((error as Error).message);if(['42883','42P01','42703','42501'].includes(code??''))throw new AppError(503,'CI_ADMIN_SETUP_REQUIRED','Career Identity admin setup is incomplete. Apply the workflow database migration and retry.');throw error;}
 }
 list(token:string,filter:{workflowStatus?:string;status?:string;clarityStatus?:string}){return this.run(token,(_sql,core)=>core.listRequests(filter));}
 get(token:string,user:string,submission?:string){return this.run(token,async(_sql,core)=>{const data=await core.getRequest(user);if(submission&&submission!==data.submissionId)throw new ConflictError('The submission changed. Return to the request list and reopen it.');return data;});}
 autoFill(token:string,user:string,submission?:string){return this.run(token,(_sql,core)=>core.autoFillFromResume(user,submission));}
 update(token:string,user:string,body:Record<string,any>,submission?:string,expectedPending?:string|null){return this.run(token,async(sql,core,actor)=>{
  // Serialize legacy JSON saves and project migrations with other profile writers.
  await sql.query('SELECT id FROM public.profiles WHERE id=$1 FOR UPDATE',[user]);
  const project=(await sql.query<any>('SELECT * FROM public.career_identity_projects WHERE user_id=$1 FOR UPDATE',[user])).rows[0];
  if(expectedPending!==undefined&&(project?.pending_submission_id??null)!==expectedPending)throw new ConflictError('The pending submission changed. Reopen the request.');
  if(project?.pending_submission_id||project?.published_submission_id||submission||(project&&body.clarity)){
   if(!submission&&!project?.pending_submission_id&&!project?.published_submission_id)await core.getRequest(user);
   const data={...body,...(body.clarity?{clarity:{...body.clarity,clientPausedProjectId:null}}:{})};
   await sql.query('SELECT public.ci_admin_save($1::uuid,$2::uuid,$3::uuid,$4::jsonb)',[user,submission??null,actor,JSON.stringify(data)]);
   return core.getRequest(user);
  }
  await core.getRequest(user);return core.adminUpdateRequest(user,body);
 });}
}
