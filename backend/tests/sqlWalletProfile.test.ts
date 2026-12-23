import {PGlite} from '@electric-sql/pglite';import {it,expect} from 'vitest';import {SqlWalletProfileService} from '../src/services/wallet/sqlWalletProfile.service.js';
it('uses published profile metadata for wallets and rejects a revoked publication',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE TABLE profiles(id uuid,full_name text,email text,tier text,career_identity_data jsonb);CREATE TABLE career_identity_projects(id uuid,user_id uuid,published_submission_id uuid);CREATE TABLE career_identity_submissions(id uuid,project_id uuid,content jsonb,source_cast_id uuid);`);
 const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',cast='11111111-1111-4111-8111-111111111111';await db.query("INSERT INTO profiles VALUES($1,'Candidate','owner@example.com','career_identity','{\"status\":\"published\",\"content\":{\"hero\":{\"fullName\":\"Hero Name\"}}}')",[owner]);
 const adapt=(client:any):any=>({query:(q:string,v?:unknown[])=>client.query(q,v),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});
 const published={tier:'career_identity',profile:{userId:owner,status:'published',content:{hero:{fullName:'Hero Name'}}},derived:{candidateName:'Candidate',email:'owner@example.com',jobTitle:'Engineer',resumeUrl:'https://files.example/resume.pdf',videoUrl:'https://files.example/video.webm',portfolioUrl:'https://portfolio.example'}};
 const service=new SqlWalletProfileService(adapt(db),{async publicProfile(){return published;},async getProfile(){throw new Error('Private fallback should not run');}});
 expect((await service.load(cast)).data).toMatchObject({fullName:'Hero Name',email:'owner@example.com',castId:cast,resumeUrl:'https://files.example/resume.pdf'});
 await db.exec("UPDATE profiles SET career_identity_data='{}'");await expect(service.load(cast)).rejects.toMatchObject({statusCode:404});
 }finally{await db.close();}
});
