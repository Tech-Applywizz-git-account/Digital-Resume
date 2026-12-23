import { randomUUID } from 'node:crypto';

export interface AuthSql {
    query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
    transaction<T>(work: (sql: AuthSql) => Promise<T>): Promise<T>;
}
export interface AuthIdentity { id: string; email: string; roles: string[]; firstName?:string; lastName?:string; name?:string; tier?:'digital_resume'|'career_identity'|null; isCrm?:boolean; crmEmail?:string }
interface LoginRow { id: string; email: string; password_hash: string; hash_algorithm: string }
const eligible = `(u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
    AND (u.disabled_until IS NULL OR u.disabled_until <= now())
    AND (u.status='active' OR (u.status='disabled' AND u.disabled_until IS NOT NULL AND u.disabled_until <= now())))`;

export class AuthRepository {
    constructor(private readonly sql: AuthSql) {}
    // Single-process limiter. Deploy a shared gateway/Redis limiter before scaling replicas.
    private readonly attempts = new Map<string, { count: number; expires: number }>();
    async takeAttempt(keyHash: string, maximum: number) {
        const now=Date.now();
        for (const [key,value] of this.attempts) if (value.expires<=now) this.attempts.delete(key);
        let entry=this.attempts.get(keyHash);
        if (!entry) {
            if (this.attempts.size>=10000) return false; // fail closed; bound memory
            entry={count:0,expires:now+10*60*1000}; this.attempts.set(keyHash,entry);
        }
        return ++entry.count<=maximum;
    }
    async findLogin(email: string) {
        // A real primary account always keeps its identity, even if another row lists
        // its address as a company email. Never redirect a restricted primary account.
        const primary=await this.sql.query<{id:string}>('SELECT id FROM public.auth_users WHERE email=$1',[email]);
        let userId=primary.rows[0]?.id;
        if (!userId) {
            const tables=await this.sql.query<{users_table:string|null;crm_table:string|null}>(`SELECT
                to_regclass('public.users')::text AS users_table,
                to_regclass('public.digital_resume_by_crm')::text AS crm_table`);
            const sources:string[]=[];
            if (tables.rows[0].users_table) sources.push(`SELECT b.id AS linked_id,b.email
                FROM public.users b WHERE lower(btrim(b.company_email))=$1`);
            if (tables.rows[0].crm_table) sources.push(`SELECT b.user_id AS linked_id,b.email
                FROM public.digital_resume_by_crm b WHERE lower(btrim(b.company_application_email))=$1`);
            if (!sources.length) return null;
            const candidates=await this.sql.query<{id:string|null;linked_id:string|null}>(`SELECT u.id,b.linked_id
                FROM (${sources.join(' UNION ALL ')}) b LEFT JOIN public.auth_users u ON u.email=lower(btrim(b.email))`,[email]);
            if (!candidates.rows.length || candidates.rows.some(row=>!row.id || (row.linked_id!==null && row.linked_id!==row.id))) return null;
            const owners=new Set(candidates.rows.map(row=>row.id!));
            if (owners.size!==1) return null;
            userId=[...owners][0];
        }
        const result = await this.sql.query<LoginRow>(`SELECT u.id,u.email,u.password_hash,u.hash_algorithm
            FROM public.auth_users u WHERE u.id=$1 AND u.password_hash IS NOT NULL AND ${eligible}`, [userId]);
        return result.rows[0] ?? null;
    }
    private async identity(sql: AuthSql, id: string): Promise<AuthIdentity> {
        const result = await sql.query<{id:string;email:string}>('SELECT id,email FROM public.auth_users WHERE id=$1', [id]);
        const user=result.rows[0];
        // crm_admins is an existing business table, not another auth membership store.
        const exists=await sql.query<{table_name:string|null}>("SELECT to_regclass('public.crm_admins')::text AS table_name");
        let role:string|undefined;
        if (exists.rows[0].table_name) {
            const membership=await sql.query<{role:string}>(`SELECT role FROM public.crm_admins
                WHERE lower(btrim(email))=$1 AND role IN ('admin','super_admin')
                ORDER BY CASE role WHEN 'super_admin' THEN 0 ELSE 1 END LIMIT 1`,[user.email]);
            role=membership.rows[0]?.role;
        }
        const tables=await sql.query<{profiles:string|null;crm:string|null}>("SELECT to_regclass('public.profiles')::text AS profiles,to_regclass('public.digital_resume_by_crm')::text AS crm");
        const profile=tables.rows[0].profiles ? (await sql.query<{data:Record<string,unknown>}>('SELECT to_jsonb(p) AS data FROM public.profiles p WHERE id=$1 LIMIT 1',[id])).rows[0]?.data : undefined;
        const crm=tables.rows[0].crm ? (await sql.query<{email:string}>('SELECT email FROM public.digital_resume_by_crm WHERE user_id=$1 LIMIT 1',[id])).rows[0] : undefined;
        const text=(value:unknown)=>typeof value==='string' ? value : '';
        const firstName=text(profile?.first_name)||user.email.split('@')[0];
        const lastName=text(profile?.last_name);
        const tier=profile?.tier==='career_identity' ? 'career_identity' : profile?.tier==='digital_resume'||profile||crm ? 'digital_resume' : null;
        return {...user,firstName,lastName,name:text(profile?.full_name)||firstName,tier,isCrm:Boolean(crm),...(crm ? {crmEmail:crm.email} : {}),roles:role ? ['user',role] : ['user']};
    }
    async createAccount(id: string, email: string, passwordHash: string) {
        return this.sql.transaction(async sql => {
            await sql.query(`INSERT INTO public.auth_users(id,email,status,email_verified_at,password_hash,hash_algorithm)
                VALUES ($1,$2,'active',now(),$3,'scrypt')`, [id,email,passwordHash]);
            return this.identity(sql,id);
        });
    }
    async createSession(userId: string, expectedHash: string, digest: string, upgradedHash?: string) {
        return this.sql.transaction(async sql => {
            const result = await sql.query<{ id: string }>(`SELECT u.id FROM public.auth_users u
                WHERE u.id=$1 AND u.password_hash=$2 AND ${eligible}
                FOR UPDATE OF u`, [userId,expectedHash]);
            if (!result.rows.length) return null;
            if (upgradedHash) await sql.query("UPDATE public.auth_users SET password_hash=$2,hash_algorithm='scrypt',updated_at=now() WHERE id=$1", [userId,upgradedHash]);
            await sql.query(`INSERT INTO public.auth_sessions(id,user_id,token_hash,idle_expires_at,expires_at)
                VALUES ($1,$2,$3,now()+interval '24 hours',now()+interval '30 days')`, [randomUUID(),userId,digest]);
            return this.identity(sql,userId);
        });
    }
    async session(digest: string) {
        const result = await this.sql.query<{ user_id: string }>(`UPDATE public.auth_sessions s SET last_seen_at=now(),
            idle_expires_at=least(s.expires_at,now()+interval '24 hours') FROM public.auth_users u
            WHERE s.token_hash=$1 AND u.id=s.user_id AND s.revoked_at IS NULL
            AND s.expires_at>now() AND s.idle_expires_at>now() AND ${eligible} RETURNING s.user_id`, [digest]);
        return result.rows.length ? this.identity(this.sql,result.rows[0].user_id) : null;
    }
    async revoke(digest: string) {
        await this.sql.query('UPDATE public.auth_sessions SET revoked_at=now() WHERE token_hash=$1 AND revoked_at IS NULL', [digest]);
    }
    async changePassword(userId:string,expectedHash:string,passwordHash:string) {
        return this.sql.transaction(async sql=>{
            const user=await sql.query(`SELECT u.id FROM public.auth_users u WHERE u.id=$1 AND u.password_hash=$2 AND ${eligible} FOR UPDATE`,[userId,expectedHash]);
            if(!user.rows.length)return false;
            await sql.query(`UPDATE public.auth_users SET password_hash=$2,hash_algorithm='scrypt',password_changed_at=now(),updated_at=now(),
                reset_token_hash=NULL,reset_expires_at=NULL WHERE id=$1`,[userId,passwordHash]);
            await sql.query('UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[userId]);
            return true;
        });
    }
    async issueReset(email: string, tokenHash: string) {
        return this.sql.transaction(async sql => {
            const result = await sql.query<{ id: string; email: string }>(`SELECT u.id,u.email FROM public.auth_users u
                WHERE u.email=$1 AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
                AND (u.disabled_until IS NULL OR u.disabled_until<=now())
                AND (u.status IN ('active','requires_recovery') OR (u.status='disabled' AND u.disabled_until<=now())) FOR UPDATE`, [email]);
            if (!result.rows.length) return null;
            const user = result.rows[0];
            await sql.query(`UPDATE public.auth_users SET reset_token_hash=$2,
                reset_expires_at=clock_timestamp()+interval '15 minutes',updated_at=now() WHERE id=$1`,[user.id,tokenHash]);
            return user;
        });
    }
    async consumeReset(tokenHash: string, passwordHash: string) {
        return this.sql.transaction(async sql => {
            const user = await sql.query<{id:string}>(`SELECT u.id FROM public.auth_users u
                WHERE u.reset_token_hash=$1 AND u.deleted_at IS NULL AND u.email_verified_at IS NOT NULL
                AND (u.disabled_until IS NULL OR u.disabled_until<=now())
                AND (u.status IN ('active','requires_recovery') OR (u.status='disabled' AND u.disabled_until<=now())) FOR UPDATE`,[tokenHash]);
            if (!user.rows.length) return false;
            const userId=user.rows[0].id;
            const claimed=await sql.query(`UPDATE public.auth_users SET reset_token_hash=NULL,reset_expires_at=NULL,
                password_hash=$2,hash_algorithm='scrypt',password_changed_at=now(),updated_at=now()
                WHERE id=$3 AND reset_token_hash=$1 AND reset_expires_at>clock_timestamp() RETURNING id`,[tokenHash,passwordHash,userId]);
            if (!claimed.rows.length) return false;
            await sql.query('UPDATE public.auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);
            await sql.query("UPDATE public.auth_users SET status=CASE WHEN status='requires_recovery' THEN 'active' ELSE status END,updated_at=now() WHERE id=$1", [userId]);
            return true;
        });
    }
}
