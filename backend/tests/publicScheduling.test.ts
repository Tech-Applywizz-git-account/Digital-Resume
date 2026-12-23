import {PGlite} from '@electric-sql/pglite';import {it,expect} from 'vitest';
import {PublicSchedulingService} from '../src/services/careerIdentity/publicScheduling.service.js';
it('derives candidate identity from the published profile and commits call/notification together',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE TABLE profiles(id uuid,email text,full_name text,tier text,career_identity_data jsonb);CREATE TABLE career_identity_projects(user_id uuid,published_submission_id uuid);CREATE TABLE scheduled_calls(id uuid DEFAULT gen_random_uuid(),candidate_email text,candidate_name text,hr_email text,meeting_time timestamptz,meeting_link text);CREATE TABLE notifications(user_email text,is_read boolean,message text);`);
 const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';await db.query("INSERT INTO profiles VALUES($1,'owner@example.com','Candidate','career_identity','{\"status\":\"published\"}')",[owner]);
 const adapt=(client:any):any=>({query:(q:string,v?:unknown[])=>client.query(q,v),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});const service=new PublicSchedulingService(adapt(db),{async publicProfile(){return {profile:{userId:owner},derived:{candidateName:'Candidate'},tier:'career_identity'};}});
 const input={hrEmail:'hr@example.com',meetingTime:'2026-12-20T10:30',meetingLink:'https://meet.example/interview'};await service.schedule(owner,input);
 expect((await db.query('SELECT candidate_email,hr_email FROM scheduled_calls')).rows).toEqual([{candidate_email:'owner@example.com',hr_email:'hr@example.com'}]);expect((await db.query('SELECT user_email FROM notifications')).rows).toEqual([{user_email:'owner@example.com'}]);
 await db.exec('ALTER TABLE notifications ADD CHECK(is_read=true) NOT VALID');await expect(service.schedule(owner,input)).rejects.toBeDefined();expect((await db.query('SELECT count(*)::int AS n FROM scheduled_calls')).rows[0].n).toBe(1);
 await db.exec("UPDATE profiles SET career_identity_data='{}'");await expect(service.schedule(owner,input)).rejects.toMatchObject({statusCode:404});
 }finally{await db.close();}
});
