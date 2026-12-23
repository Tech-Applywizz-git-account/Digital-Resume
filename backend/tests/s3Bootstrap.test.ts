import {spawnSync} from 'node:child_process';import {expect,it} from 'vitest';import {fileURLToPath} from 'node:url';
it('boots custom auth with S3 and no Supabase configuration or eager legacy client',()=>{
 const env={...process.env,AUTH_PROVIDER:'custom',STORAGE_PROVIDER:'s3',NODE_ENV:'development',S3_REGION:'us-east-1',S3_BUCKET:'careercast-local',S3_ASSET_BASE_URL:'http://localhost:4001/api/v1/assets',DOTENV_CONFIG_PATH:'/private/tmp/no-careercast-bootstrap-env'};
 for(const key of Object.keys(env))if(key.includes('SUPABASE'))delete (env as Record<string,unknown>)[key];
 const result=spawnSync(process.execPath,['--import','tsx','--input-type=module','-e',"const {createApp}=await import('./src/app.ts');createApp();console.log('CUSTOM_S3_BOOT_OK');process.exit(0);"],{cwd:fileURLToPath(new URL('../',import.meta.url)),env,encoding:'utf8',timeout:20000});
 expect(result.status,result.stderr).toBe(0);expect(result.stdout).toContain('CUSTOM_S3_BOOT_OK');expect(result.stdout).not.toContain('Supabase admin client initialized');
},30000);
