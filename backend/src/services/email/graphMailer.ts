import { AppError } from '../../types/errors.js';
export interface MailSettings {tenantId:string;clientId:string;clientSecret:string;senderEmail:string;loginUrl:string;resetUrl:string;allowInsecureLocal?:boolean;adminNotificationEmail?:string}
const escape=(text:string)=>text.replace(/[&<>"']/g,value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[value]!));
export function createGraphMailer(settings:MailSettings,transport:typeof fetch=fetch){
    if(!settings.tenantId||!settings.clientId||!settings.clientSecret||!settings.senderEmail)return undefined;
    if(!/^[a-zA-Z0-9.-]+$/.test(settings.tenantId))return undefined;
    const safeUrl=(value:string)=>{try{const url=new URL(value);return (url.protocol==='https:'||(settings.allowInsecureLocal&&url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))&&!url.username&&!url.password?url:undefined;}catch{return undefined;}};
    const login=safeUrl(settings.loginUrl);const reset=safeUrl(settings.resetUrl);
    if(!login)return undefined;
    async function send(email:string,subject:string,content:string){
        const response=await transport(`https://login.microsoftonline.com/${encodeURIComponent(settings.tenantId)}/oauth2/v2.0/token`,{
            method:'POST',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/x-www-form-urlencoded'},
            body:new URLSearchParams({client_id:settings.clientId,client_secret:settings.clientSecret,scope:'https://graph.microsoft.com/.default',grant_type:'client_credentials'}),
        });
        const token=await response.json().catch(()=>null) as {access_token?:string}|null;
        if(!response.ok||!token?.access_token)throw new AppError(502,'EMAIL_PROVIDER_FAILED','Email provider is unavailable.');
        const sent=await transport(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(settings.senderEmail)}/sendMail`,{
            method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:`Bearer ${token.access_token}`,'Content-Type':'application/json'},
            body:JSON.stringify({message:{subject,body:{contentType:'HTML',content},toRecipients:[{emailAddress:{address:email}}]},saveToSentItems:true}),
        });
        if(!sent.ok)throw new AppError(502,'EMAIL_PROVIDER_FAILED','Email provider did not accept the message.');
    }
    return {
        async sendEmailCorrection(email:string,oldEmail:string,awlId:string){
            await send(email,'Your Digital Resume Login Email Has Been Updated',`<p>Your login email is now ${escape(email)}. Your password has not changed.</p><p><a href="${escape(login!.toString())}">Sign in</a></p>`);
            await send(settings.adminNotificationEmail||'support@applywizz.com','Email Correction Processed',`<p>AWL ID: ${escape(awlId)}</p><p>Old email: ${escape(oldEmail)}</p><p>New email: ${escape(email)}</p>`);
        },
        async sendAccessEmail(email:string,password?:string){
            const instructions=password?`<p>Password: <strong>${escape(password)}</strong></p><p>Please change your password after signing in.</p>`:'<p>Your existing account has been linked to the CRM. Continue using your existing password; it has not been changed.</p>';
            await send(email,password?'Your Digital Resume CRM Login Credentials':'Your Digital Resume CRM Access',`<h2>Welcome to Digital Resume CRM</h2><p>Login email: ${escape(email)}</p>${instructions}<p><a href="${escape(login!.toString())}">Digital Resume Dashboard</a></p>`);
        },
        ...(reset?{async sendPasswordReset(email:string,token:string){
            const link=new URL(reset.toString());link.hash=new URLSearchParams({token}).toString();
            await send(email,'Reset your Digital Resume password',`<p>A password reset was requested for your account.</p><p><a href="${escape(link.toString())}">Reset password</a></p><p>This link expires in 15 minutes. If you did not request it, ignore this email.</p>`);
        }}:{}),
    };
}
