import {useEffect,useRef,useState} from 'react'
import {Link} from '@/navigation'
import {Download,LocateFixed,MapPin,Route} from 'lucide-react'
import {Badge,EmptyState,Panel,Result,level} from '../components/ui'
import PotholeMap from '../components/PotholeMap'
import {fieldRunCsv,planFieldRun} from '../utils/fieldRun'
import {useData} from '../hooks/useData'

const DEFAULT_START={latitude:12.2958,longitude:76.6394}
const distance=km=>km<1?Math.round(km*1000)+' m':km.toFixed(2)+' km'

function Planner({data,defaultStart}){
  const [start,setStart]=useState(null),[mode,setMode]=useState('repair')
  const [order,setOrder]=useState('priority'),[limit,setLimit]=useState(4)
  const [gpsMessage,setGpsMessage]=useState(''),[locating,setLocating]=useState(false)
  const [visited,setVisited]=useState({repair:[],verify:[]})
  const request=useRef(0)
  useEffect(()=>()=>{request.current++},[])
  const origin=start||defaultStart
  const {stops,totalKm,skipped,remaining}=planFieldRun([...data.located,...data.unknown],origin,{mode,order,limit})
  const completed=visited[mode]
  const visitedCount=stops.filter(row=>completed.includes(row.id)).length

  function setOrigin(value){
    request.current++
    setStart(value);setGpsMessage('');setLocating(false)
  }
  function useDevice(){
    if(!navigator.geolocation){setGpsMessage('Device location is unavailable. Click the map to set your start.');return}
    const id=++request.current
    setLocating(true);setGpsMessage('Finding your location...')
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(id!==request.current)return
      setStart({latitude:coords.latitude,longitude:coords.longitude})
      setGpsMessage('Device start set (accuracy '+Math.round(coords.accuracy)+' m)')
      setLocating(false)
    },error=>{
      if(id!==request.current)return
      setGpsMessage(error.code===1?'Location permission denied. Click the map to set your start.':'Unable to locate your device. Click the map to set your start.')
      setLocating(false)
    },{enableHighAccuracy:true,timeout:10000,maximumAge:0})
  }
  function toggle(id){
    setVisited(current=>({...current,[mode]:current[mode].includes(id)
      ?current[mode].filter(value=>value!==id):[...current[mode],id]}))
  }
  function exportPlan(){
    const url=URL.createObjectURL(new Blob(['\ufeff',fieldRunCsv(stops,completed)],{type:'text/csv;charset=utf-8'}))
    const link=document.createElement('a')
    link.href=url;link.download='potholewatch-field-run.csv';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }

  return <>
    <Panel title="Plan your stops" actions={<button type="button" disabled={!stops.length} onClick={exportPlan}><Download size={16}/>Export run</button>}>
      <div className="field-run-filters">
        <label>Purpose<select aria-label="Purpose" value={mode} onChange={e=>setMode(e.target.value)}><option value="repair">Open repairs</option><option value="verify">Verify completed repairs</option></select></label>
        <label>Visit order<select aria-label="Visit order" value={order} onChange={e=>setOrder(e.target.value)}><option value="priority">Severity first</option><option value="nearest">Nearest next stop</option></select></label>
        <label>Stop limit<select aria-label="Stop limit" value={limit} onChange={e=>setLimit(Number(e.target.value))}>{[2,4,6,8,12].map(n=><option key={n}>{n}</option>)}</select></label>
      </div>
      <div className="actions"><button type="button" disabled={locating} onClick={useDevice}><LocateFixed size={16}/>Use device start</button>
        {start&&<button type="button" onClick={()=>setOrigin(null)}>Reset starting point</button>}
        <span className="run-status" role="status">{gpsMessage||(start?'Map start selected':'Using the workspace map center')}</span></div>
      <p>Click the map to set a starting point. Lines and distances are straight-line estimates.</p>
    </Panel>
    <div className="map-grid field-run-layout">
      <Panel title="Stop map"><PotholeMap rows={stops} plan={{start:origin,visited:completed}}
          onPick={({lat,lng})=>setOrigin({latitude:lat,longitude:lng})}/></Panel>
      <Panel title="Inspection itinerary" actions={<span className="queue-count">{visitedCount}/{stops.length} visited</span>}>
        {stops.length?<><div className="field-run-total"><Route size={17}/>{distance(totalKm)} straight-line total</div>
          <ol className="field-stops">{stops.map((row,index)=><li key={row.id}>
            <span className="stop-number">{index+1}</span>
            <div><Link to={'/records/'+row.id+'?focus=repair'} target="_blank" rel="noopener">{row.location_name||row.pothole_code}</Link>
              <small>{row.pothole_code} | {distance(row.legKm)} from {index===0?'start':'previous stop'}</small>
              <div className="field-stop-labels"><Badge value={level(row)}/>{!row.location_verified&&<span>Approximate location</span>}</div>
            </div>
            <label className="check"><input type="checkbox" checked={completed.includes(row.id)} onChange={()=>toggle(row.id)}
              aria-label={'Mark stop '+(index+1)+' visited'}/>Visited</label>
          </li>)}</ol>
          <small>Record links open in a new tab so you can return to this checklist. Record updates are saved separately.</small></>
          :<EmptyState>No matching records with coordinates.</EmptyState>}
        {skipped>0&&<p className="notice">{skipped} matching {skipped===1?'record needs':'records need'} coordinates. <Link to="/inspection">Review locations</Link></p>}
        {remaining>0&&<small>{remaining} more {remaining===1?'candidate':'candidates'} beyond the stop limit.</small>}
      </Panel>
    </div>
  </>
}
export default function FieldRun(){
  const data=useData('/map/potholes')
  const settings=useData('/settings')
  const config=settings.data
  const defaultStart=config?{latitude:config.default_map_latitude,longitude:config.default_map_longitude}:DEFAULT_START
  return <>
    <header className="field-hero field-run-hero">
      <div className="field-copy"><span className="field-kicker"><MapPin size={17}/> Field operations</span>
        <h1>Field Run Planner</h1><p>Turn your pothole inventory into an ordered list of stops for repairs or follow-up inspections.</p>
      </div>
    </header>
    <Result state={data}>{value=><Planner data={value} defaultStart={defaultStart}/>}</Result>
  </>
}
