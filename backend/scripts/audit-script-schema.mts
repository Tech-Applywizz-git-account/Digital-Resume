/** Read-only catalog audit; no row data or configuration values are printed. */
import dotenv from 'dotenv';import {createAuthDatabase} from '../src/config/authDatabase.js';
dotenv.config({path:'.env',quiet:true});
const db=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',process.env.NODE_ENV==='production',process.env.DATABASE_CA_CERT);
try{
 console.log(JSON.stringify((await db.sql.query(`SELECT table_name,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND (table_name='azure_token_usage' OR (table_name IN ('job_requests','crm_job_requests') AND column_name IN ('regenerate_count','job_description')) OR (table_name='users' AND column_name='last_login')) ORDER BY table_name,ordinal_position`)).rows));
 console.log(JSON.stringify((await db.sql.query(`SELECT indexdef FROM pg_indexes WHERE schemaname='public' AND tablename='azure_token_usage'`)).rows));
}catch{console.error('Script schema audit failed.');process.exitCode=1;}finally{await db.close();}
