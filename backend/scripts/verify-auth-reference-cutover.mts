import {EmailCorrectionService} from '../src/services/auth/emailCorrection.service.js';
import {PublicResumeService} from '../src/services/resume/publicResume.service.js';
import {OwnerBillingService} from '../src/services/profile/ownerBilling.service.js';
import {IntroductionService} from '../src/services/ai/introduction.service.js';
import {recordCustomLogin} from '../src/services/auth/loginActivity.js';
import { RecordingWriteService } from '../src/services/recording/recordingWrite.service.js';
import { ResumeWriteService } from '../src/services/resume/resumeWrite.service.js';
import { OwnerWorkspaceService } from '../src/services/profile/ownerWorkspace.service.js';
import { AdminAccountsService } from '../src/services/admin/adminAccounts.service.js';
import { randomUUID } from 'node:crypto';
import { CustomAuthService } from '../src/services/auth/customAuth.service.js';
import { AuthRepository } from '../src/repositories/auth.repository.js';
import { AdminCustomersService } from '../src/services/admin/adminCustomers.service.js';
/** Dev-only: execute both cutover scripts in one always-rolled-back transaction. */
import dotenv from 'dotenv';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAuthDatabase } from '../src/config/authDatabase.js';
dotenv.config({path:'.env',quiet:true});
let database:ReturnType<typeof createAuthDatabase>|undefined;
const rollback=new Error('ROLLBACK_ONLY');
try{
    if(process.env.NODE_ENV==='production')throw new Error('DEV_ONLY');
    database=createAuthDatabase(process.env.DATABASE_URL??'',process.env.DATABASE_SSL_MODE??'verify-full',false,process.env.DATABASE_CA_CERT);
    let before=0;let inside:any;let originalCreditFunction='';const prefix=`onboarding-smoke-${randomUUID()}`;const actorEmail=`${prefix}-admin@example.invalid`;const customerEmail=`${prefix}@example.invalid`;
    await database.sql.transaction(async sql=>{
        originalCreditFunction=(await sql.query<{definition:string}>("SELECT pg_get_functiondef('public.consume_credit_on_recording()'::regprocedure) AS definition")).rows[0].definition;
        before=(await sql.query<{n:number}>("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace")).rows[0].n;
        for(const file of ['005_repoint_auth_references.sql','006_replace_supabase_session_checks.sql','007_auth_account_provisioning.sql','008_existing_profile_fields.sql','009_atomic_recording_credits.sql','010_script_regeneration.sql','011_crm_email_update_cascade.sql']){
            const source=readFileSync(new URL(`../migrations/auth/${file}`,import.meta.url),'utf8');
            assert(source.trimEnd().endsWith('ROLLBACK;'));
            await sql.query(source.replace(/^BEGIN;$/m,'').replace(/ROLLBACK;\s*$/,''));
        }
        inside=(await sql.query<{old_fks:number;old_functions:number;old_policies:number}>(`SELECT
            (SELECT count(*)::int FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace) AS old_fks,
            (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p') AND (p.prosrc ~ 'auth[.]' OR p.prosrc ~ 'request[.]jwt')) AS old_functions,
            (SELECT count(*)::int FROM pg_policies WHERE schemaname='public' AND (coalesce(qual,'') ~ 'auth[.]|request[.]jwt' OR coalesce(with_check,'') ~ 'auth[.]|request[.]jwt')) AS old_policies`)).rows[0];
        assert.deepEqual(inside,{old_fks:0,old_functions:0,old_policies:0});
        assert.equal((await sql.query<{id:string|null}>('SELECT public.current_auth_user_id() AS id')).rows[0].id,null);
        const auth=new CustomAuthService(new AuthRepository(sql));
        await auth.createAccount(['admin'],{email:actorEmail,password:'Synthetic-Admin-Password!'});
        await sql.query("INSERT INTO public.crm_admins(email,role) VALUES($1,'admin')",[actorEmail]);
        const login=await auth.login(actorEmail,'Synthetic-Admin-Password!','192.0.2.100');
        let emails=0;
        const customers=new AdminCustomersService(sql,{async lookupName(){return 'Synthetic CRM Name';},async sendAccessEmail(){emails++;}});
        const account=await customers.addCustomer(login.token,customerEmail);
        assert.equal(account.isNewUser,true);assert.equal(account.emailStatus,'accepted');assert.equal(emails,1);
        const linked=await sql.query<{credits_remaining:number;user_id:string}>('SELECT credits_remaining,user_id FROM public.digital_resume_by_crm WHERE email=$1',[customerEmail]);
        assert.equal(linked.rows[0].credits_remaining,4);assert.equal(linked.rows[0].user_id,account.userId);
        assert.equal((await sql.query<{n:number}>('SELECT count(*)::int AS n FROM public.users WHERE id=$1',[account.userId])).rows[0].n,1);
        await sql.query('INSERT INTO public.profiles(id,email,credits_remaining) VALUES($1,$2,2)',[account.userId,customerEmail]);
        await customers.setCredits(login.token,customerEmail,8);await customers.setCredits(login.token,customerEmail,8);
        assert.equal((await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.digital_resume_by_crm WHERE email=$1',[customerEmail])).rows[0].credits_remaining,8);
        assert.equal((await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.profiles WHERE id=$1',[account.userId])).rows[0].credits_remaining,8);
        const customerLogin=await auth.login(customerEmail,'Applywizz@123','192.0.2.102');
        const ownerWorkspace=new OwnerWorkspaceService(sql,{async lookupExternal(){return null;},resolveVideo(path){return path;}});
        assert.equal((await ownerWorkspace.getProfile(customerLogin.token)).email,customerEmail);
        await ownerWorkspace.updateProfile(customerLogin.token,{firstName:'Synthetic',phone:'000',bio:'Rollback-only test'});
        assert.equal((await ownerWorkspace.getProfile(customerLogin.token)).phone,'000');
        assert.equal((await ownerWorkspace.getPlan(customerLogin.token)).credits,8);
        assert.equal((await ownerWorkspace.getTier(customerLogin.token)).tier,'digital_resume');
        assert.equal((await ownerWorkspace.getWorkspace(customerLogin.token)).careercasts.length,0);
        assert.equal((await ownerWorkspace.getHistory(customerLogin.token)).length,0);
        const accounts=new AdminAccountsService(sql);
        const adminEmail=`${prefix}-new-admin@example.invalid`;
        const added=await accounts.addAccount(login.token,{email:adminEmail,password:'Synthetic-New-Admin!',role:'admin'});
        assert.equal(added.role,'admin');
        const adminLogin=await auth.login(adminEmail,'Synthetic-New-Admin!','192.0.2.101');
        assert.equal(await accounts.getRole(adminLogin.token),'admin');
        await sql.query("UPDATE public.crm_admins SET role='super_admin' WHERE email=$1",[actorEmail]);
        await accounts.changeRole(login.token,adminEmail,'super_admin');assert.equal(await accounts.getRole(adminLogin.token),'super_admin');
        await accounts.changeRole(login.token,adminEmail,'admin');assert.equal(await accounts.getRole(adminLogin.token),'admin');
        const writes=new ResumeWriteService(sql,{
            async uploadFile(_bucket,path){return path;},async removeFile(){},resolvePublicUrl(path,bucket){return `https://storage.example.invalid/${bucket}/${path}`;},
        });
        const regularId=randomUUID();
        const createInput={jobTitle:'Synthetic regular draft',jobDescription:'Rollback-only description',requestId:regularId};
        assert.equal((await writes.createJobRequest(login.token,createInput)).id,regularId);
        assert.equal((await writes.createJobRequest(login.token,createInput)).id,regularId);
        assert.equal((await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.profiles WHERE email=$1',[actorEmail])).rows[0].credits_remaining,3);
        const crmDraft=await writes.createJobRequest(customerLogin.token,{jobTitle:'Synthetic CRM draft',jobDescription:'Rollback-only description'});
        const pdf=Buffer.from('%PDF-1.7\nSynthetic rollback-only test');
        await writes.uploadResume(customerLogin.token,{jobRequestId:crmDraft.id,fileBuffer:pdf,originalName:'Synthetic.pdf',mimeType:'application/pdf'});
        await sql.query("UPDATE public.crm_job_requests SET application_status='recorded' WHERE id=$1",[crmDraft.id]);
        await writes.uploadResume(customerLogin.token,{jobRequestId:crmDraft.id,fileBuffer:pdf,originalName:'Replacement.pdf',mimeType:'application/pdf',replace:true});
        await writes.updateDescription(customerLogin.token,crmDraft.id,'Updated synthetic description');
        assert.equal((await sql.query<{application_status:string}>('SELECT application_status FROM public.crm_job_requests WHERE id=$1',[crmDraft.id])).rows[0].application_status,'recorded');
        assert.equal((await sql.query<{n:number}>('SELECT count(*)::int AS n FROM public.crm_resumes WHERE email=$1',[customerEmail])).rows[0].n,1);
        assert.equal((await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.digital_resume_by_crm WHERE email=$1',[customerEmail])).rows[0].credits_remaining,8);
        const recordings=new RecordingWriteService(sql,{
            async uploadFile(_bucket,path){return path;},async removeFile(){},resolvePublicUrl(path,bucket){return `https://storage.example.invalid/${bucket}/${path}`;},
        });
        const video=Buffer.from([0x1a,0x45,0xdf,0xa3,0x81,0x01,0x02,0x03]);
        const regularRecording={jobRequestId:regularId,requestId:randomUUID(),expectedRef:null,fileBuffer:video,mimeType:'video/webm',durationSeconds:12};
        const regularSaved=await recordings.uploadRecording(login.token,regularRecording);
        assert.equal(regularSaved.credits,2);assert.deepEqual(await recordings.uploadRecording(login.token,regularRecording),regularSaved);
        const crmRecording={...regularRecording,jobRequestId:crmDraft.id,requestId:randomUUID()};
        const crmSaved=await recordings.uploadRecording(customerLogin.token,crmRecording);assert.equal(crmSaved.credits,7);
        assert.deepEqual(await recordings.uploadRecording(customerLogin.token,crmRecording),crmSaved);
        const replacement=await recordings.uploadRecording(customerLogin.token,{...crmRecording,requestId:randomUUID(),expectedRef:crmSaved.videoUrl});
        assert.equal(replacement.credits,7);assert.notEqual(replacement.videoUrl,crmSaved.videoUrl);
        assert.equal((await sql.query<{credits_remaining:number}>('SELECT credits_remaining FROM public.profiles WHERE id=$1',[account.userId])).rows[0].credits_remaining,8);
        const script=await writes.getScript(login.token,regularId);
        const savedScript=await writes.saveScript(login.token,regularId,{script:'Synthetic introduction',speed:1.2,regenerate:true,expectedDescription:script.description});
        assert.equal(savedScript.regenerateCount,1);assert.equal(savedScript.description,'[[SPEED:1.2]] Synthetic introduction');
        await writes.saveScript(login.token,regularId,{script:'Synthetic introduction',speed:1.3,regenerate:false,expectedDescription:savedScript.description});
        await recordCustomLogin(sql,customerLogin.token);
        assert.notEqual((await sql.query('SELECT last_login FROM public.users WHERE id=$1',[account.userId])).rows[0].last_login,null);
        const introductions=new IntroductionService(sql,{async generate(){return {text:'Synthetic introduction',usage:{prompt_tokens:3,completion_tokens:4,total_tokens:7},model:'synthetic'};}});
        assert.deepEqual(await introductions.generate(customerLogin.token,{prompt:'Synthetic prompt only',taskType:'generate_introduction'}),{introduction:'Synthetic introduction'});
        await writes.savePortfolio(customerLogin.token,crmDraft.id,'https://synthetic.example.invalid/portfolio');
        const publicResumes=new PublicResumeService(sql,{async lookupExternal(){return null;},resolveAsset(path,bucket){return `https://storage.example.invalid/${bucket}/${path}`;}});
        const publicResume=await publicResumes.resolve(crmDraft.id);assert.equal(publicResume.userId,account.userId);assert.equal(publicResume.portfolioUrl,'https://synthetic.example.invalid/portfolio');assert.equal(publicResume.videoUrl,replacement.videoUrl);
        const analytics=await ownerWorkspace.getAnalytics(customerLogin.token,'all','7d');assert.equal(analytics.ownerId,account.userId);assert.deepEqual(analytics.events,[]);
        const billing=await new OwnerBillingService(sql).getBilling(customerLogin.token);assert.equal(billing.credits,7);
        const awl=`${prefix}-awl`;await sql.query('UPDATE public.digital_resume_by_crm SET payment_details=$2::jsonb WHERE user_id=$1',[account.userId,JSON.stringify({crm_data:{lead_id:awl,phone_number:'+1 (555) 123-4567'}})]);
        const correction=new EmailCorrectionService(sql,async()=>{});const corrected=`${prefix}-corrected@example.invalid`;
        const originalHash=(await sql.query('SELECT password_hash FROM public.auth_users WHERE id=$1',[account.userId])).rows[0].password_hash;
        assert.equal((await correction.correct({awlId:awl,phoneNumber:'5551234567',newEmail:corrected},'192.0.2.150')).emailStatus,'accepted');
        assert.equal((await sql.query('SELECT password_hash FROM public.auth_users WHERE id=$1',[account.userId])).rows[0].password_hash,originalHash);assert.equal(await auth.authenticate(customerLogin.token),null);
        assert.equal((await sql.query('SELECT email FROM public.crm_job_requests WHERE id=$1',[crmDraft.id])).rows[0].email,corrected);
        assert.equal(typeof (await accounts.businessOverview(login.token)).totals.total,'number');
        throw rollback;
    }).catch(error=>{if(error!==rollback)throw error;});
    const after=(await database.sql.query<{n:number}>("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass AND connamespace='public'::regnamespace")).rows[0].n;
    assert.equal(after,before);
    assert.equal((await database.sql.query<{definition:string}>("SELECT pg_get_functiondef('public.consume_credit_on_recording()'::regprocedure) AS definition")).rows[0].definition,originalCreditFunction);
    const retained=await database.sql.query<{n:number}>(`SELECT (SELECT count(*) FROM public.auth_users WHERE email LIKE $3)+
        (SELECT count(*) FROM public.digital_resume_by_crm WHERE email=$1)+
        (SELECT count(*) FROM public.crm_admins WHERE email=$2 OR email LIKE $3)+
        (SELECT count(*) FROM public.users WHERE email LIKE $3)+
        (SELECT count(*) FROM public.profiles WHERE email LIKE $3)+
        (SELECT count(*) FROM public.job_requests WHERE email LIKE $3)+
        (SELECT count(*) FROM public.crm_job_requests WHERE email LIKE $3)+
        (SELECT count(*) FROM public.crm_resumes WHERE email LIKE $3)+
        (SELECT count(*) FROM public.recordings WHERE email LIKE $3)+
        (SELECT count(*) FROM public.crm_recordings WHERE email LIKE $3)+
        (SELECT count(*) FROM public.portfolio_settings WHERE email LIKE $3) AS n`,[customerEmail,actorEmail,prefix+'%']);
    assert.equal(Number(retained.rows[0].n),0);
    console.log(JSON.stringify({ok:true,originalPublicForeignKeys:before,duringDryRun:inside,afterRollbackPublicForeignKeys:after,persistedChanges:false,onboardingAndManualCreditChecks:true,adminAccountAndRoleChecks:true,ownerProfileWorkspaceChecks:true,resumeWriteChecks:true,recordingAndCreditChecks:true,creditTriggerRestored:true,scriptAndLoginActivityChecks:true,publicResumeAndPortfolioChecks:true,ownerAnalyticsAndBillingChecks:true,emailCorrectionChecks:true,aiProviderMocked:true,realStorageObjectsCreated:0,realEmailsSent:0,syntheticRowsPersisted:0}));
}catch(error:any){console.log(JSON.stringify({ok:false,code:typeof error.code==='string'?error.code:'CUTOVER_CHECK_FAILED'}));process.exitCode=1;}
finally{await database?.close();}
