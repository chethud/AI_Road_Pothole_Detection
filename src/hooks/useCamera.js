import {useCallback,useEffect,useRef,useState} from 'react'
export default function useCamera(){
  const ref=useRef(null),stream=useRef(null),generation=useRef(0)
  const [running,set]=useState(false),[pending,setPending]=useState(false)
  const stop=useCallback(()=>{
    generation.current++
    stream.current?.getTracks().forEach(track=>track.stop())
    stream.current=null
    if(ref.current)ref.current.srcObject=null
    set(false);setPending(false)
  },[])
  useEffect(()=>stop,[stop])
  async function start(facingMode){
    stop()
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access requires localhost or HTTPS.')
    setPending(true)
    const id=generation.current
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode, width:{ideal:960}},audio:false})
      if(id!==generation.current||!ref.current){media.getTracks().forEach(track=>track.stop());return}
      stream.current=media
      ref.current.srcObject=media
      await ref.current.play()
      if(id===generation.current)set(true)
    }catch(error){
      if(id!==generation.current)return
      stop()
      throw new Error(error.name==='NotAllowedError'?'Camera permission denied.':error.name==='NotFoundError'?'No camera found.':error.message)
    }finally{if(id===generation.current)setPending(false)}
  }
  return {ref,running,pending,start,stop}
}
