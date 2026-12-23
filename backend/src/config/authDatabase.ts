import { Pool } from 'pg';
import {rdsOhioCertificate} from './rdsOhioCertificate.js';

export function resolveDatabaseCa(hostname:string,explicit?:string){
    if(explicit?.trim())return explicit;
    return hostname.endsWith('.us-east-2.rds.amazonaws.com')?rdsOhioCertificate:undefined;
}

import type { AuthSql } from '../repositories/auth.repository.js';
import { AppError } from '../types/errors.js';

/** Separate PostgreSQL connection during auth-first migration; never uses Supabase REST. */
export function createAuthDatabase(connectionString: string, sslMode: string, production: boolean, ca?: string) {
    let url: URL;
    try { url=new URL(connectionString); } catch { throw new AppError(503,'AUTH_DATABASE_CONFIG','Configure the development PostgreSQL connection.'); }
    if (!['postgres:','postgresql:'].includes(url.protocol) || !['verify-full','require','disable'].includes(sslMode) || (production && sslMode!=='verify-full')) {
        throw new AppError(503,'AUTH_DATABASE_CONFIG','Use PostgreSQL with verified TLS in production.');
    }
    // pg's connection-string SSL parameters can override the explicit verified TLS options.
    for (const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat']) url.searchParams.delete(key);
    const trustedCa=resolveDatabaseCa(url.hostname,ca);
    const pool=new Pool({ connectionString:url.toString(), max:10, connectionTimeoutMillis:5000,
        idleTimeoutMillis:30000, statement_timeout:10000, application_name:'digital-resume-auth',
        ssl:sslMode==='disable' ? false : { rejectUnauthorized:sslMode==='verify-full', ...(trustedCa ? { ca:trustedCa } : {}) },
    });
    pool.on('error',() => { /* Individual queries report errors; do not dump connection objects. */ });
    const sql: AuthSql={
        async query<T>(text: string,values?:unknown[]) { const result=await pool.query(text,values);return {rows:result.rows as T[]}; },
        async transaction<T>(work:(client:AuthSql)=>Promise<T>) {
            const client=await pool.connect();
            let releaseError:Error|undefined;
            try {
                await client.query('BEGIN');
                const transaction:AuthSql={
                    async query<R>(text:string,values?:unknown[]) { const result=await client.query(text,values);return {rows:result.rows as R[]}; },
                    async transaction<R>(nested:(client:AuthSql)=>Promise<R>) { return nested(transaction); },
                };
                const result=await work(transaction); await client.query('COMMIT');return result;
            } catch(error) {
                try {await client.query('ROLLBACK');}
                catch {releaseError=new Error('Rollback failed; discard the connection.');}
                throw error;
            }
            finally { client.release(releaseError); }
        },
    };
    return { sql,close:() => pool.end() };
}
