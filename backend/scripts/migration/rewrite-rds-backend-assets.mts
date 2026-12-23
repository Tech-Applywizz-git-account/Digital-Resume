/** Run after the final RDS restore and final storage reconciliation. Default is a read-only plan. */
import {Client} from 'pg';
import {parse} from 'dotenv';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {planBackendAssetValue as planStorageValue} from './backendAssetReferences.js';

const apply = process.argv.includes('--apply-reviewed');
if (!apply && !process.argv.includes('--dry-run')) throw Error('Specify --dry-run or --apply-reviewed');
const root = new URL('../../../.migration-local/', import.meta.url);
const config = parse(readFileSync(new URL('aws-migration.env', root)));
const url = new URL(config.DATABASE_URL);
if (!url.hostname.endsWith('.us-east-2.rds.amazonaws.com') || url.pathname !== '/postgres') throw Error('Unexpected RDS target');
for (const key of ['sslmode','sslcert','sslkey','sslrootcert','uselibpqcompat']) url.searchParams.delete(key);
const storage = new URL('storage-migration/', root);
const manifest = JSON.parse(readFileSync(new URL('live-source-manifest.json', storage), 'utf8'));
const ledger = JSON.parse(readFileSync(new URL('copy-ledger.json', storage), 'utf8'));
const progress = JSON.parse(readFileSync(new URL('copy-progress.json', storage), 'utf8'));
if (apply && progress.running) throw Error('Wait for completed storage copy and final inventory');
const verified = new Set<string>();
for (const item of manifest) {
    const key = `${item.sourceBucket}/${item.sourceKey}`;
    const entry = ledger.objects[key];
    if (entry?.status === 'verified' && entry.fingerprint === JSON.stringify([item.bytes,item.sourceUpdatedAt])) verified.add(key);
}
const db = new Client({connectionString:url.toString(),ssl:{rejectUnauthorized:true,ca:readFileSync(new URL('rds-global-bundle.pem',root),'utf8')},connectionTimeoutMillis:10000,statement_timeout:60000});
const ident = (name:string) => '"'+name.replaceAll('"','""')+'"';
const changes: any[] = [];
const unresolved: any[] = [];
const approvedFile = new URL('approved-historical-references.json',storage);
const approved = new Set<string>(JSON.parse(readFileSync(approvedFile,'utf8')).fingerprints);
const fingerprint = (table:string,column:string,id:unknown,value:unknown) => createHash('sha256').update(JSON.stringify([table,column,id,value])).digest('hex');
try {
    await db.connect();
    await db.query(apply?'BEGIN':'BEGIN READ ONLY');
    const guard = (await db.query("SELECT current_database() AS db,to_regclass('public.auth_users') IS NOT NULL AS converted,to_regnamespace('auth') IS NULL AS no_old_auth")).rows[0];
    if (guard.db !== 'postgres' || !guard.converted || !guard.no_old_auth) throw Error('Final converted RDS restore required');
    const columns = (await db.query(`SELECT c.table_name,c.column_name,c.udt_name,
      ARRAY(SELECT a.attname FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=ANY(i.indkey) WHERE i.indisprimary AND n.nspname='public' AND t.relname=c.table_name ORDER BY a.attnum)::text[] AS keys
      FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name)
      WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.udt_name IN ('text','varchar','json','jsonb') ORDER BY c.table_name,c.ordinal_position`)).rows;
    for (const column of columns) {
        const table = `public.${ident(column.table_name)}`, field = ident(column.column_name);
        const rows = (await db.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${field}::text LIKE '%/api/v1/assets/%'`)).rows;
        for (const {row} of rows) {
            const keys = Object.fromEntries(column.keys.map((key:string)=>[key,row[key]]));
            const before = row[column.column_name];
            const plan = planStorageValue(before,verified);
            if (plan.issues.length || !column.keys.length) {
                const retained = column.keys.length===1 && column.keys[0]==='id' && approved.has(fingerprint(column.table_name,column.column_name,keys.id,before));
                unresolved.push({table:column.table_name,column:column.column_name,keys,issues:column.keys.length?plan.issues:['no_primary_key'],retained,originalFingerprint:fingerprint(column.table_name,column.column_name,keys.id,before)});
            }
            if (plan.changed && column.keys.length) changes.push({table:column.table_name,column:column.column_name,keys,before,after:plan.value,type:column.udt_name,count:plan.changed});
        }
    }
    const order = (a:any,b:any) => JSON.stringify([a.table,a.column,a.keys]).localeCompare(JSON.stringify([b.table,b.column,b.keys]));
    changes.sort(order); unresolved.sort(order);
    const report = {verifiedObjects:verified.size,changes,unresolved};
    const reportFile = new URL('rds-vercel-url-plan.json',storage);
    if (apply) {
        const reviewed = JSON.parse(readFileSync(reportFile,'utf8'));
        if (JSON.stringify(reviewed)!==JSON.stringify(report)) throw Error('Plan differs from reviewed dry run; regenerate and review');
        if (unresolved.length) throw Error('Review new or changed unresolved references before applying');
        for (const change of changes) {
            const field = ident(change.column), values = [JSON.stringify(change.after),JSON.stringify(change.before),JSON.stringify(change.keys)];
            const updated = await db.query(`UPDATE public.${ident(change.table)} t SET ${field} = ${['json','jsonb'].includes(change.type)?`$1::${change.type}`:`$1::jsonb #>> '{}'`} WHERE to_jsonb(t) @> $3::jsonb AND to_jsonb(${field}) = $2::jsonb`,values);
            if (updated.rowCount !== 1) throw Error('Row changed or ambiguous; rollback required');
        }
        await db.query('COMMIT');
    } else {
        writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n',{mode:0o600});
        await db.query('ROLLBACK');
    }
    console.log(JSON.stringify({applied:apply,verifiedObjects:verified.size,fieldsToUpdate:changes.length,unresolvedFields:unresolved.length}));
} catch(error:any) {
    await db.query('ROLLBACK').catch(()=>{});
    console.log(JSON.stringify({applied:false,error:error.code??error.message}));
    process.exitCode=1;
} finally {await db.end();}
