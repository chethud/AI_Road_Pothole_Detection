import {useState} from 'react'
import {Link,Navigate,useNavigate,useLocation} from '@/navigation'
import {Eye,EyeOff,Route,Camera,LocateFixed,CheckCheck} from 'lucide-react'
import toast from 'react-hot-toast'
import {useAuth} from '../context/AuthContext'
import {errorText,request} from '../services/api'
import {supabase} from '../services/supabase'
import {ErrorState} from '../components/ui'

export default function AuthPage({mode='login'}){
  const {health,profile,login,logout,error}=useAuth()
  const navigate=useNavigate()
  const locationState=useLocation().state
  const [name,setName]=useState(''),[confirm,setConfirm]=useState('')
  const [email,setEmail]=useState(locationState?.email||''),[password,setPassword]=useState('')
  const [show,setShow]=useState(false),[remember,setRemember]=useState(false),[busy,setBusy]=useState(false)
  if(profile&&mode==='login')return <Navigate to="/" replace/>
  const signup=mode==='signup'
  const demo=health?.demo
  const canSetPassword=!signup||demo||!!profile
  const newPassword=signup||mode==='reset'
  const title={login:'Sign in',signup:'Create an account',forgot:'Recover your account',reset:'Set a new password'}[mode]
  async function submit(event){
    event.preventDefault();setBusy(true)
    try{
      if(mode==='login'){await login(email,password,remember);navigate('/')}
      else if(signup){
        if(password!==confirm)throw new Error('Passwords do not match.')
        if(demo){
          await request('/auth/demo/signup',{method:'POST',data:{full_name:name,email,password}})
        }else{
          if(!supabase||!profile)throw new Error('Open your administrator invitation first.')
          await request('/auth/profile')
          const {error}=await supabase.auth.updateUser({password})
          if(error)throw error
          await logout()
        }
        toast.success('Account ready. Sign in to continue.')
        navigate('/login',{replace:true,state:{email}})
      }
      else if(!supabase)throw new Error('Password recovery requires configured Supabase Authentication.')
      else if(mode==='forgot'){
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:location.origin+'/reset-password'})
        if(error)throw error
        toast.success('Check your email for a recovery link.')
      }else{
        const {error}=await supabase.auth.updateUser({password})
        if(error)throw error
        await supabase.auth.signOut()
        toast.success('Password updated. Sign in to continue.')
        navigate('/login')
      }
    }catch(error){toast.error(errorText(error))}finally{setBusy(false)}
  }
  return <main className="auth">
    <aside className="auth-field">
      <div className="auth-brand"><Route size={27}/><div>PotholeWatch<small>Road inspection and repair</small></div></div>
      <div className="auth-workflow">
        <h2>From road evidence to verified repair.</h2>
        <ol><li><Camera size={19}/>Capture evidence</li><li><LocateFixed size={19}/>Confirm the location</li><li><CheckCheck size={19}/>Verify the repair</li></ol>
      </div>
    </aside>
    <div className="auth-panel"><form className="panel auth-form" onSubmit={submit}>
      {health?.demo&&<p className="demo">Demo Mode · Synthetic records</p>}
      <h1>{title}</h1>{error&&<ErrorState message={error}/>}
      {signup&&health&&!demo&&!profile&&<p>Ask your PotholeWatch administrator for an invitation, then open the link in your email.</p>}
      {signup&&demo&&<label>Full name<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>}
      {(mode==='login'||mode==='forgot'||(signup&&demo))&&<label>{demo&&mode==='login'?'Email (optional for the shared demo login)':'Email'}<input required={!demo||signup} maxLength={254} type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete={signup?'email':'username'}/></label>}
      {mode!=='forgot'&&canSetPassword&&<label>{demo&&mode==='login'?'Demo password':'Password'}<span className="password">
        <input required minLength={newPassword?8:1} maxLength={128} value={password} type={show?'text':'password'} onChange={e=>setPassword(e.target.value)} autoComplete={newPassword?'new-password':'current-password'}/>
        <button type="button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff size={16}/>:<Eye size={16}/>}</button></span></label>}
      {signup&&canSetPassword&&<label>Confirm password<input required minLength={8} maxLength={128} type={show?'text':'password'} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
      {mode==='login'&&<label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Remember session</label>}
      {canSetPassword&&<button className="primary" disabled={busy||!health}>{busy?'Please wait…':mode==='forgot'?'Send recovery link':title}</button>}
      {mode==='login'?<div className="spread">{!demo&&<Link to="/forgot-password">Forgot password?</Link>}<Link to="/signup">Sign up</Link></div>:<Link to="/login">Back to sign in</Link>}
    </form></div>
  </main>
}
