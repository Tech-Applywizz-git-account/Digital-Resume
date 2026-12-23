import type { AuthSql } from '../../repositories/auth.repository.js';
import { withAuthSession } from '../../config/authQueryContext.js';
import { readOwner } from '../../repositories/ownerAccess.js';
import { AppError,ValidationError } from '../../types/errors.js';
export interface DirectoryContact {companyName:string;email:string}
/** Shared directory: authenticated users may read only company/email fields. */
export class OwnerDirectoryService {
 constructor(private readonly database:AuthSql){}
 async read(token:string,company?:string):Promise<DirectoryContact[]>{
  if(company!==undefined&&(typeof company!=='string'||!company.trim()||company.length>500))throw new ValidationError({message:'Provide a company name of at most 500 characters.'});
  try{return await withAuthSession(this.database,token,async sql=>{
   await readOwner(sql);
   // JSON projection accommodates the imported directory's varying column labels without exposing unrelated fields.
   const rows=(await sql.query<{companyName:string;email:string}>(`SELECT c.value AS "companyName",COALESCE(e.value,'') AS email
    FROM public."HR_emails" h
    CROSS JOIN LATERAL(SELECT value FROM jsonb_each_text(to_jsonb(h)) WHERE lower(key) LIKE '%company%' ORDER BY CASE WHEN lower(key)='company name' THEN 0 ELSE 1 END,key LIMIT 1)c
    LEFT JOIN LATERAL(SELECT value FROM jsonb_each_text(to_jsonb(h)) WHERE lower(key) LIKE '%email%' ORDER BY key LIMIT 1)e ON true
    WHERE btrim(c.value)<>'' AND ($1::text IS NULL OR lower(btrim(c.value))=lower(btrim($1)))
    ORDER BY c.value,e.value`,[company??null])).rows;
   return rows.map(row=>({companyName:row.companyName.trim(),email:row.email.trim()}));
  });}catch(error){if(['42P01','42703'].includes((error as {code?:string}).code??''))throw new AppError(503,'DIRECTORY_SCHEMA_SETUP_REQUIRED','The HR directory is not configured.');throw error;}
 }
}
