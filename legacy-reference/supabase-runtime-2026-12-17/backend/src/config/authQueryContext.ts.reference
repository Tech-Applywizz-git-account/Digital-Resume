import { createHash } from 'node:crypto';
import type { AuthSql } from '../repositories/auth.repository.js';
import { UnauthorizedError } from '../types/errors.js';

/** Use after HTTP cookie/CSRF authentication when converting a business repository.
 * Identity is revalidated by SQL from the session, never from client-supplied IDs.
 * SET LOCAL ensures a pooled connection cannot retain another request's identity.
 */
export function withAuthSession<T>(database:AuthSql,token:string,work:(sql:AuthSql)=>Promise<T>):Promise<T> {
    if(!/^[A-Za-z0-9_-]{43}$/.test(token)) return Promise.reject(new UnauthorizedError());
    return database.transaction(async sql=>{
        await sql.query("SELECT set_config('app.session_token_hash',$1,true)",[createHash('sha256').update(token).digest('hex')]);
        const user=await sql.query<{id:string|null}>('SELECT public.current_auth_user_id() AS id');
        if(!user.rows[0]?.id) throw new UnauthorizedError();
        return work(sql);
    });
}
