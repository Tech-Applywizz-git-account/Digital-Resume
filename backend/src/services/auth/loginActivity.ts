import type {AuthSql} from '../../repositories/auth.repository.js';
import {withAuthSession} from '../../config/authQueryContext.js';
/** Preserve the existing login-only timestamp; never creates a business row. */
export async function recordCustomLogin(database:AuthSql,token:string){
 await withAuthSession(database,token,async sql=>{await sql.query('UPDATE public.users SET last_login=now() WHERE id=public.current_auth_user_id()');});
}
