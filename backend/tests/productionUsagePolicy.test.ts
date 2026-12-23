import {PGlite} from '@electric-sql/pglite';import {readFileSync} from 'node:fs';import {expect,it} from 'vitest';
it('repoints the known production usage policy while preserving SELECT roles and admin membership',async()=>{
 const db=new PGlite();try{
 await db.exec(`CREATE ROLE authenticated;CREATE SCHEMA auth;CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';CREATE TABLE auth.users(id uuid,email text);CREATE TABLE public.auth_users(id uuid,email text);CREATE TABLE public.crm_admins(email text);CREATE TABLE public.openai_usage_logs(id int);CREATE POLICY "Admins can view all usage logs" ON public.openai_usage_logs FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.crm_admins WHERE crm_admins.email=(SELECT users.email FROM auth.users WHERE users.id=auth.uid())::text));`);
 const sql=readFileSync(new URL('../../docs/migration/sql/production_snapshot_usage_policy.sql',import.meta.url),'utf8');await db.exec(sql);
 const row=(await db.query<any>("SELECT cmd,roles,qual FROM pg_policies WHERE tablename='openai_usage_logs'")).rows[0];expect(row.cmd).toBe('SELECT');expect(row.roles).toEqual(['authenticated']);expect(row.qual).toContain('auth_users');expect(row.qual).toContain('crm_admins');expect(row.qual).not.toContain('auth.users');
 await expect(db.exec(sql)).rejects.toThrow('differs');
 }finally{await db.close();}
});
