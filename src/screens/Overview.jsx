import {useState} from 'react'
import {Link} from '@/navigation'
import {Activity,AlertTriangle,ClipboardCheck,Camera,CheckCircle2,Clock3,Image,RefreshCw,Route,Video} from 'lucide-react'
import {ResponsiveContainer,BarChart,Bar,LineChart,Line,PieChart,Pie,Cell,CartesianGrid,XAxis,YAxis,Tooltip} from 'recharts'
import {useData} from '../hooks/useData'
import {Badge,EmptyState,Filters,Panel,RecordsTable,Result,Select,date,percent} from '../components/ui'
import PotholeMap from '../components/PotholeMap'

export function Chart({values,type='bar',colors={Low:'#16a34a',Medium:'#d97706',High:'#dc2626'}}){
  const data=Object.entries(values).map(([name,count])=>({name,count}))
  if(!data.some(row=>row.count))return <EmptyState>No activity in this period.</EmptyState>
  return <div className="chart"><ResponsiveContainer width="100%" height={210}>
    {type==='pie'?<PieChart><Pie data={data} dataKey="count" nameKey="name" innerRadius={52} outerRadius={78} isAnimationActive={false}>
      {data.map(row=><Cell key={row.name} fill={colors[row.name]||"#2563eb"}/>)}</Pie><Tooltip/></PieChart>:
      type==='line'?<LineChart data={data}><CartesianGrid strokeDasharray="3 4" vertical={false}/><XAxis dataKey="name" tick={{fontSize:11}}/><YAxis allowDecimals={false} width={30}/><Tooltip/><Line type="monotone" dataKey="count" stroke="#2563eb" strokeWidth={3} isAnimationActive={false}/></LineChart>:
      <BarChart data={data.slice(0,12)}><CartesianGrid strokeDasharray="3 4" vertical={false}/><XAxis dataKey="name" tick={{fontSize:10}}/><YAxis allowDecimals={false} width={30}/><Tooltip/><Bar dataKey="count" fill="#2563eb" radius={[5,5,0,0]} isAnimationActive={false}/></BarChart>}
  </ResponsiveContainer></div>
}
function Priority({rows}){
  return rows.length?<ul className="compact-list">{rows.map(row=><li key={row.id}><div><Link to={'/records/'+row.id}>{row.pothole_code}</Link><small>{row.location_name||'Location unknown'}</small></div><Badge value={row.status}/></li>)}</ul>:<EmptyState>No unresolved high severity records.</EmptyState>
}
export function MapPage(){
  const [filters,set]=useState({})
  const state=useData('/map/potholes',filters)
  const settings=useData('/settings')
  const center=settings.data?[settings.data.default_map_latitude,settings.data.default_map_longitude]:undefined
  return <><div className="page-intro"><h1>Pothole map</h1><p>Review approximate locations and open records for verification.</p></div>
    <Panel><Filters filters={filters} set={set}/></Panel>
    <Result state={state}>{data=><><Panel title="Mapped records"><PotholeMap rows={data.located} center={center}/></Panel>
      <Panel title="Records without coordinates"><RecordsTable rows={data.unknown}/></Panel></>}</Result>
  </>
}
export default function Overview({analytics=false}){
  const [filters,set]=useState({}),[interval,setIntervalValue]=useState('daily')
  const stats=useData(analytics?'/analytics/trends':'/dashboard/stats',{...filters,interval})
  const recent=useData(analytics?null:'/dashboard/recent',filters)
  const mapped=useData(analytics?null:'/map/potholes',filters)
  const settings=useData('/settings')
  const metrics=useData(analytics?'/analytics/model':null)
  const center=settings.data?[settings.data.default_map_latitude,settings.data.default_map_longitude]:undefined
  return <>
    <div className="page-intro spread">
      <div><span className="eyebrow">{analytics?'Reporting':'Road monitoring'}</span><h1>{analytics?'Analytics':'Operations overview'}</h1><p>{analytics?'Review detection activity and repair performance.':'Monitor detections, road conditions, and repair progress.'}</p></div>
      <button onClick={()=>{stats.reload();recent.reload();mapped.reload();metrics.reload()}}><RefreshCw size={15}/>Refresh</button>
    </div>
    {!analytics&&<section className="desk-entry"><div><ClipboardCheck size={21}/><p><strong>Inspection Desk</strong><small>Review locations, prioritize repairs, and verify completed work.</small></p></div><Link className="button primary" to="/inspection">Open Inspection Desk</Link></section>}
    <div className="toolbar"><Filters filters={filters} set={set} compact/>{analytics?<Select label="Group by" value={interval} values={['daily','weekly','monthly']} onChange={setIntervalValue} all={false}/>:<div className="quick">
      <Link className="primary button" to="/image"><Image size={16}/>Analyze image</Link><Link className="button" to="/video"><Video size={16}/>Video</Link><Link className="button" to="/live"><Camera size={16}/>Live</Link>
    </div>}</div>
    <Result state={stats}>{data=><>
      <div className="stats">{[
        ['Total potholes',data.total,Route,'blue'],['High severity',data.severity.High,AlertTriangle,'red'],
        ['Medium severity',data.severity.Medium,Activity,'orange'],['Low severity',data.severity.Low,Activity,'green'],
        ['Pending repairs',data.repairs.Pending,Clock3,'orange'],['In progress',data.repairs['In Progress'],Activity,'blue'],
        ['Completed repairs',data.repairs.Repaired,CheckCircle2,'green'],['Completion rate',data.completion+'%',CheckCircle2,'green']
      ].map(([label,value,Icon,color])=><div className="stat panel" key={label}><div className={'stat-icon '+color}><Icon size={19}/></div><small>{label}</small><strong>{value}</strong></div>)}</div>
      {!analytics&&<div className="map-grid"><Panel title="Pothole locations" actions={<Link to="/map">Open map</Link>}><Result state={mapped}>{map=><PotholeMap rows={map.located} center={center}/>}</Result></Panel>
        <Panel title="Estimated or verified severity"><Chart values={data.severity} type="pie" /><div className="legend">{Object.entries(data.severity).map(([name,count])=><span key={name}><Badge value={name}/> {count}</span>)}</div></Panel></div>}
      <div className="columns">
        <Panel title="Detection trends"><Chart values={data.trends} type="line"/></Panel>
        <Panel title="Repair status"><Chart values={data.repairs}/></Panel>
        <Panel title="Detection sources"><Chart values={data.sources}/></Panel>
        <Panel title="High priority"><Priority rows={data.priority}/></Panel>
        {analytics&&<><Panel title="Severity distribution"><Chart values={data.severity} type="pie" /></Panel><Panel title="Observation trends"><Chart values={data.observations} type="line"/></Panel>
          <Panel title="Locations with most records"><Chart values={data.locations}/></Panel><Panel title="Operational averages"><p>Detection confidence {percent(data.average_confidence)}</p><p>Time to repair {data.average_repair_hours==null?'—':data.average_repair_hours.toFixed(1)+' hours'}</p></Panel></>}
      </div>
    </>}</Result>
    {analytics?<Panel title="Model evaluation"><Result state={metrics}>{data=>data?<dl className="metrics">{Object.entries(data).filter(([,value])=>typeof value==='number').map(([name,value])=><div key={name}><dt>{name.replaceAll('_',' ')}</dt><dd>{value.toFixed(3)}</dd></div>)}</dl>:<EmptyState>Not evaluated. Install metrics.json from held-out model evaluation.</EmptyState>}</Result></Panel>:
      <Result state={recent}>{data=><><Panel title="Recent detections" actions={<Link to="/records">View all</Link>}><RecordsTable rows={data.detections}/></Panel>
        <Panel title="Recent repair activity">{data.repairs.length?<ul className="compact-list">{data.repairs.map(row=><li key={row.id}><Link to={'/records/'+row.pothole_id}>{row.previous_status} → {row.new_status}</Link><span>{date(row.updated_at)}</span></li>)}</ul>:<EmptyState>No repair activity yet.</EmptyState>}</Panel></>}</Result>}
  </>
}
