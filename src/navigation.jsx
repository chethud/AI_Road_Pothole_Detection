'use client'
import {useEffect} from 'react'
import NextLink from 'next/link'
import {usePathname,useRouter,useSearchParams as useNextSearchParams} from 'next/navigation'

const visitState=new Map()
export function Link({to,...props}){return <NextLink href={to} {...props}/>}
export function NavLink({to,end=false,className='',...props}){
  const path=usePathname()
  const active=path===to||(!end&&path.startsWith(to+'/'))
  return <Link to={to} className={active?(className+' active').trim():className} aria-current={active?'page':undefined} {...props}/>
}
export function useNavigate(){
  const router=useRouter()
  return (to,options={})=>{
    if(options.state)visitState.set(to,options.state)
    else visitState.delete(to)
    if(options.replace)router.replace(to)
    else router.push(to)
  }
}
export function useLocation(){
  const pathname=usePathname()
  return {pathname,state:visitState.get(pathname)}
}
export function useParams(){
  const pathname=usePathname()
  return {id:pathname.split('/')[2]}
}
export function useSearchParams(){
  const params=useNextSearchParams(), pathname=usePathname(), router=useRouter()
  return [params,(value,options={})=>{
    const query=new URLSearchParams(value).toString()
    const to=pathname+(query?'?'+query:'')
    if(options.replace)router.replace(to,{scroll:false})
    else router.push(to,{scroll:false})
  }]
}
export function Navigate({to,replace=false}){
  const router=useRouter()
  useEffect(()=>{
    if(replace)router.replace(to)
    else router.push(to)
  },[replace,router,to])
  return null
}
