import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {Menu,Shield,Eye,EyeOff,Check} from 'lucide-react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../contexts/AuthContext';
import { browserAuth } from '../services/appAuth';

/** Existing password settings, backed by server checks rather than browser OTP state. */
export default function CustomPasswordSettings() {
  const { user, initializing }=useAuth();
  const navigate=useNavigate();
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const [visible,setVisible]=useState<Record<string,boolean>>({});
  const [token]=useState(()=>new URLSearchParams(window.location.hash.slice(1)).get('token')||'');
  const [currentPassword,setCurrentPassword]=useState('');
  const [password,setPassword]=useState('');
  const [confirm,setConfirm]=useState('');
  const [recover,setRecover]=useState(false);
  const [email,setEmail]=useState(user?.email||'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [completed,setCompleted]=useState(false);
  useEffect(()=>{
    if(token)window.history.replaceState(null,'',window.location.pathname+window.location.search);
  },[token]);
  useEffect(()=>{if(user?.email)setEmail(user.email);},[user?.email]);
  if(initializing)return <div className="p-8" role="status">Checking your session…</div>;
  if(!user&&!token&&!completed)return <Navigate to="/auth" replace />;
  const submit=async(event:React.FormEvent)=>{
    event.preventDefault();setError('');setMessage('');
    if(password!==confirm){setError('New passwords do not match.');return;}
    if(password.length<8||password.length>128||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%^&*]/.test(password)){
      setError('Use 8–128 characters including uppercase, lowercase, a number and a special character (!@#$%^&*).');return;
    }
    setBusy(true);
    try{
      if(token)await browserAuth.resetPassword(token,password);
      else await browserAuth.changePassword(currentPassword,password);
      setPassword('');setConfirm('');setCurrentPassword('');setCompleted(true);setMessage('Password updated. Please sign in again.');
    }catch(error:any){setError(error.message||'Unable to update your password.');}
    finally{setBusy(false);}
  };
  const requestRecovery=async(event:React.FormEvent)=>{
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try{await browserAuth.requestPasswordReset(email);setMessage('If this is your account’s primary email, you will receive a password reset link.');}
    catch(error:any){setError(error.message||'Unable to request password recovery.');}
    finally{setBusy(false);}
  };
  // Sidebar revokes the session before invoking this completion callback.
  const handleLogout=()=>navigate('/auth');
  const requirements=[['At least 8 characters',password.length>=8],['Contains uppercase letter',/[A-Z]/.test(password)],['Contains lowercase letter',/[a-z]/.test(password)],['Contains number',/[0-9]/.test(password)],['Contains special character',/[!@#$%^&*]/.test(password)]] as const;
  const visibility=(key:string)=><button type="button" aria-label={visible[key]?'Hide '+key+' password':'Show '+key+' password'} onClick={()=>setVisible(value=>({...value,[key]:!value[key]}))} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{visible[key]?<EyeOff className="h-5 w-5"/>:<Eye className="h-5 w-5"/>}</button>;
  const input='w-full border border-gray-300 rounded-lg p-3 pr-12';
  return <div className="min-h-screen bg-slate-50 flex">
    {user&&<>{sidebarOpen&&<div className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden" onClick={()=>setSidebarOpen(false)}/>}
    <div className={`fixed lg:static inset-y-0 left-0 z-50 w-auto transform ${sidebarOpen?'translate-x-0':'-translate-x-full'} lg:translate-x-0 transition-transform duration-300 ease-in-out`}><Sidebar userEmail={user.email} onLogout={handleLogout}/></div></>}
    <div className="flex-1 flex flex-col overflow-hidden">
    {user&&<div className="lg:hidden flex items-center justify-between p-3 bg-white border-b border-gray-200"><button type="button" aria-label="Open navigation" onClick={()=>setSidebarOpen(true)} className="p-2 rounded-md text-gray-700"><Menu className="h-6 w-6"/></button><div className="flex items-center gap-2"><img src="/images/networknote_final_logo_1 (2).jpg" alt="NetworkNote" className="h-8 w-8 rounded-lg"/><span className="text-base font-semibold text-[#0B4F6C]">Digital Resume</span></div><div className="w-10"/></div>}
    <main className="flex-1 overflow-y-auto p-6 lg:p-8"><div className="max-w-3xl mx-auto">
      <header className="mb-6"><h1 className="text-2xl sm:text-3xl font-bold text-[#0B4F6C]">Password Settings</h1><p className="text-gray-600 mt-1">Update your password to keep your account secure</p></header>
      {error&&<p role="alert" className="text-red-700 mb-4">{error}</p>}
      {message&&<p role="status" className="text-emerald-800 mb-4">{message}</p>}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden"><div className="bg-gradient-to-r from-[#0B4F6C] to-[#159A9C] px-4 py-4 flex items-center gap-3"><Shield className="w-5 h-5 text-white"/><h2 className="text-lg font-bold text-white">{recover||token?'Reset Password':'Change Password'}</h2></div><div className="p-6">
      {completed?<button onClick={()=>navigate('/auth')} className="rounded-lg bg-[#0B4F6C] text-white p-3">Sign in</button>
      :recover&&!token?<form onSubmit={requestRecovery} className="space-y-4">
        
        <label className="block">Primary account email<input className={input} type="email" autoComplete="email" required value={email} onChange={event=>setEmail(event.target.value)} /></label>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#0B4F6C] text-white p-3">{busy?'Sending…':'Send reset link'}</button>
        <button type="button" disabled={busy} className="ml-4" onClick={()=>{setRecover(false);setError('');setMessage('');}}>Back</button>
      </form>:<form onSubmit={submit} className="space-y-4">
        
        {!token&&<label className="block">Current password<span className="relative block"><input className={input} type={visible['current']?'text':'password'} autoComplete="current-password" required value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)} />{visibility('current')}</span></label>}
        <label className="block">New password<span className="relative block"><input className={input} type={visible['new']?'text':'password'} autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={event=>setPassword(event.target.value)} />{visibility('new')}</span></label>
        <label className="block">Confirm new password<span className="relative block"><input className={input} type={visible['confirm']?'text':'password'} autoComplete="new-password" required value={confirm} onChange={event=>setConfirm(event.target.value)} />{visibility('confirm')}</span></label>
        <ul className="space-y-2 text-sm" aria-label="Password requirements">{requirements.map(([text,met])=><li key={text} className={`flex items-center gap-2 ${met?'text-green-700':'text-gray-500'}`}><Check className="h-4 w-4"/>{text}</li>)}</ul>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#0B4F6C] text-white p-3">{busy?'Saving…':'Save Changes'}</button>
        {!token&&<button type="button" disabled={busy} className="ml-4" onClick={()=>{setRecover(true);setError('');setMessage('');}}>Forgot Password?</button>}
      </form>}
      </div></div></div></main>
    </div>
  </div>;
}
