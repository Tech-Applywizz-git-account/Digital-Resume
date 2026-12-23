import { describe,expect,it } from 'vitest';
import { isAllowedAuthOrigin } from '../src/middleware/customSession.js';
describe('credentialed auth origin policy',()=>{
    it('requires an exact configured origin and does not interpret wildcard as credentialed access',()=>{
        expect(isAllowedAuthOrigin('https://app.example.com',['https://app.example.com','*'])).toBe(true);
        expect(isAllowedAuthOrigin('https://attacker.example.com',['*'])).toBe(false);
        expect(isAllowedAuthOrigin('*',['*'])).toBe(false);
        expect(isAllowedAuthOrigin('null',['null'])).toBe(false);
        expect(isAllowedAuthOrigin(undefined,['https://app.example.com'])).toBe(false);
    });
});
