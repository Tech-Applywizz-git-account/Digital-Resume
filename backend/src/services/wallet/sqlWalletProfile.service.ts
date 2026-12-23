import type {AuthSql} from '../../repositories/auth.repository.js';import {NotFoundError} from '../../types/errors.js';import {buildWalletCardData,walletAvailability} from './walletMetadata.js';
interface Profiles{publicProfile(id:string):Promise<any>;getProfile(token:string,id:string):Promise<any>}
export class SqlWalletProfileService{
 constructor(private database:AuthSql,private profiles:Profiles){}
 async load(castId:string,token?:string){
  let result=await this.profiles.publicProfile(castId),privateOwner=false;
  if(!result.profile&&token){result=await this.profiles.getProfile(token,castId);privateOwner=true;}
  if(result.tier!=='career_identity'||!result.profile?.userId)throw new NotFoundError('Career Identity profile');
  return this.database.transaction(async sql=>{
   const profile=(await sql.query<any>('SELECT * FROM public.profiles WHERE id=$1',[result.profile.userId])).rows[0];
   const project=(await sql.query<any>('SELECT * FROM public.career_identity_projects WHERE user_id=$1',[result.profile.userId])).rows[0];
   if(!profile||profile.tier!=='career_identity')throw new NotFoundError('Career Identity profile');
   if(!privateOwner&&!project?.published_submission_id&&profile.career_identity_data?.status!=='published')throw new NotFoundError('Published profile');
   if(result.profile.submissionId&&result.profile.submissionId!==project?.published_submission_id)throw new NotFoundError('Published profile');
   const version=project?.published_submission_id?(await sql.query<any>('SELECT * FROM public.career_identity_submissions WHERE id=$1 AND project_id=$2',[project.published_submission_id,project.id])).rows[0]:null;
   const source=version?.source_cast_id??result.profile.resumeId??castId;
   let record:any={job_title:result.derived?.jobTitle};
   for(const table of ['crm_job_requests','job_requests']){
    const exists=(await sql.query<{present:boolean}>('SELECT to_regclass($1) IS NOT NULL AS present',[`public.${table}`])).rows[0]?.present;
    if(exists){const row=(await sql.query<any>(`SELECT * FROM public.${table} WHERE id=$1`,[source])).rows[0];if(row&&row.user_id===profile.id){record=row;break;}}
   }
   const assets={resumeUrl:result.derived?.resumeUrl??null,videoUrl:result.derived?.videoUrl??null,portfolioUrl:result.derived?.portfolioUrl??null};
   return {data:buildWalletCardData(castId,record,profile.id,profile,project,version,assets,'/api/v1/public/career-identity'),status:walletAvailability(version?.content??profile.career_identity_data??{})};
  });
 }
}
