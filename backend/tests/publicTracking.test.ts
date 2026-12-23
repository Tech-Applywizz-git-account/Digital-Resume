import {PGlite} from '@electric-sql/pglite';import {beforeEach,afterEach,expect,it} from 'vitest';
import {PublicTrackingService} from '../src/services/analytics/publicTracking.service.js';
let db:PGlite;let service:PublicTrackingService;const a='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',sid='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
beforeEach(async()=>{db=new PGlite();await db.exec(`CREATE TABLE resume_sessions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),resume_id text NOT NULL,session_id text NOT NULL UNIQUE,ip_address text,country text,device text,video_clicked boolean DEFAULT false,chat_opened boolean DEFAULT false,portfolio_clicked boolean DEFAULT false,pdf_downloaded boolean DEFAULT false,duration_seconds integer DEFAULT 0,started_at timestamptz DEFAULT now(),ended_at timestamptz);`);const adapt=(client:any):any=>({query:(q:string,v?:unknown[])=>client.query(q,v),transaction:(work:any)=>client.transaction((tx:any)=>work(adapt(tx)))});service=new PublicTrackingService(adapt(db),async()=> 'INDIA');},30000);
afterEach(async()=>{await db.close();});
const input=(event_type:string,resume_id=a)=>({resume_id,session_id:sid,event_type});
it('preserves all six session events without duplicate rows, lost flags or decreasing duration on retries',async()=>{
 await service.track(input('page_load'),{ip:'192.0.2.1',userAgent:'Mobile test'});await service.track(input('page_load'),{ip:'192.0.2.1',userAgent:'Mobile test'});
 for(const event of ['play_intro','lets_talk','portfolio_click','pdf_download'])await service.track(input(event),{ip:'192.0.2.1',userAgent:'Mobile test'});
 await service.track({...input('session_end'),duration_seconds:42.6},{ip:'192.0.2.1',userAgent:''});await service.track({...input('session_end'),duration_seconds:2},{ip:'192.0.2.1',userAgent:''});
 const rows=(await db.query<any>('SELECT * FROM resume_sessions')).rows;expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({resume_id:a,session_id:sid,video_clicked:true,chat_opened:true,portfolio_clicked:true,pdf_downloaded:true,duration_seconds:43,country:'INDIA',device:'Mobile',ip_address:'192.0.2.1'});expect(rows[0].ended_at).not.toBeNull();
});
it('binds a session to its original resume and rejects cross-resume mutation',async()=>{
 await service.track(input('page_load'),{ip:'127.0.0.1',userAgent:''});await expect(service.track(input('pdf_download',b),{ip:'127.0.0.1',userAgent:''})).rejects.toMatchObject({statusCode:409});expect((await db.query<any>('SELECT pdf_downloaded FROM resume_sessions')).rows[0].pdf_downloaded).toBe(false);
});
it('validates bounded payloads and skips legacy synthetic identifiers without any insert',async()=>{
 expect(await service.track(input('page_load','profile'),{ip:'127.0.0.1',userAgent:''})).toMatchObject({success:true,skipped:true});
 for(const bad of [{...input('unknown')},{...input('page_load'),user_id:a},{...input('session_end'),duration_seconds:-1},{...input('session_end'),duration_seconds:2147483648},{...input('page_load'),session_id:'x'.repeat(129)}])await expect(service.track(bad,{ip:'127.0.0.1',userAgent:''})).rejects.toMatchObject({statusCode:422});expect((await db.query('SELECT * FROM resume_sessions')).rows).toHaveLength(0);
});
it('retains engagement if its request arrives before page_load and rolls back failed writes',async()=>{
 await service.track(input('play_intro'),{ip:'127.0.0.1',userAgent:''});await service.track(input('page_load'),{ip:'127.0.0.1',userAgent:''});expect((await db.query<any>('SELECT video_clicked FROM resume_sessions')).rows).toEqual([{video_clicked:true}]);
 await db.exec('ALTER TABLE resume_sessions ADD CHECK(pdf_downloaded=false)');await expect(service.track(input('pdf_download'),{ip:'127.0.0.1',userAgent:''})).rejects.toBeDefined();expect((await db.query<any>('SELECT pdf_downloaded FROM resume_sessions')).rows[0].pdf_downloaded).toBe(false);
});
it('HTTP accepts anonymous events with server IP, rejects foreign origins and client identity injection',async()=>{
 const {default:express}=await import('express');const {createServer}=await import('node:http');const {createPublicTrackingRouter}=await import('../src/routes/v1/publicTracking.routes.js');
 const app=express();app.use(express.json());app.use('/tracking',createPublicTrackingRouter(()=>service,['http://localhost:5174']));app.use((error:any,_req:any,res:any,_next:any)=>res.status(error.statusCode??500).json({code:error.code}));
 const server=createServer(app);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address();if(!address||typeof address==='string')throw new Error('Missing address');
 try{const send=(body:unknown,origin='http://localhost:5174')=>fetch(`http://127.0.0.1:${address.port}/tracking`,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Forwarded-For':'8.8.8.8',Authorization:'Bearer forged','User-Agent':'Mobile visitor'},body:JSON.stringify(body)});
 expect((await send(input('page_load'))).status).toBe(200);expect((await db.query<any>('SELECT ip_address,device FROM resume_sessions')).rows).toEqual([{ip_address:'127.0.0.1',device:'Mobile'}]);
 expect((await send(input('page_load'),'https://unrecognized.example')).status).toBe(403);expect((await send({...input('page_load'),user_id:a})).status).toBe(422);expect((await db.query('SELECT * FROM resume_sessions')).rows).toHaveLength(1);
 }finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}
});
