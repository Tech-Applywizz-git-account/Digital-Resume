import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeEach,afterEach,describe,expect,it } from 'vitest';
const sql=readFileSync(new URL('../migrations/auth/005_repoint_auth_references.sql',import.meta.url),'utf8');
const commit=sql.replace(/ROLLBACK;\s*$/,'COMMIT;');
const id='755849fa-3a17-49d3-b546-1b2f865800e6';
describe('Supabase account references cutover',()=>{
    let db:PGlite;
    beforeEach(async()=>{
        db=new PGlite();await db.exec(`CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
            CREATE TABLE public.auth_users(id uuid PRIMARY KEY,email text UNIQUE);
            INSERT INTO auth.users VALUES('${id}','owner@example.com');INSERT INTO public.auth_users SELECT * FROM auth.users;
            CREATE TABLE public.owned(id integer PRIMARY KEY,user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED);
            CREATE TABLE public.published(id integer PRIMARY KEY,published_by uuid REFERENCES auth.users(id) ON DELETE SET NULL);
            CREATE TABLE public.restricted(id integer PRIMARY KEY,user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT);
            CREATE TABLE public.digital_resume_by_crm(email text,user_id uuid);
            CREATE FUNCTION public.set_user_id_from_auth() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN SELECT id INTO NEW.user_id FROM auth.users WHERE email=NEW.email;RETURN NEW;END $$;
            CREATE TRIGGER before_insert_set_user_id BEFORE INSERT ON public.digital_resume_by_crm FOR EACH ROW EXECUTE FUNCTION public.set_user_id_from_auth();
            INSERT INTO public.owned VALUES(1,'${id}');INSERT INTO public.published VALUES(1,'${id}');`);
    },30000);
    afterEach(async()=>{await db?.close();});
    it('dry-runs without saving and preserves FK actions/deferrability on commit',async()=>{
        await db.exec(sql);
        expect((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass")).rows[0].n).toBe(3);
        await db.exec(commit);
        const constraints=await db.query<{confdeltype:string;condeferrable:boolean;condeferred:boolean}>("SELECT confdeltype,condeferrable,condeferred FROM pg_constraint WHERE contype='f' AND confrelid='public.auth_users'::regclass ORDER BY conrelid");
        expect(constraints.rows).toEqual([{confdeltype:'c',condeferrable:true,condeferred:true},{confdeltype:'n',condeferrable:false,condeferred:false},{confdeltype:'r',condeferrable:false,condeferred:false}]);
        await db.exec(`DELETE FROM auth.users WHERE id='${id}'; INSERT INTO public.digital_resume_by_crm(email) VALUES(' OWNER@EXAMPLE.COM ');`);
        expect((await db.query('SELECT user_id FROM public.digital_resume_by_crm')).rows).toEqual([{user_id:id}]);
        await db.exec(`DELETE FROM public.auth_users WHERE id='${id}'`);
        expect((await db.query('SELECT * FROM public.owned')).rows).toEqual([]);
        expect((await db.query('SELECT published_by FROM public.published')).rows).toEqual([{published_by:null}]);
    });
    it('blocks unmapped UUIDs without changing constraints',async()=>{
        await db.exec('DELETE FROM public.auth_users');
        await expect(db.exec(commit)).rejects.toThrow('Unmapped Supabase UUIDs');await db.exec('ROLLBACK');
        expect((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE contype='f' AND confrelid='auth.users'::regclass")).rows[0].n).toBe(3);
    });
});
