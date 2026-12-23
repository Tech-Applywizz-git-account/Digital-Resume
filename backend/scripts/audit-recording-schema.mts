/** Read-only catalog audit; prints no account data or credentials. */
import dotenv from 'dotenv';
import {createAuthDatabase} from '../src/config/authDatabase.js';
dotenv.config({path:'.env',quiet:true});
const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',process.env.NODE_ENV==='production',process.env.DATABASE_CA_CERT);
try {
 console.log(JSON.stringify((await db.sql.query(`SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('recordings','crm_recordings') ORDER BY table_name,ordinal_position`)).rows));
 console.log(JSON.stringify((await db.sql.query(`SELECT c.relname,t.tgname,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE t.tgrelid IN ('public.recordings'::regclass,'public.crm_recordings'::regclass) AND NOT t.tgisinternal`)).rows));
 console.log(JSON.stringify((await db.sql.query(`SELECT pg_get_functiondef('public.consume_credit_on_recording()'::regprocedure) AS definition`)).rows));
 console.log(JSON.stringify((await db.sql.query(`SELECT id,file_size_limit,allowed_mime_types FROM storage.buckets WHERE id IN ('recordings','CRM_users_recordings')`)).rows));
} catch {console.error('Recording catalog audit failed; check local database configuration.');process.exitCode=1;}finally{await db.close();}
