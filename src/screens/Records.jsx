import {useEffect,useState} from 'react'
import {Link,useNavigate,useParams,useSearchParams} from '@/navigation'
import toast from 'react-hot-toast'
import {api,download,errorText,request} from '../services/api'
import {useData} from '../hooks/useData'
import {Badge,EmptyState,Evidence,Filters,Panel,RecordsTable,Result,Select,STATUSES,SEVERITIES,date,level,percent} from '../components/ui'
import PotholeMap from '../components/PotholeMap'
import {LocationFields} from '../components/LocationFields'

const report=(type,filters)=>download('/reports/'+type,'potholewatch.'+type,filters).then(()=>toast.success('Report downloaded.')).catch(error=>toast.error(errorText(error)))
export function Reports(){
  const [filters,set]=useState({})
  const [busy,setBusy]=useState(false)
  async function generate(type){setBusy(true);try{await report(type,filters)}finally{setBusy(false)}}
  return <><div className="page-intro"><h1>Reports</h1><p>Download filtered detection records and repair summaries.</p></div>
    <Panel title="Report filters"><Filters filters={filters} set={set}/><div className="actions">
      <button className="primary" disabled={busy} onClick={()=>generate('pdf')}>Download PDF</button><button disabled={busy} onClick={()=>generate('csv')}>Download CSV</button>
    </div></Panel></>
}
export function Records(){
  const [params,setParams]=useSearchParams()
  const filters=Object.fromEntries(params)
  const [page,setPage]=useState(1)
  const state=useData('/potholes',{...filters,page})
  function change(value){setPage(1);setParams(Object.entries(value).filter(([,v])=>v),{replace:true})}
  return <><div className="page-intro spread"><div><h1>Pothole records</h1><p>Review evidence, verify severity, and maintain the road inventory.</p></div><button onClick={()=>report('csv',filters)}>Export CSV</button></div>
    <Panel><Filters filters={filters} set={change}/><div className="actions">
      <label>Sort<select value={filters.sort||''} onChange={e=>change({...filters,sort:e.target.value})}><option value="">Newest first</option><option value="severity">Severity first</option></select></label>
      <label className="check"><input type="checkbox" checked={filters.archived==='true'} onChange={e=>change({...filters,archived:e.target.checked?'true':''})}/>Archived records</label></div></Panel>
    <Panel title="Records"><Result state={state}>{data=><><RecordsTable rows={data.items}/><div className="pager">
      <span>{data.total} records · Page {data.page} of {Math.max(1,Math.ceil(data.total/data.size))}</span>
      <button disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><button disabled={page*data.size>=data.total} onClick={()=>setPage(page+1)}>Next</button>
    </div></>}</Result></Panel></>
}
function RepairForm({row,done}){
  const [status,set]=useState(row.status),[notes,setNotes]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false)
  async function submit(event,verify=false){
    event.preventDefault();setBusy(true)
    const data=new FormData()
    data.append('status',verify?'Repaired':status);data.append('repair_notes',notes)
    if(verify)data.append('verify','true')
    if(file)data.append('file',file)
    try{await api.patch('/potholes/'+row.id+'/status',data);toast.success('Repair update saved.');done()}
    catch(error){toast.error(errorText(error))}finally{setBusy(false)}
  }
  return <form className="repair-form" onSubmit={event=>submit(event)}>
    <Select label="Repair status" value={status} values={STATUSES} all={false} onChange={set}/>
    <label>Repair notes<textarea value={notes} maxLength={3000} onChange={e=>setNotes(e.target.value)}/></label>
    <label>Completion photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files[0])}/></label>
    <button className="primary" disabled={busy||row.is_archived}>Save repair update</button>
    {row.status==='Repaired'&&(row.repair_verified_at?<p>Repair verified {date(row.repair_verified_at)}</p>:<button type="button" disabled={busy||row.is_archived} onClick={event=>submit(event,true)}>Verify completed repair</button>)}
  </form>
}
export function Repairs(){
  const state=useData('/map/potholes',{sort:'severity'})
  const [editing,setEditing]=useState(null)
  return <><div className="page-intro"><h1>Repair management</h1><p>Review priorities and track status through completion.</p></div>
    <Result state={state}>{data=><div className="kanban">{STATUSES.map(status=>{
      const rows=[...data.located,...data.unknown].filter(row=>row.status===status).sort((a,b)=>SEVERITIES.indexOf(level(b))-SEVERITIES.indexOf(level(a)))
      return <Panel title={status+' · '+rows.length} key={status}>{rows.length?rows.map(row=><article className="repair-card" key={row.id}>
        <Evidence path={row.annotated_image_path}/><div className="spread"><Link to={'/records/'+row.id}>{row.pothole_code}</Link><Badge value={level(row)}/></div>
        <p>{row.location_name||'Unknown location'}<small>{date(row.first_detected_at)}</small></p>
        {editing===row.id?<><RepairForm row={row} done={()=>{setEditing(null);state.reload()}}/><button onClick={()=>setEditing(null)}>Cancel</button></>:<button onClick={()=>setEditing(row.id)}>Update repair</button>}
      </article>):<EmptyState>No records in this column.</EmptyState>}</Panel>
    })}</div>}</Result></>
}
function DetailPanel({row,reload}){
  const [params]=useSearchParams()
  const focus=params.get('focus')
  useEffect(()=>{
    if(focus!=='location'&&focus!=='repair')return
    const section=document.getElementById('record-'+focus)
    section?.focus({preventScroll:true})
    section?.scrollIntoView({block:'start'})
  },[focus])
  const navigate=useNavigate()
  const history=useData('/potholes/'+row.id+'/history')
  const [gps,setGps]=useState({latitude:row.latitude,longitude:row.longitude,gps_accuracy:row.gps_accuracy,location_name:row.location_name,location_source:row.location_source,timestamp:row.gps_captured_at?new Date(row.gps_captured_at).getTime():undefined})
  const [notes,setNotes]=useState(row.notes)
  const [verified,setVerified]=useState(row.verified_severity||'')
  const [busy,setBusy]=useState(false)
  const [confirm,setConfirm]=useState(null)
  async function change(suffix,method,data){
    setBusy(true)
    try{await request('/potholes/'+row.id+suffix,{method,data});toast.success('Record updated.');if(method==='DELETE')navigate('/records');else{reload();history.reload()}}
    catch(error){toast.error(errorText(error))}finally{setBusy(false);setConfirm(null)}
  }
  return <>
    <div className="page-intro spread"><div><Link to="/records">← Pothole records</Link><h1>{row.pothole_code}</h1><p>{row.location_name||'Unknown location'} · {date(row.first_detected_at)}</p></div><Badge value={row.status}/></div>
    <Panel title="Detection evidence"><div className="columns">
      {row.original_image_path?<div><h3>Original</h3><Evidence path={row.original_image_path}/></div>:<EmptyState>No original image is attached.</EmptyState>}
      {row.annotated_image_path&&<div><h3>Annotated</h3><Evidence path={row.annotated_image_path}/></div>}
    </div><div className="legend"><span>Confidence {percent(row.confidence)}</span><span>Estimated <Badge value={row.estimated_severity}/></span><span>Verified {row.verified_severity||'—'}</span><span>{row.observation_count} observation(s)</span></div></Panel>
    <div className="columns"><Panel title="Verify record">
      <label>Verified severity<select value={verified} onChange={e=>setVerified(e.target.value)}><option value="">Unverified</option>{SEVERITIES.map(s=><option key={s}>{s}</option>)}</select></label>
      <button disabled={busy} onClick={()=>change('/severity','PATCH',{verified_severity:verified||null})}>Save severity</button>
      <label>Administrator notes<textarea maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      <button disabled={busy} onClick={()=>change('','PATCH',{notes})}>Save notes</button>
    </Panel><div id="record-repair" className="workflow-target" tabIndex={-1}><Panel title="Repair update"><RepairForm row={row} done={()=>{reload();history.reload()}}/></Panel></div></div>
    <div id="record-location" className="workflow-target" tabIndex={-1}><Panel title="Location"><p>{row.location_verified?'Verified location':row.latitude==null?'Unknown location':'Approximate location'} · {row.location_source} {row.gps_accuracy!=null&&' · ±'+row.gps_accuracy+' m'}</p>{row.gps_captured_at&&<p>GPS recorded {date(row.gps_captured_at)}</p>}<LocationFields value={gps} set={setGps}/><button className="primary" disabled={busy} onClick={()=>change('/location','PATCH',gps)}>Save location</button></Panel></div>
    <Result state={history}>{data=><div className="columns"><Panel title="Repair history">{data.repair_history.length?<ul className="compact-list">{data.repair_history.map(entry=><li key={entry.id}><div><strong>{entry.previous_status} → {entry.new_status}</strong><small>{entry.verified?'Repair verified · ':''}{entry.repair_notes||'No notes'}</small><small>Updated by {entry.updated_by||'Former administrator'}</small><Evidence path={entry.repair_image_path}/></div><span>{date(entry.updated_at)}</span></li>)}</ul>:<EmptyState>No repair history.</EmptyState>}</Panel>
      <Panel title="Detection history">{data.detection_history.length?<ul className="compact-list">{data.detection_history.map(entry=><li key={entry.id}><Evidence path={entry.image_path} className="thumbnail"/><span>{entry.source_type} · {percent(entry.confidence)}</span><span>{date(entry.detected_at)}</span></li>)}</ul>:<EmptyState>No saved observations.</EmptyState>}</Panel></div>}</Result>
    <Panel title="Record lifecycle"><div className="actions">{row.is_archived?<><button disabled={busy} onClick={()=>change('/restore','POST')}>Restore record</button><button className="danger" onClick={()=>setConfirm('delete')}>Permanently delete</button></>:<button onClick={()=>setConfirm('archive')}>Archive record</button>}</div>
    {confirm&&<div className="notice" role="alert"><p>{confirm==='delete'?'Permanently delete this record and its history?':'Archive this record?'}</p><div className="actions"><button className="danger" disabled={busy} onClick={()=>confirm==='delete'?change('','DELETE'):change('','PATCH',{is_archived:true})}>Confirm</button><button onClick={()=>setConfirm(null)}>Cancel</button></div></div>}</Panel>
  </>
}
export function Details(){
  const {id}=useParams()
  const state=useData('/potholes/'+id)
  return <Result state={state}>{row=><DetailPanel key={row.id} row={row} reload={state.reload}/>}</Result>
}
