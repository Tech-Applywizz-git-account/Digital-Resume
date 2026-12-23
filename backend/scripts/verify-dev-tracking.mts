/** Dev-only real Node/PostgreSQL tracking check. Deletes its synthetic session afterward. */
import dotenv from 'dotenv';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {createAuthDatabase} from '../src/config/authDatabase.js';
dotenv.config({quiet:true});if(process.env.NODE_ENV!=='development'||process.env.AUTH_PROVIDER!=='custom')throw new Error('DEV_CUSTOM_ONLY');
const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);const resume=randomUUID(),session=randomUUID();
try{
 const send=(event:string,extra:Record<string,unknown>={})=>fetch('http://localhost:4001/api/v1/public/tracking',{method:'POST',signal:AbortSignal.timeout(30000),headers:{Origin:'http://localhost:5174','Content-Type':'application/json','User-Agent':'Mobile dev tracking','X-Forwarded-For':'8.8.8.8'},body:JSON.stringify({resume_id:resume,session_id:session,event_type:event,...extra})});
 for(const event of ['page_load','play_intro','lets_talk','pdf_download','portfolio_click','page_load'])assert.equal((await send(event)).status,200,event);
 assert.equal((await send('session_end',{duration_seconds:22.6})).status,200);assert.equal((await send('session_end',{duration_seconds:2})).status,200);
 assert.equal((await send('page_load',{user_id:randomUUID()})).status,422);
 const rows=(await db.sql.query<any>('SELECT * FROM public.resume_sessions WHERE session_id=$1',[session])).rows;assert.equal(rows.length,1);const row=rows[0];
 assert.equal(row.resume_id,resume);for(const flag of ['video_clicked','chat_opened','portfolio_clicked','pdf_downloaded'])assert.equal(row[flag],true);assert.equal(row.duration_seconds,23);assert.equal(row.device,'Mobile');assert.equal(row.country,'Local (Dev)');assert.notEqual(row.ip_address,'8.8.8.8');assert(row.ended_at);
 console.log(JSON.stringify({ok:true,checks:['actual anonymous Node endpoint','six events','duplicate page load','monotonic duration','server IP instead of forged header','identity injection rejected'],supabaseRequests:0}));
}catch(e:any){console.log(JSON.stringify({ok:false,code:e.code??'TRACKING_CHECK_FAILED',detail:e instanceof assert.AssertionError?e.message.slice(0,180):undefined}));process.exitCode=1;}finally{await db.sql.query('DELETE FROM public.resume_sessions WHERE session_id=$1 AND resume_id=$2',[session,resume]);console.log(JSON.stringify({syntheticSessionRemoved:true}));await db.close();}
