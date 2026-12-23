/** Loopback-only disposable S3 emulator. Never use this process for production data. */
import S3rver from 's3rver';import {mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';
const directory=fileURLToPath(new URL('../../.migration-local/s3-data/',import.meta.url));await mkdir(directory,{recursive:true,mode:0o700});
const cors='<CORSConfiguration><CORSRule><AllowedOrigin>http://localhost:5174</AllowedOrigin><AllowedOrigin>http://127.0.0.1:5174</AllowedOrigin><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader><ExposeHeader>Content-Range</ExposeHeader><ExposeHeader>Accept-Ranges</ExposeHeader></CORSRule></CORSConfiguration>';
const server=new S3rver({address:'127.0.0.1',port:9100,directory,silent:true,allowMismatchedSignatures:false,vhostBuckets:false,configureBuckets:[{name:'careercast-local',configs:[cors]}]});
await server.run();console.log('Local S3 emulator http://127.0.0.1:9100, bucket careercast-local. Dummy credentials: S3RVER / S3RVER.');
for(const signal of ['SIGINT','SIGTERM']as const)process.once(signal,()=>{void server.close().finally(()=>process.exit(0));});
