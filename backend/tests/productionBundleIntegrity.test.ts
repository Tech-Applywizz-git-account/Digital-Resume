import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {expect,it} from 'vitest';
it('pins reviewed production bundle sources and keeps the default rollback',()=>{
 const root=new URL('../../',import.meta.url);const sql=readFileSync(new URL('docs/migration/sql/production_final_auth_bundle.sql',root),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('docs/migration/sql/production_final_auth_bundle.sources.json',root),'utf8'));
 expect(sql.trimEnd().endsWith('ROLLBACK;')).toBe(true);expect(sql).not.toMatch(/^COMMIT;$/m);expect(sql.match(/^BEGIN;$/gm)).toHaveLength(1);
 for(const item of manifest){expect(createHash('sha256').update(readFileSync(new URL(item.path,root))).digest('hex')).toBe(item.sha256);expect(sql).toContain('-- SHA256: '+item.sha256);}
 expect(manifest.map((item:any)=>item.path)).toContain('docs/migration/sql/production_snapshot_usage_policy.sql');
});
