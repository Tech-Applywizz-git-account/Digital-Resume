import {open} from 'node:fs/promises';
import type {AuthSql} from '../repositories/auth.repository.js';
import {AppError} from '../types/errors.js';
function complete(value:unknown,maximum:number):unknown[]{
 if(!Array.isArray(value))throw new AppError(502,'CRM_SOURCE_INVALID','CRM snapshot must be a row array.');
 if(value.length>maximum)throw new AppError(502,'CRM_SOURCE_LIMIT','CRM snapshot exceeds its bound; a partial report is not allowed.');return value;
}
export async function readCrmFixture(path:string,maximum:number){
 const handle=await open(path,'r');try{const stat=await handle.stat();if(!stat.isFile()||stat.size>10*1024*1024)throw new AppError(422,'CRM_FIXTURE_LIMIT','Use a regular JSON fixture smaller than 10 MiB.');
 let value:unknown;try{value=JSON.parse(await handle.readFile('utf8'));}catch{throw new AppError(422,'CRM_SOURCE_INVALID','CRM fixture contains invalid JSON.');}return complete(value,maximum);
 }finally{await handle.close();}
}
/** Fixed source view/columns, parameterized bound and a separate read-only source connection. */
export async function readCrmPostgresSnapshot(source:AuthSql,maximum:number){
 return source.transaction(async sql=>{await sql.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  return complete((await sql.query('SELECT email,digital_resume_sale_value FROM public.client_digital_resume_view WHERE digital_resume_sale_value>0 ORDER BY lower(btrim(email)),email LIMIT $1',[maximum+1])).rows,maximum);
 });
}
const transient=new Set(['40001','40P01','55P03','57P01','08006','ECONNRESET','ETIMEDOUT']);
export async function runReconciliationWithRetry<T>(work:()=>Promise<T>,pause:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await work();}catch(error){if(attempt>=2||!transient.has((error as {code?:string}).code??''))throw error;await pause(250*2**attempt);}
 }
}
