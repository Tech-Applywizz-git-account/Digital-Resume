import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
vi.mock('../../src/contexts/AuthContext',()=>({useAuth:()=>({user:{id:'test',email:'test@example.invalid'},logout:vi.fn()})}));
vi.mock('react-router-dom',()=>({useNavigate:()=>vi.fn()}));
vi.mock('../../src/components/Sidebar',()=>({default:()=>React.createElement('nav',null,'Sidebar')}));
vi.mock('../../src/services/ownerBilling',()=>({getOwnerBilling:vi.fn()}));
import Billing from '../../src/pages/CustomBilling';
it('preserves billing navigation, plan and history presentation while checkout remains disabled',()=>{
 const html=renderToStaticMarkup(React.createElement(Billing));
 for(const label of ['Sidebar','Billing &amp; Payment','Premium Top-Up','HD video recording','Payment History','Online checkout unavailable'])expect(html).toContain(label);
 expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Online checkout unavailable/);
 expect(html).not.toContain('paypal.com/sdk');
});
