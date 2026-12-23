import {PGlite} from '@electric-sql/pglite';import {beforeEach,afterEach,expect,it} from 'vitest';
import {CrmReconciliationService} from '../src/services/crm/crmReconciliation.service.js';
let db:PGlite;let sql:any;const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
beforeEach(async()=>{db=new PGlite();await db.exec(`CREATE TABLE auth_users(id uuid PRIMARY KEY,email text UNIQUE,password_hash text,status text,email_verified_at timestamptz,disabled_until timestamptz,deleted_at timestamptz);CREATE TABLE users(id uuid,email text,company_email text);CREATE TABLE profiles(id uuid,email text,credits_remaining integer);CREATE TABLE digital_resume_by_crm(email text,user_id uuid,company_application_email text,credits_remaining integer,payment_details jsonb);INSERT INTO auth_users VALUES('${owner}','existing@example.com','original-hash','active',now(),NULL,NULL);INSERT INTO users VALUES('${owner}','existing@example.com','work@example.com');INSERT INTO profiles VALUES('${owner}','existing@example.com',7);INSERT INTO digital_resume_by_crm VALUES('existing@example.com','${owner}','work@example.com',7,'{"manual":true}');`);const adapt=(client:any):any=>({query:(q:string,v?:unknown[])=>client.query(q,v),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});sql=adapt(db);},30000);
afterEach(async()=>{await db.close();});
it('reports linked and manual-onboarding candidates without creating users, resetting passwords or changing credits',async()=>{
 const service=new CrmReconciliationService(sql);const report=await service.run(async()=>[{email:' EXISTING@example.com ',digital_resume_sale_value:'99'},{email:'new@example.com',digital_resume_sale_value:100},{email:'unpaid@example.com',digital_resume_sale_value:0}]);
 expect(report).toMatchObject({status:'completed',mode:'reconcile_only',counts:{already_linked:1,needs_admin_add:1,not_paid:1},writes:0});
 expect((await db.query('SELECT email,password_hash FROM auth_users')).rows).toEqual([{email:'existing@example.com',password_hash:'original-hash'}]);expect((await db.query('SELECT credits_remaining,payment_details FROM digital_resume_by_crm')).rows).toEqual([{credits_remaining:7,payment_details:{manual:true}}]);expect((await db.query('SELECT credits_remaining FROM profiles')).rows).toEqual([{credits_remaining:7}]);
});
it('quarantines duplicate sources, aliases, invalid records and restricted accounts instead of merging',async()=>{
 await db.exec("UPDATE auth_users SET status='disabled';");const report=await new CrmReconciliationService(sql).run(async()=>[{email:'existing@example.com',digital_resume_sale_value:1},{email:'work@example.com',digital_resume_sale_value:1},{email:'dup@example.com',digital_resume_sale_value:1},{email:'DUP@example.com',digital_resume_sale_value:2},{email:'invalid',digital_resume_sale_value:1},{email:'bad-amount@example.com',digital_resume_sale_value:'oops'}]);
 expect(report.counts).toMatchObject({restricted_account:1,needs_review:1,duplicate_source_email:1,invalid_record:2});expect(report.entries.find(e=>e.email==='work@example.com')?.reason).toBe('company_email_requires_review');
});
it('fails the complete report on source failure and succeeds on a later independent run without a persisted checkpoint',async()=>{
 const service=new CrmReconciliationService(sql);await expect(service.run(async()=>{throw new Error('Source failed');})).rejects.toThrow('Source failed');expect((await service.run(async()=>[])).status).toBe('completed');expect((await db.query('SELECT count(*)::int AS n FROM auth_users')).rows[0].n).toBe(1);
});
it('does not fetch source data when another worker holds the database lock',async()=>{
 let fetched=false;const locked:any={transaction:async(work:any)=>work({query:async()=>({rows:[{locked:false}]})})};const result=await new CrmReconciliationService(locked).run(async()=>{fetched=true;return[];});expect(result.status).toBe('already_running');expect(fetched).toBe(false);
});
it('refuses oversized or non-array snapshots rather than silently processing a partial source',async()=>{
 const service=new CrmReconciliationService(sql,2);await expect(service.run(async()=>[{},{},{}])).rejects.toMatchObject({code:'CRM_SOURCE_LIMIT'});await expect(service.run(async()=>({data:[]}) as any)).rejects.toMatchObject({code:'CRM_SOURCE_INVALID'});
});
it('flags a stale CRM primary-email link even when its alias points to the same account UUID',async()=>{
 await db.exec("UPDATE digital_resume_by_crm SET email='old@example.com',company_application_email='existing@example.com'");const report=await new CrmReconciliationService(sql).run(async()=>[{email:'existing@example.com',digital_resume_sale_value:1}]);expect(report.entries).toEqual([{email:'existing@example.com',status:'needs_review',reason:'company_email_requires_review'}]);
});
