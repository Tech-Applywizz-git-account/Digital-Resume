import { describe,expect,it } from 'vitest';
import { createAuthDatabase } from '../src/config/authDatabase.js';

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
