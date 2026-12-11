import {useEffect,useState,useCallback} from 'react'
import {request,errorText} from '../services/api'
export function useData(path,params){
  const key=JSON.stringify(params||{})
  const [state,setState]=useState({loading:true,data:null,error:''})
  const [revision,setRevision]=useState(0)
  const reload=useCallback(()=>setRevision(value=>value+1),[])
  useEffect(()=>{
    if(!path)return
    const ctrl=new AbortController()
    setState({loading:true,data:null,error:''})
    request(path,{params:JSON.parse(key),signal:ctrl.signal})
      .then(data=>{if(!ctrl.signal.aborted)setState({data,loading:false,error:''})})
      .catch(error=>{if(!ctrl.signal.aborted)setState({data:null,loading:false,error:errorText(error)})})
    return ()=>ctrl.abort()
  },[path,key,revision])
  return {...state,reload}
}
