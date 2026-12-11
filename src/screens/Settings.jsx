import {useState} from 'react'
import toast from 'react-hot-toast'
import {useData} from '../hooks/useData'
import {useAuth} from '../context/AuthContext'
import {useTheme} from '../context/ThemeContext'
import {errorText,request} from '../services/api'
import {Panel,Result} from '../components/ui'

const FIELDS={
  confidence_threshold:['Confidence threshold',.01,1,.01],iou_threshold:['IoU threshold',.01,1,.01],
  low_severity_threshold:['Low severity cutoff',.001,.99,.001],high_severity_threshold:['High severity cutoff',.001,1,.001],
  duplicate_radius:['Nearby review radius (m)',1,100,1],frame_sampling_rate:['Sample every N frames',1,120,1],
  live_detection_rate:['Maximum live requests per second',.2,5,.1],
  default_map_latitude:['Map center latitude',-90,90,'any'],default_map_longitude:['Map center longitude',-180,180,'any']
}
export function validateSettings(data){
  return Number(data.low_severity_threshold)>=Number(data.high_severity_threshold)?'High severity cutoff must exceed low severity cutoff.':''
}
function SettingsForm({data}){
  const [values,set]=useState(data),[pending,setPending]=useState(false),[confirm,setConfirm]=useState(false)
  const {setTheme}=useTheme()
  const field=(key,value)=>set({...values,[key]:value})
  async function save(restore=false){
    const error=restore?'':validateSettings(values)
    if(error){toast.error(error);return}
    setPending(true)
    try{
      const stored=await request('/settings',{method:'PATCH',data:restore?{restore_defaults:true}:values})
      set(stored);setTheme(stored.theme);toast.success(restore?'Defaults restored.':'Settings saved.')
    }catch(error){toast.error(errorText(error))}finally{setPending(false);setConfirm(false)}
  }
  return <form onSubmit={event=>{event.preventDefault();save()}}>
    <div className="settings-grid">{Object.entries(FIELDS).map(([key,[label,min,max,step]])=><label key={key}>{label}<input required type="number" min={min} max={max} step={step} value={values[key]} onChange={e=>field(key,e.target.value)}/></label>)}
    <label>Theme<select value={values.theme} onChange={e=>field('theme',e.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></label></div>
    <label className="check"><input type="checkbox" checked={values.auto_save_enabled} onChange={e=>field('auto_save_enabled',e.target.checked)}/>Automatically save live detections</label>
    <div className="actions"><button className="primary" disabled={pending}>Save settings</button><button type="button" disabled={pending} onClick={()=>setConfirm(true)}>Restore defaults</button></div>
    {confirm&&<div className="notice" role="alert"><p>Restore all application settings to their defaults?</p><div className="actions"><button type="button" onClick={()=>save(true)} disabled={pending}>Confirm restore</button><button type="button" onClick={()=>setConfirm(false)}>Cancel</button></div></div>}
  </form>
}
export default function Settings(){
  const settings=useData('/settings'),model=useData('/model/status')
  const {health,profile}=useAuth()
  return <><div className="page-intro"><h1>Settings</h1><p>Configure detection thresholds, camera sampling, and workspace preferences.</p></div>
    <Panel title="Application status"><div className="metrics">
      <div><small>Administrator</small><strong>{profile?.full_name}</strong></div><div><small>Backend</small><strong>{health?.backend||'Unavailable'}</strong></div>
      <div><small>Database</small><strong>{settings.loading?'Checking':settings.error?'Unavailable':health?.demo?'Local SQLite':'Supabase connected'}</strong></div>
      <div><small>Model</small><strong>{model.loading?'Checking':model.data?.loaded?'Loaded':model.data?.weights_present?'Ready to load':'Not loaded'}</strong></div>
      <div><small>Version</small><strong>{health?.version||'—'}</strong></div>
    </div></Panel><Panel title="Preferences"><Result state={settings}>{data=><SettingsForm data={data}/>}</Result></Panel></>
}
