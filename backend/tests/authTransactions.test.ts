import { describe,it,expect,vi,beforeEach } from 'vitest';
const state=vi.hoisted(()=>({query:vi.fn(),release:vi.fn()}));
vi.mock('pg',()=>({Pool:class{on(){} async connect(){return{query:state.query,release:state.release};}async end(){} }}));
import { createAuthDatabase } from '../src/config/authDatabase.js';
describe('PostgreSQL transaction connection cleanup',()=>{
 beforeEach(()=>{state.query.mockReset();state.release.mockReset();});
 it('discards a connection if rollback fails and preserves the original commit error',async()=>{
  const commit=Object.assign(new Error('commit acknowledgement lost'),{code:'ECONNRESET'});
  state.query.mockImplementation(async(text:string)=>{if(text==='COMMIT')throw commit;if(text==='ROLLBACK')throw new Error('rollback unavailable');return{rows:[]};});
  const db=createAuthDatabase('postgresql://test:test@localhost/test','disable',false);
  await expect(db.sql.transaction(async()=>42)).rejects.toBe(commit);
  expect(state.release).toHaveBeenCalledWith(expect.any(Error));await db.close();
 });
 it('rolls back a failed operation and releases a clean connection',async()=>{
  state.query.mockResolvedValue({rows:[]});const failure=new Error('failed write');
  const db=createAuthDatabase('postgresql://test:test@localhost/test','disable',false);
  await expect(db.sql.transaction(async()=>{throw failure;})).rejects.toBe(failure);
  expect(state.query.mock.calls.map(call=>call[0])).toEqual(['BEGIN','ROLLBACK']);await db.close();
 });
});
