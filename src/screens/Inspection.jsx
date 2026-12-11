import {ArrowDownRight,ArrowRight,Camera,CheckCheck,ClipboardCheck,Image,LocateFixed,Video,Wrench} from 'lucide-react'
import {Link} from '@/navigation'
import {Badge,EmptyState,Panel,Result,level} from '../components/ui'
import {useData} from '../hooks/useData'

export function buildQueues({located,unknown}){
  const rows=[...located,...unknown]
  return {
    locate:rows.filter(row=>!row.location_verified),
    repair:rows.filter(row=>row.status!=='Repaired').sort((a,b)=>{
      const rank={High:0,Medium:1,Low:2}
      return rank[level(a)]-rank[level(b)]
    }),
    verify:rows.filter(row=>row.status==='Repaired'&&!row.repair_verified_at)
  }
}
const stages=[
  {key:'locate',label:'Review locations',icon:LocateFixed,description:'Confirm approximate coordinates or add a missing location.',empty:'All locations reviewed.',target:'location'},
  {key:'repair',label:'Move repairs forward',icon:Wrench,description:'Open active repairs in severity order.',empty:'No open repairs.',target:'repair'},
  {key:'verify',label:'Verify completed work',icon:CheckCheck,description:'Review the completion evidence and verify the repair.',empty:'No repairs awaiting verification.',target:'repair'}
]
const modes=[['Analyze an image','/image',Image],['Process a video','/video',Video],['Start live capture','/live',Camera]]
export default function Inspection(){
  const state=useData('/map/potholes')
  return <>
    <header className="field-hero">
      <div className="field-copy"><span className="field-kicker"><ClipboardCheck size={17}/> Field operations</span><h1>Inspection Desk</h1><p>Capture road evidence, confirm its location, and follow each repair through verification.</p></div>
      <div className="field-actions"><Link to="/field-run"><LocateFixed size={18}/><span>Plan a field run</span><ArrowDownRight size={15}/></Link>{modes.map(([label,path,Icon])=><Link key={path} to={path}><Icon size={18}/><span>{label}</span><ArrowDownRight size={15}/></Link>)}</div>
    </header>
    <Result state={state}>{data=>{
      const queues=buildQueues(data)
      return <div className="inspection-queues">{stages.map(({key,label,description,empty,target,icon:Icon})=><Panel key={key} title={<><Icon size={18}/> {label}</>} actions={<span className="queue-count" aria-label={queues[key].length+' records'}>{queues[key].length}</span>}>
        <p className="queue-description">{description}</p>
        {queues[key].length?<ul className="queue-list">{queues[key].map(row=><li key={row.id}>
          <Link to={'/records/'+row.id+'?focus='+target}>
            <span className="queue-name"><strong>{row.location_name||'Unknown location'}</strong><small>{row.pothole_code} · {key==='locate'?(row.latitude==null?'Missing coordinates':'Approximate coordinates'):row.status}</small></span>
            <Badge value={level(row)}/><ArrowRight className="queue-arrow" size={16}/>
          </Link>
        </li>)}</ul>:<EmptyState>{empty}</EmptyState>}
      </Panel>)}</div>
    }}</Result>
  </>
}
