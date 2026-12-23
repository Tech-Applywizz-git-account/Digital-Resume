import { describe,expect,it } from 'vitest';
import { createAuthDatabase,resolveDatabaseCa } from '../src/config/authDatabase.js';

describe('auth database TLS configuration',()=>{
    it('allows encrypted dev-only certificate bypass but rejects it in production',async()=>{
        const database=createAuthDatabase('postgresql://test:test@localhost:5432/test','require',false);
        await database.close();
        expect(()=>createAuthDatabase('postgresql://test:test@localhost:5432/test','require',true)).toThrow(/verified TLS/);
        expect(()=>createAuthDatabase('postgresql://test:test@localhost:5432/test','disable',true)).toThrow(/verified TLS/);
    });
    it('rejects malformed connection settings without exposing the connection string',()=>{
        expect(()=>createAuthDatabase('invalid-sensitive-string','verify-full',false)).toThrow('Configure the development PostgreSQL connection.');
        expect(()=>createAuthDatabase('https://example.com','verify-full',false)).toThrow(/PostgreSQL/);
    });
});

it('uses bundled trust only for Ohio RDS and preserves explicit trust overrides',()=>{
 expect(resolveDatabaseCa('db.example.us-east-2.rds.amazonaws.com')).toContain('-----BEGIN CERTIFICATE-----');
 expect(resolveDatabaseCa('db.example.us-east-2.rds.amazonaws.com','custom')).toBe('custom');
 expect(resolveDatabaseCa('db.example.us-west-2.rds.amazonaws.com')).toBeUndefined();
 expect(resolveDatabaseCa('db.us-east-2.rds.amazonaws.com.attacker.example')).toBeUndefined();
});
