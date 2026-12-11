import {notFound} from 'next/navigation'
import Boot from '../boot'
const topPages=new Set(['','login','signup','forgot-password','reset-password','inspection','field-run','image','video','live','map','records','repairs','analytics','reports','history','settings'])
export default async function Page({params}){
  const {segments=[]}=await params
  const [name='']=segments
  if(segments.length>1&&!(segments.length===2&&['records','history'].includes(name)))notFound()
  if(!topPages.has(name))notFound()
  return <Boot name={segments.length===2?name+'-detail':name}/>
}
