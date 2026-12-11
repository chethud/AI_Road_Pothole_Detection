import {createClient} from '@supabase/supabase-js'
const url=process.env.NEXT_PUBLIC_SUPABASE_URL
const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
export const supabase=url && key ? createClient(url,key,{auth:{storage:{
  getItem:key=>sessionStorage.getItem(key) ?? localStorage.getItem(key),
  setItem:(key,value)=>(sessionStorage.getItem('pw-session-only') ? sessionStorage : localStorage).setItem(key,value),
  removeItem:key=>{sessionStorage.removeItem(key);localStorage.removeItem(key)}
}}}) : null
