import {createContext,useCallback,useContext,useEffect,useState} from 'react'
import {request,errorText} from '../services/api'
import {supabase} from '../services/supabase'
const Auth=createContext(null)
export const useAuth=()=>useContext(Auth)
export function AuthProvider({children}){
  const [profile,setProfile]=useState(null),[health,setHealth]=useState(null),[loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const refresh=useCallback(async()=>{
    try{setProfile(await request('/auth/profile'))}
    catch(error){setProfile(null);if(error.response?.status!==401)setError(errorText(error))}
  },[])
  useEffect(()=>{
    request('/health').then(setHealth).catch(error=>setError(errorText(error))).then(refresh).finally(()=>setLoading(false))
  },[refresh])
  const logout=useCallback(async()=>{
    try{await request('/auth/logout',{method:'POST'})}catch{}
    sessionStorage.removeItem('pw-demo')
    localStorage.removeItem('pw-demo')
    if(supabase) await supabase.auth.signOut({scope:'local'})
    setProfile(null)
  },[])
  useEffect(()=>{
    window.addEventListener('pw-unauthorized',logout)
    return ()=>window.removeEventListener('pw-unauthorized',logout)
  },[logout])
  async function login(email,password,remember){
    if(health?.demo){
      const {token}=await request('/auth/demo',{method:'POST',data:{email,password}})
      sessionStorage.removeItem('pw-demo');localStorage.removeItem('pw-demo')
      ;(remember ? localStorage : sessionStorage).setItem('pw-demo',token)
    }else{
      if(!supabase)throw new Error('Configure the Supabase frontend environment first.')
      if(remember)sessionStorage.removeItem('pw-session-only')
      else sessionStorage.setItem('pw-session-only','true')
      const {error}=await supabase.auth.signInWithPassword({email,password})
      if(error)throw error
    }
    setProfile(await request('/auth/profile'))
    setError('')
  }
  return <Auth.Provider value={{profile,health,loading,error,login,logout,refresh}}>{children}</Auth.Provider>
}
