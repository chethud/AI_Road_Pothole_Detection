import axios from 'axios'
import {supabase} from './supabase'
export const api=axios.create({baseURL:'/api',timeout:45000})
api.interceptors.request.use(async config=>{
  if (config.url === '/health' || config.url === '/auth/demo' || config.url === '/auth/demo/signup') return config
  const token=sessionStorage.getItem('pw-demo') || localStorage.getItem('pw-demo') ||
    (supabase ? (await supabase.auth.getSession()).data.session?.access_token : null)
  if(token) config.headers.Authorization='Bearer '+token
  return config
})
api.interceptors.response.use(value=>value, async error=>{
  if(error.response?.status===401 && !['/health','/auth/demo','/auth/profile','/auth/logout'].includes(error.config?.url)) {
    window.dispatchEvent(new Event('pw-unauthorized'))
  }
  const response=error.response
  if(response?.data instanceof Blob && response.data.type.includes('json')){
    try{response.data=JSON.parse(await response.data.text())}catch{}
  }
  throw error
})
export const request=async (path,config)=>(await api(path,config)).data.data
export const errorText=error=>error.response?.data?.message || error.message || 'Request failed.'
export async function download(path,name,params){
  const response=await api.get(path,{params,responseType:'blob'})
  const url=URL.createObjectURL(response.data)
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
