import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {beforeEach,afterEach,it,expect,vi} from 'vitest';import {EmailCorrectionService} from '../src/services/auth/emailCorrection.service.js';import {CustomAuthService} from '../src/services/auth/customAuth.service.js';import {AuthRepository} from '../src/repositories/auth.repository.js';
let db:PGlite,sql:any,auth:CustomAuthService,service:EmailCorrectionService,id:string,token:string;const mail=vi.fn();
beforeEach(async()=>{db=new PGlite();await db.exec(readFileSync(new URL('../migrations/auth/schema.sql',import.meta.url),'utf8'));await db.exec(`CREATE TABLE profiles(id uuid,email text UNIQUE);CREATE TABLE users(id uuid,email text,company_email text);CREATE TABLE crm_admins(email text PRIMARY KEY,role text);CREATE TABLE digital_resume_by_crm(email text PRIMARY KEY,user_id uuid,company_application_email text,payment_details jsonb,credits_remaining int);CREATE TABLE crm_job_requests(email text REFERENCES digital_resume_by_crm(email),user_id uuid);`);
 const adapt=(c:any):any=>({query:(q:string,v?:unknown[])=>c.query(q,v),transaction:(f:any)=>c.transaction((t:any)=>f(adapt(t)))});sql=adapt(db);auth=new CustomAuthService(new AuthRepository(sql));id=(await auth.createAccount(['admin'],{email:'old@example.com',password:'Original-Password!'})).id;await db.query("INSERT INTO profiles VALUES($1,'old@example.com');",[id]);await db.query("INSERT INTO users VALUES($1,'old@example.com',NULL)",[id]);await db.query("INSERT INTO digital_resume_by_crm VALUES('old@example.com',$1,'company@example.com','{\"crm_data\":{\"lead_id\":\"AWL-42\",\"phone_number\":\"+1 (555) 123-4567\"}}',7)",[id]);await db.query("INSERT INTO crm_job_requests VALUES('old@example.com',$1)",[id]);token=(await auth.login('old@example.com','Original-Password!','192.0.2.1')).token;mail.mockReset().mockResolvedValue(undefined);service=new EmailCorrectionService(sql,mail);
},30000);afterEach(async()=>db.close());
const input={awlId:'AWL-42',phoneNumber:'5551234567',newEmail:'new@example.com'};
it('requires cascade setup then changes login/business email atomically, preserving UUID/password/credits and revoking sessions',async()=>{
 await expect(service.correct(input,'192.0.2.2')).rejects.toMatchObject({code:'EMAIL_CORRECTION_SETUP_REQUIRED'});
 await db.exec(readFileSync(new URL('../migrations/auth/011_crm_email_update_cascade.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 const before=(await db.query('SELECT password_hash FROM auth_users')).rows[0].password_hash;expect(await service.correct(input,'192.0.2.3')).toMatchObject({emailStatus:'accepted'});
 expect((await db.query('SELECT id,email,password_hash FROM auth_users')).rows[0]).toEqual({id,email:'new@example.com',password_hash:before});expect((await db.query('SELECT email,credits_remaining FROM digital_resume_by_crm')).rows[0]).toEqual({email:'new@example.com',credits_remaining:7});expect((await db.query('SELECT email FROM crm_job_requests')).rows[0].email).toBe('new@example.com');expect(await auth.authenticate(token)).toBeNull();expect((await auth.login('new@example.com','Original-Password!','192.0.2.4')).user.id).toBe(id);expect(mail).toHaveBeenCalledTimes(1);
});
it('rejects bad proof and company-email collisions without changing either account',async()=>{
 await expect(service.correct({...input,phoneNumber:'0000000000'},'192.0.2.5')).rejects.toMatchObject({statusCode:400});const other=(await auth.createAccount(['admin'],{email:'other@example.com',password:'Other-Password!'})).id;await db.query("INSERT INTO users VALUES($1,'other@example.com','new@example.com')",[other]);
 await expect(service.correct(input,'192.0.2.6')).rejects.toMatchObject({statusCode:409});expect((await db.query('SELECT email FROM auth_users WHERE id=$1',[id])).rows[0].email).toBe('old@example.com');expect(mail).not.toHaveBeenCalled();
});
it('rolls back all changes on business constraint failure and rate-limits incorrect recovery proofs',async()=>{
 await db.exec(readFileSync(new URL('../migrations/auth/011_crm_email_update_cascade.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));await db.exec("ALTER TABLE profiles ADD CHECK(email<>'new@example.com')");await expect(service.correct(input,'192.0.2.7')).rejects.toBeDefined();expect((await db.query('SELECT email FROM auth_users')).rows[0].email).toBe('old@example.com');expect(mail).not.toHaveBeenCalled();
 for(let i=0;i<5;i++)await expect(service.correct({...input,phoneNumber:'wrong'},'192.0.2.8')).rejects.toBeDefined();await expect(service.correct(input,'192.0.2.8')).rejects.toMatchObject({statusCode:429});
});

it('HTTP requires an allowed origin and rejects unrecognized identity fields',async()=>{
 const {default:express}=await import('express');const {createServer}=await import('node:http');const {createEmailCorrectionRouter}=await import('../src/routes/v1/emailCorrection.routes.js');
 const app=express();app.use(express.json());app.use('/correction',createEmailCorrectionRouter(()=>service,{origins:['http://localhost:5173'],secureCookies:false}));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({error:{code:error.code}}));
 const server=createServer(app);await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{const address=server.address();if(!address||typeof address==='string')throw new Error('No address');const url=`http://127.0.0.1:${address.port}/correction`;
 const post=(body:any,origin:string)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
 expect((await post(input,'https://foreign.example')).status).toBe(403);expect((await post({...input,userId:id},'http://localhost:5173')).status).toBe(422);
 await db.exec(readFileSync(new URL('../migrations/auth/011_crm_email_update_cascade.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 expect((await post(input,'http://localhost:5173')).status).toBe(200);expect(mail).toHaveBeenCalledTimes(1);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

it('rechecks CRM proof after locking the identity before committing an email change',async()=>{
 await db.exec(readFileSync(new URL('../migrations/auth/011_crm_email_update_cascade.sql',import.meta.url),'utf8').replace(/ROLLBACK;\s*$/,'COMMIT;'));
 const racing={...sql,transaction:(work:any)=>sql.transaction((tx:any)=>work({...tx,query:async(query:string,values?:unknown[])=>{const result=await tx.query(query,values);if(query.includes('deleted_at FROM public.auth_users'))await tx.query("UPDATE digital_resume_by_crm SET payment_details=jsonb_set(payment_details,'{crm_data,phone_number}','\"0000000000\"')");return result;}}))};
 const correction=new EmailCorrectionService(racing,mail);await expect(correction.correct(input,'192.0.2.99')).rejects.toMatchObject({statusCode:400});expect((await db.query('SELECT email FROM auth_users')).rows[0].email).toBe('old@example.com');expect(mail).not.toHaveBeenCalled();
});
