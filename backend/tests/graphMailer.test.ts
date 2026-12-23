import { describe,expect,it,vi } from 'vitest';
import { createGraphMailer } from '../src/services/email/graphMailer.js';
const config={tenantId:'tenant.example',clientId:'client',clientSecret:'server-only-test-secret',senderEmail:'sender@example.com',loginUrl:'https://app.example.com/auth',resetUrl:'https://app.example.com/password'};
describe('server-only existing Graph email transport',()=>{
 it('does not pretend to send when settings are missing',()=>{expect(createGraphMailer({...config,clientSecret:''})).toBeUndefined();});
 it('sends actual initial credentials only for a new account; existing account mail preserves its password',async()=>{
  const transport=vi.fn().mockImplementation(async(url:string)=>url.includes('/token')?new Response(JSON.stringify({access_token:'provider-test-token'})):new Response(null,{status:202}));
  const mail=createGraphMailer(config,transport)!;
  await mail.sendAccessEmail('new@example.com','Test<&Password!');await mail.sendAccessEmail('existing@example.com');
  const initial=JSON.parse(transport.mock.calls[1][1].body).message.body.content;
  const existing=JSON.parse(transport.mock.calls[3][1].body).message.body.content;
  expect(initial).toContain('Test&lt;&amp;Password!');expect(existing).toContain('existing password');expect(existing).not.toContain('Test&lt;');
  expect(transport.mock.calls[0][1].body.toString()).toContain('client_secret=');
 });
 it('uses a reset-token fragment and sanitizes provider errors',async()=>{
  const transport=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({access_token:'token'}))).mockResolvedValueOnce(new Response(null,{status:202}));
  await createGraphMailer(config,transport)!.sendPasswordReset!('owner@example.com','reset-token');
  expect(JSON.parse(transport.mock.calls[1][1].body).message.body.content).toContain('/password#token=reset-token');
  const bad=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:'sensitive-provider-payload'}),{status:401}));
  await expect(createGraphMailer(config,bad)!.sendAccessEmail('owner@example.com')).rejects.toMatchObject({code:'EMAIL_PROVIDER_FAILED'});
 });
});
