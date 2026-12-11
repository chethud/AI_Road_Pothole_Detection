'use client'
import dynamic from 'next/dynamic'
const Workspace=dynamic(()=>import('./workspace'),{ssr:false,loading:()=> <div className="state" role="status">Loading PotholeWatch...</div>})
export default function Boot({name}){return <Workspace name={name}/>}
