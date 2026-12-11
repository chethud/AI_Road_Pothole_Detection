import {Component,useEffect,useState} from 'react'
import {CircleAlert,Inbox,LoaderCircle} from 'lucide-react'
import {Link,Navigate} from '@/navigation'
import {useAuth} from '../context/AuthContext'
import {api} from '../services/api'
export const SEVERITIES=['Low','Medium','High']
export const STATUSES=['Pending','In Progress','Repaired']
export const SOURCES=['Image','Video','Live Camera']
export const level=row=>row.verified_severity||row.estimated_severity
export const date=value=>value?new Date(value).toLocaleString(): '—'
export const percent=value=>value==null?'—':Math.round(value*100)+'%'
export const Badge=({value})=><span className={'badge '+(value||'').toLowerCase().replaceAll(' ','-')}>{value||'Unknown'}</span>
export const LoadingSpinner=()=> <div className="state" role="status"><LoaderCircle className="spin" size={20}/> Loading…</div>
export const EmptyState=({children='No records match these filters.'})=><div className="state"><Inbox size={22}/>{children}</div>
export const ErrorState=({message,retry})=><div className="state error" role="alert"><CircleAlert size={20}/>{message}{retry&&<button onClick={retry}>Try again</button>}</div>
export function Result({state,children}){
  if(state.loading)return <LoadingSpinner/>
  if(state.error)return <ErrorState message={state.error} retry={state.reload}/>
  return children(state.data)
}
export function ProtectedRoute({children}){
  const {profile,loading}=useAuth()
  return loading?<LoadingSpinner/>:profile?children:<Navigate to="/login" replace/>
}
export class ErrorBoundary extends Component{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<ErrorState message="This screen encountered an unexpected error." retry={()=>window.location.reload()}/>:this.props.children}
}
export function Evidence({path,alt='Pothole evidence',className=''}){
  const [url,setUrl]=useState('')
  useEffect(()=>{
    if(!path)return
    const controller=new AbortController()
    let objectUrl
    api.get('/media/'+path,{responseType:'blob',signal:controller.signal}).then(({data})=>{
      if(controller.signal.aborted)return
      objectUrl=URL.createObjectURL(data);setUrl(objectUrl)
    }).catch(()=>setUrl(''))
    return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[path])
  return url?<img className={className} src={url} alt={alt} loading="lazy"/>:null
}
export function Select({label,values,value,onChange,all=true}){
  return <label>{label}<select aria-label={label} value={value||''} onChange={e=>onChange(e.target.value)}>{all&&<option value="">All</option>}{values.map(option=><option key={option}>{option}</option>)}</select></label>
}
export function Filters({filters,set,compact=false}){
  const field=(key,value)=>set({...filters,[key]:value})
  return <div className="filters">
    {!compact&&<><label>Search records<input value={filters.q||''} placeholder="ID or location" onChange={e=>field('q',e.target.value)}/></label>
    <Select label="Severity" values={SEVERITIES} value={filters.severity} onChange={v=>field('severity',v)}/>
    <Select label="Repair status" values={STATUSES} value={filters.status} onChange={v=>field('status',v)}/>
    <Select label="Source" values={SOURCES} value={filters.source} onChange={v=>field('source',v)}/></>}
    <label>From<input type="date" value={filters.start||''} onChange={e=>field('start',e.target.value)}/></label>
    <label>To<input type="date" value={filters.end||''} min={filters.start} onChange={e=>field('end',e.target.value)}/></label>
  </div>
}
export function Panel({title,actions,children}){
  return <section className="panel">{title&&<header className="panel-head"><h2>{title}</h2>{actions}</header>}{children}</section>
}
export function RecordsTable({rows}){
  if(!rows.length)return <EmptyState/>
  return <div className="table-wrap"><table>
    <thead><tr>{['Record','Location','Confidence','Severity','Repair status','Source','Observations','Detected','Actions'].map(name=><th key={name}>{name}</th>)}</tr></thead>
    <tbody>{rows.map(row=><tr key={row.id}><td><span className="record-code"><Evidence path={row.annotated_image_path} className="thumbnail"/>{row.pothole_code}</span></td>
      <td>{row.location_name||'Unknown'}</td><td>{percent(row.confidence)}</td><td><Badge value={level(row)}/></td>
      <td><Badge value={row.status}/></td><td>{row.source_type}</td><td>{row.observation_count}</td><td>{date(row.first_detected_at)}</td>
      <td><Link to={'/records/'+row.id}>Details</Link></td></tr>)}</tbody>
  </table></div>
}
