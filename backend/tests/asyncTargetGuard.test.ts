import {it,expect} from 'vitest';import {createAsyncTargetGuard} from '../../src/services/asyncTargetGuard';
it('drops a portfolio save response after account or resume navigation',async()=>{
 const guard=createAsyncTargetGuard();guard.setTarget('owner-a:resume-a');const pending=guard.capture();await Promise.resolve();guard.setTarget('owner-b:resume-b');expect(guard.isCurrent(pending)).toBe(false);
});
it('does not revive old loads when navigating away and back, including profile-email targets',()=>{
 const guard=createAsyncTargetGuard();guard.setTarget('profile:a@example.com');const old=guard.capture();guard.setTarget('profile:b@example.com');guard.setTarget('profile:a@example.com');expect(guard.isCurrent(old)).toBe(false);const latest=guard.capture();expect(guard.isCurrent(latest)).toBe(true);guard.cancel();expect(guard.isCurrent(latest)).toBe(false);
});
