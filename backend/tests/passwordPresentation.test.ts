import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {beforeEach,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({logout:vi.fn(),navigate:vi.fn(),onLogout:null as null|(()=>Promise<void>)}));
vi.mock('../../src/contexts/AuthContext',()=>({useAuth:()=>({user:{email:'test@example.invalid'},initializing:false,logout:state.logout})}));
vi.mock('react-router-dom',()=>({useNavigate:()=>state.navigate,Navigate:()=>null}));
vi.mock('../../src/services/appAuth',()=>({browserAuth:{}}));
vi.mock('../../src/components/Sidebar',()=>({default:({onLogout}:any)=>{state.onLogout=async()=>{await state.logout();onLogout();};return React.createElement('nav',null,'Sidebar');}}));
import Password from '../../src/pages/CustomPasswordSettings';
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('window',{location:{hash:''}});});
it('restores navigation, card and password visibility/requirements presentation',()=>{
 const html=renderToStaticMarkup(React.createElement(Password));
 for(const label of ['Password Settings','Update your password to keep your account secure','Open navigation','Show current password','Contains uppercase letter','Contains special character','Sidebar'])expect(html).toContain(label);
});
it('revokes the session before navigating from sidebar logout',async()=>{
 renderToStaticMarkup(React.createElement(Password));let finish!:()=>void;state.logout.mockImplementationOnce(()=>new Promise<void>(resolve=>{finish=resolve;}));
 const pending=state.onLogout!();expect(state.logout).toHaveBeenCalledOnce();expect(state.navigate).not.toHaveBeenCalled();finish();await pending;expect(state.navigate).toHaveBeenCalledWith('/auth');
});
it('does not navigate when session revocation fails',async()=>{
 renderToStaticMarkup(React.createElement(Password));state.logout.mockRejectedValueOnce(Error('Failed'));await expect(state.onLogout!()).rejects.toThrow('Failed');expect(state.navigate).not.toHaveBeenCalled();
});
