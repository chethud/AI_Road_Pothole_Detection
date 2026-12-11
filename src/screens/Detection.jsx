import {Link} from '@/navigation'
import {useEffect,useRef,useState} from 'react'
import {Camera,CloudUpload,Download,ScanLine} from 'lucide-react'
import toast from 'react-hot-toast'
import {Badge,EmptyState,ErrorState,Panel,Result,percent} from '../components/ui'
import {LocationFields} from '../components/LocationFields'
import {api,download,errorText,request} from '../services/api'
import {useData} from '../hooks/useData'
import {infer,saveDetection} from '../hooks/useDetection'
import useCamera from '../hooks/useCamera'
import useGeolocation from '../hooks/useGeolocation'

function usePreview(file){
  const [url,set]=useState('')
  useEffect(()=>{
    if(!file){set('');return}
    const value=URL.createObjectURL(file);set(value)
    return ()=>URL.revokeObjectURL(value)
  },[file])
  return url
}
export function validFile(file,video=false){
  if(!file)return ''
  if(!(video?/\.(mp4|avi|mov)$/i:/\.(jpe?g|png|webp)$/i).test(file.name))return video?'Choose MP4, AVI, or MOV.':'Choose JPG, PNG, or WEBP.'
  if(file.size>(video?100:10)*1024**2)return 'The file exceeds the upload size limit.'
  return ''
}
function RoadVideoPreview({src,points,setPoints,disabled}){
  const ref=useRef(null)
  const [drawing,setDrawing]=useState(false)
  const [metadata,setMetadata]=useState(false)
  const [previewError,setPreviewError]=useState(false)
  const path=points.map(([x,y])=>[x*1000,y*1000].join(',')).join(' ')
  function add(event){
    if(!drawing||disabled||points.length>=12)return
    const {left,top,width,height}=event.currentTarget.getBoundingClientRect()
    setPoints([...points,[(event.clientX-left)/width,(event.clientY-top)/height]])
  }
  return <div className="road-picker">
    <div className="road-preview">
      <video ref={ref} src={src} controls={!drawing||disabled} playsInline onLoadedMetadata={()=>{setMetadata(true);setPreviewError(false)}} onError={()=>{setPreviewError(true);setMetadata(false);setDrawing(false)}}/>
      {metadata&&(drawing||points.length>0)&&<svg className={'road-overlay '+(drawing&&!disabled?'draw':'')} viewBox="0 0 1000 1000"
        preserveAspectRatio="none" aria-label="Selected road boundary" onClick={add}>
        <polygon points={path} fill={points.length>=3?'#22c55e33':'none'} stroke="#86efac" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
        {points.map(([x,y],index)=><circle key={index} cx={x*1000} cy={y*1000} r="7" fill="#ecfdf5" stroke="#166534" vectorEffect="non-scaling-stroke"/>)}
      </svg>}
    </div>
    <div className="actions">
      <button type="button" disabled={!metadata||disabled} onClick={()=>{ref.current?.pause();setDrawing(!drawing)}}>{drawing?'Finish drawing':'Draw road area'}</button>
      {points.length>0&&<button type="button" disabled={disabled} onClick={()=>setPoints(points.slice(0,-1))}>Undo point</button>}
      {points.length>0&&<button type="button" disabled={disabled} onClick={()=>{setPoints([]);setDrawing(false)}}>Clear road area</button>}
    </div>
    {previewError&&<p className="notice">This browser cannot preview the source file. You can still process it and play the MP4 result. For road-area selection, upload a browser-playable MP4.</p>}
    {drawing&&<p>Click 3–12 points around the road in order. The last point connects to the first.</p>}
    <small>{points.length>=3?'Road area selected. Check it at several points in the clip.':'Optional. Draw around the road to exclude roofs, vegetation, and other background.'} The area stays fixed on screen.</small>
  </div>
}
function Upload({file,choose,video=false,disabled,points,setPoints}){
  const preview=usePreview(file)
  const input=useRef(null)
  return <div>
    <div className="drop" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!disabled)choose(e.dataTransfer.files[0])}}>
      <CloudUpload size={30}/><strong>{video?'Drop a road video':'Drop a road image'}</strong>
      <small>{video?'MP4, AVI, MOV · up to 100 MB':'JPG, PNG, WEBP · up to 10 MB'}</small>
      <button disabled={disabled} onClick={()=>input.current.click()}>Browse files</button>
      <input ref={input} hidden type="file" aria-label="Upload evidence" accept={video?'.mp4,.avi,.mov':'.jpg,.jpeg,.png,.webp'} onChange={e=>{choose(e.target.files[0]);e.target.value=''}}/>
    </div>
    {file&&<div className="upload-preview">{preview&&(video?<RoadVideoPreview key={preview} src={preview} points={points} setPoints={setPoints} disabled={disabled}/>:<img src={preview} alt="Uploaded road surface"/>)}
      <div className="spread"><span>{file.name} · {(file.size/1024).toFixed(0)} KB</span><button disabled={disabled} onClick={()=>choose(null)}>Remove</button></div></div>}
  </div>
}
function ModelNotice(){
  const model=useData('/model/status')
  return <Result state={model}>{data=>!data.weights_present&&<ErrorState message="Model not loaded. Install trained pothole weights in backend/models/best.pt to enable inference."/>}</Result>
}
export function DetectionResult({detections,elapsed,gps,device=true,defaultLocation={},selectByDefault=true}){
  const [selected,set]=useState(()=>new Set(selectByDefault?detections.map(item=>item.id):[]))
  const [location,setLocation]=useState(defaultLocation)
  const [saved,setSaved]=useState({})
  const [busy,setBusy]=useState(false)
  async function save(){
    setBusy(true)
    const results={}
    try{
      for(const item of detections.filter(row=>selected.has(row.id)&&!saved[row.id])){
        const formHasCoordinates=location.latitude!=null&&location.latitude!==''
        const point=formHasCoordinates?location:{...location,...(item.useSuggested?item.gps:null)}
        results[item.id]=await saveDetection(item.id,point)
      }
      toast.success('Selected detections saved.')
    }catch(error){toast.error(errorText(error))}
    finally{setSaved(previous=>({...previous,...results}));setBusy(false)}
  }
  const toggle=id=>set(previous=>{const copy=new Set(previous);if(copy.has(id))copy.delete(id);else copy.add(id);return copy})
  if(!detections.length)return <EmptyState>No potholes detected above the configured threshold.</EmptyState>
  return <>
    <p><strong>{detections.length}</strong> detections {elapsed!=null&&' · '+elapsed+' ms inference'}</p>
    <div className="detection-list">{detections.map((item,index)=><div className="detection-card" key={item.id}>
      {item.preview&&<img src={item.preview} alt={'Evidence for detection '+(index+1)}/>}
      <label className="check"><input type="checkbox" checked={selected.has(item.id)} disabled={!!saved[item.id]||busy} onChange={()=>toggle(item.id)}/>Detection {index+1}</label>
      <Badge value={item.estimated_severity}/> <span>{percent(item.confidence)} confidence</span>
      {item.seconds!=null&&<small>{item.seconds}s · {item.gps?'Approximate GPS match available':'No aligned GPS point'}</small>}
      {saved[item.id]&&<small>Saved as <Link to={'/records/'+saved[item.id].record.id+'?focus=location'}>{saved[item.id].record.pothole_code}</Link>{saved[item.id].nearby.length>0&&' · Review nearby '+saved[item.id].nearby.join(', ')}</small>}
    </div>)}</div>
    <LocationFields value={location} set={setLocation} suggestion={gps} device={device}/>
    <button className="primary" disabled={busy||!detections.some(item=>selected.has(item.id)&&!saved[item.id])} onClick={save}>Save selected detections</button>
    {Object.keys(saved).length>0&&<Link className="button" to="/inspection">Continue at Inspection Desk</Link>}
  </>
}
export function ImageDetection(){
  const [file,setFile]=useState(null),[result,setResult]=useState(null),[confidence,setConfidence]=useState(null)
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState('')
  const config=useData('/settings')
  const active=confidence??config.data?.confidence_threshold??.5
  function choose(value){
    const message=validFile(value)
    setFailure(message);setResult(null);setFile(message?null:value)
  }
  async function scan(){
    setBusy(true);setResult(null);setFailure('')
    try{setResult(await infer('image',file,{confidence_threshold:active}))}
    catch(error){setFailure(errorText(error))}finally{setBusy(false)}
  }
  return <><div className="page-intro"><h1>Image detection</h1><p>Analyze a road image and review individual potholes before saving.</p></div>
    <ModelNotice/><Panel title="Image input"><Upload file={file} choose={choose} disabled={busy}/>
      <label>Confidence threshold · {Math.round(active*100)}%<input type="range" min=".01" max="1" step=".01" value={active} onChange={e=>setConfidence(+e.target.value)}/></label>
      <div className="actions"><button className="primary" disabled={!file||busy} onClick={scan}><ScanLine size={16}/>{busy?'Analyzing…':'Detect potholes'}</button><button disabled={busy} onClick={()=>{choose(null);setConfidence(null)}}>Reset</button></div>
    </Panel>{failure&&<ErrorState message={failure}/>}
    {result&&<Panel title="Detection results" actions={<div className="actions">{result.run_id&&<Link to={'/history/'+result.run_id}>View in History</Link>}<a className="button" href={result.annotated} download="potholewatch-annotated.jpg"><Download size={15}/>Download image</a></div>}>
      <div className="columns"><div><h3>Original</h3><img src={result.original} alt="Original road image"/></div><div><h3>Annotated</h3><img src={result.annotated} alt="Detection bounding boxes"/></div></div>
      <DetectionResult detections={result.detections} elapsed={result.inference_ms} gps={result.gps}/>
    </Panel>}</>
}
export function VideoDetection(){
  const [points,setPoints]=useState([]),[threshold,setThreshold]=useState(null),[smallFeatures,setSmallFeatures]=useState(false)
  const [file,setFile]=useState(null),[gps,setGps]=useState(null),[sampling,setSampling]=useState(null)
  const [job,setJob]=useState(null),[status,setStatus]=useState(null),[result,setResult]=useState(null)
  const [output,setOutput]=useState(''),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[useGps,setUseGps]=useState(false),[pollRevision,restartPoll]=useState(0)
  const config=useData('/settings')
  const stride=sampling??config.data?.frame_sampling_rate??5
  const confidence=threshold??(smallFeatures ? .25 : config.data?.confidence_threshold??.5)
  useEffect(()=>{
    if(!job)return
    const controller=new AbortController()
    let timer,url
    async function poll(){
      try{
        const next=await request('/detect/video/'+job,{signal:controller.signal})
        if(controller.signal.aborted)return
        setStatus(next)
        if(next.state==='Completed'){
          const info=await request('/detect/video/'+job+'/result',{signal:controller.signal})
          if(controller.signal.aborted)return
          setResult(info)
          if(info.format==='.mp4'){
            const response=await api.get('/detect/video/'+job+'/result',{params:{download:true},responseType:'blob',signal:controller.signal})
            if(!controller.signal.aborted){url=URL.createObjectURL(response.data);setOutput(url)}
          }
        }else if(next.state==='Failed'){setFailure(next.error)}
        else if(next.state!=='Cancelled')timer=setTimeout(poll,900)
      }catch(error){if(!controller.signal.aborted)setFailure(errorText(error))}
    }
    poll()
    return ()=>{controller.abort();clearTimeout(timer);if(url)URL.revokeObjectURL(url)}
  },[job,pollRevision])
  const processing=!!job&&(!status||['Queued','Processing'].includes(status.state))
  function choose(value){
    const message=validFile(value,true)
    setPoints([])
    setFailure(message);setFile(message?null:value);setJob(null);setStatus(null);setResult(null);setOutput('')
  }
  async function start(enhanced=smallFeatures,cutoff=confidence){
    setBusy(true);setFailure('');setJob(null);setOutput('');setResult(null);setStatus(null)
    try{const data=await infer('video',file,{sampling:stride,confidence_threshold:cutoff,small_features:String(enhanced),...(points.length>=3?{road_area:JSON.stringify(points)}:{}),...(gps?{gps}:{})});setJob(data.id)}
    catch(error){setFailure(errorText(error))}finally{setBusy(false)}
  }
  async function cancel(){try{await request('/detect/video/'+job+'/cancel',{method:'POST'});restartPoll(value=>value+1)}catch(error){toast.error(errorText(error))}}
  return <><div className="page-intro"><h1>Video detection</h1><p>Analyze recorded road footage and review detections grouped by tracking ID.</p></div><ModelNotice/>
    <Panel title="Video input"><Upload file={file} choose={choose} video disabled={busy||processing} points={points} setPoints={setPoints}/>
      <div className="filters"><label>Sample every N frames<input type="number" min="1" max="120" value={stride} onChange={e=>setSampling(e.target.value)} disabled={processing}/></label>
      <label>Optional timestamp-aligned GPS CSV<input type="file" accept=".csv" onChange={e=>setGps(e.target.files[0])} disabled={processing}/></label></div>
      <small>CSV columns are seconds, latitude, longitude, and optional gps_accuracy. Seconds are elapsed video time.</small>
      <label className="check"><input type="checkbox" checked={smallFeatures} disabled={busy||processing}
        onChange={e=>{setSmallFeatures(e.target.checked);setThreshold(null)}}/>Small potholes / drone footage</label>
      {smallFeatures&&<small>Scans overlapping crops. Processing takes longer and candidates need review.</small>}
      <label>Confidence threshold · {Math.round(confidence*100)}%<input type="range" min=".01" max="1" step=".01" value={confidence} onChange={e=>setThreshold(+e.target.value)} disabled={processing||busy}/></label>
      <div className="actions"><button className="primary" disabled={!file||busy||processing||(points.length>0&&points.length<3)} onClick={()=>start()}>{busy?'Uploading…':'Start processing'}</button>{processing&&<button onClick={cancel}>Cancel processing</button>}</div>
    </Panel>{failure&&<ErrorState message={failure} retry={job&&status?.state!=='Failed'&&status?.state!=='Cancelled'?()=>{setFailure('');setOutput('');restartPoll(value=>value+1)}:undefined}/>}
    {status&&<Panel title={'Job · '+status.state}><progress value={status.progress||0} max="100"/><p>{status.processed_frames||0} / {status.total_frames||'unknown'} frames · {status.progress||0}% {status.seconds!=null?' · '+status.seconds+' seconds':''}</p></Panel>}
    {result&&<Panel title="Tracked evidence" actions={<div className="actions"><Link to={'/history/'+job}>View in History</Link><button onClick={()=>download('/detect/video/'+job+'/result','potholewatch'+result.format,{download:true}).catch(error=>toast.error(errorText(error)))}>Download video</button></div>}>
      {output?<video src={output} aria-label="Processed video" controls playsInline onError={()=>setFailure("The video could not play. Try reloading it or download the processed file.")}/>:result.format!=='.mp4'&&<p className="notice">Download the AVI output to view it in a compatible player.</p>}
      <p>{status.tracked_detection_count} track IDs. One physical pothole can appear under multiple IDs.</p>
      {result.detections.some(item=>item.gps)&&<label className="check"><input type="checkbox" checked={useGps} onChange={e=>setUseGps(e.target.checked)}/>Use approximate aligned GPS for tracks without manual coordinates</label>}
      {!result.detections.length&&!smallFeatures&&<button type="button" onClick={()=>{setSmallFeatures(true);setThreshold(null);start(true,.25)}}>Retry for small potholes</button>}
      {result.detections.length>0&&<p>Select the candidates that show an actual pothole before saving.</p>}
      <DetectionResult selectByDefault={false} key={job} detections={result.detections.map(item=>({...item,useSuggested:useGps}))} device={false}/>
    </Panel>}</>
}
export function LiveDetection(){
  const camera=useCamera()
  const [facing,setFacing]=useState('environment'),[detecting,setDetecting]=useState(false),[watch,setWatch]=useState(false)
  const [latest,setLatest]=useState(null),[gallery,setGallery]=useState([]),[failure,setFailure]=useState(''),[seconds,setSeconds]=useState(0)
  const gps=useGeolocation(watch&&detecting)
  const pointRef=useRef(null)
  useEffect(()=>{pointRef.current=gps.point},[gps.point])
  const config=useData('/settings')
  const [auto,setAuto]=useState(null)
  const autoSave=auto??config.data?.auto_save_enabled??false
  const rate=config.data?.live_detection_rate||2
  const running=camera.running
  useEffect(()=>{
    if(!running)return
    const started=Date.now()
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-started)/1000)),1000)
    return ()=>clearInterval(timer)
  },[running])
  useEffect(()=>{
    if(!running||!detecting)return
    const ctrl=new AbortController()
    const canvas=document.createElement('canvas')
    const sessionId=crypto.randomUUID()
    let timer,last=0,lastSaved=0
    async function next(){
      const video=camera.ref.current
      if(ctrl.signal.aborted||!video)return
      try{
        if(video.videoWidth&&video.videoHeight){
          const width=Math.min(video.videoWidth,960)
          canvas.width=width;canvas.height=Math.round(video.videoHeight*width/video.videoWidth)
          canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height)
          const sample=pointRef.current
          const point=sample&&Date.now()-sample.timestamp<=10000&&sample.gps_accuracy<=50?sample:null
          const frame=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8))
          if(!frame||ctrl.signal.aborted)return
          const data=await infer('frame',frame,{session_id:sessionId},ctrl.signal)
          if(ctrl.signal.aborted)return
          const time=performance.now()
          setLatest({...data,fps:last?1000/(time-last):0})
          last=time
          if(data.detections.length){
            const shot={...data,point}
            setGallery(previous=>[shot,...previous].slice(0,6))
            if(autoSave&&time-lastSaved>5000){
              lastSaved=time
              for(const item of data.detections) {
                if(ctrl.signal.aborted)break
                await request('/detections/save',{method:'POST',data:{...point,detection_id:item.id},signal:ctrl.signal})
              }
            }
          }
          setFailure('')
        }
      }catch(error){
        if(ctrl.signal.aborted)return
        setFailure(errorText(error))
        if(error.response?.status===503){setDetecting(false);return}
      }
      if(!ctrl.signal.aborted)timer=setTimeout(next,1000/rate)
    }
    next()
    return ()=>{ctrl.abort();clearTimeout(timer)}
  },[camera.ref,running,detecting,rate,autoSave])
  const stop=()=>{setDetecting(false);camera.stop();setLatest(null);setWatch(false)}
  return <><div className="page-intro"><h1>Live detection</h1><p>Review camera frames and optionally associate fresh device coordinates.</p></div><ModelNotice/>
    <Panel title="Camera session"><div className="camera-view"><video ref={camera.ref} muted playsInline style={{aspectRatio:latest?latest.image_width+'/'+latest.image_height:undefined}}/>
      {running&&detecting&&latest&&<svg className="overlay" viewBox={'0 0 '+latest.image_width+' '+latest.image_height} preserveAspectRatio="xMidYMid meet" aria-label="Detected pothole boundaries">{latest.detections.map(item=>{
        const [x,y,x2,y2]=item.bounding_box
        return <g key={item.id}><rect x={x} y={y} width={x2-x} height={y2-y} fill="none" stroke="#22c55e" strokeWidth="3"/><text x={x} y={Math.max(16,y-5)} fill="#fff" stroke="#14532d" strokeWidth="3" paintOrder="stroke" fontSize="16">{item.estimated_severity} · {percent(item.confidence)}</text></g>
      })}</svg>}</div>
      <div className="actions"><label>Camera<select value={facing} onChange={e=>setFacing(e.target.value)} disabled={running||camera.pending}><option value="environment">Rear / default</option><option value="user">Front</option></select></label>
        {running||camera.pending?<button onClick={stop}>Stop camera</button>:<button onClick={()=>{setFailure('');camera.start(facing).catch(error=>setFailure(errorText(error)))}}><Camera size={16}/>Start camera</button>}
        <button className="primary" disabled={!running} onClick={()=>setDetecting(!detecting)}>{detecting?'Pause detection':'Start detection'}</button>
      </div><div className="actions"><label className="check"><input type="checkbox" checked={watch} onChange={e=>setWatch(e.target.checked)}/>Track device GPS</label>
      <label className="check"><input type="checkbox" checked={autoSave} onChange={e=>setAuto(e.target.checked)}/>Automatically save detections (5-second interval)</label></div>
      <p>{running?seconds+' s session':'Camera idle'} · GPS {gps.status} {gps.point&&' · '+gps.point.latitude.toFixed(5)+', '+gps.point.longitude.toFixed(5)+' · ±'+Math.round(gps.point.gps_accuracy)+' m'}</p>
      {latest&&<p>{latest.detections.length} potholes · {latest.fps.toFixed(1)} measured FPS · {latest.inference_ms} ms inference</p>}
    </Panel>{failure&&<ErrorState message={failure}/>}
    <Panel title="Recent live detections">{gallery.length?gallery.map(shot=><details className="live-result" key={shot.detections[0].id}><summary>{shot.detections.length} detection(s) · {shot.inference_ms} ms</summary>
      <img src={shot.annotated} alt="Annotated camera frame"/><DetectionResult detections={shot.detections} defaultLocation={shot.point||{}} device={false}/>
    </details>):<EmptyState>No detections in this session.</EmptyState>}</Panel></>
}
