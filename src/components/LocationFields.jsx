import {useState} from 'react'
import {toast} from 'react-hot-toast'
import PotholeMap from './PotholeMap'

export function LocationFields({value,set,device=true,suggestion}){
  const [map,setMap]=useState(false)
  const update=(key,text)=>set({...value,[key]:text,location_source:'Manual',gps_accuracy:null})
  function current(){
    if(!navigator.geolocation){toast.error('GPS unavailable.');return}
    navigator.geolocation.getCurrentPosition(({coords,timestamp})=>{
      if(Date.now()-timestamp>15000){toast.error('GPS sample is stale. Try again.');return}
      set({...value,latitude:coords.latitude,longitude:coords.longitude,gps_accuracy:coords.accuracy,timestamp,location_source:'Device'})
    },error=>toast.error(error.code===1?'GPS permission denied.':'GPS unavailable.'),{enableHighAccuracy:true,maximumAge:0,timeout:12000})
  }
  const lat=value.latitude,lon=value.longitude
  const point=lat!=null&&lat!==''&&lon!=null&&lon!==''&&Number.isFinite(+lat)&&Math.abs(+lat)<=90&&Number.isFinite(+lon)&&Math.abs(+lon)<=180?{lat:+lat,lng:+lon}:null
  return <div className="location-fields">
    <div className="filters">
      <label>Location name<input value={value.location_name||''} maxLength={160} onChange={e=>set({...value,location_name:e.target.value})}/></label>
      <label>Latitude<input type="number" step="any" min="-90" max="90" value={lat??''} onChange={e=>update('latitude',e.target.value)}/></label>
      <label>Longitude<input type="number" step="any" min="-180" max="180" value={lon??''} onChange={e=>update('longitude',e.target.value)}/></label>
    </div><div className="actions">
      {device&&<button type="button" onClick={current}>Use device GPS</button>}
      {suggestion&&<button type="button" onClick={()=>set({...value,...suggestion})}>Use {suggestion.location_source} location</button>}
      <button type="button" onClick={()=>setMap(!map)}>{map?'Hide map':'Pick on map'}</button>
      {point&&<button type="button" onClick={()=>set({location_name:value.location_name})}>Clear coordinates</button>}
    </div>
    {value.location_source&&value.location_source!=='Manual'&&point&&<p className="notice">Approximate {value.location_source} location{value.gps_accuracy!=null?' · ±'+Math.round(value.gps_accuracy)+' m':''}{value.gps_accuracy>50?' · Low accuracy':''}</p>}
    {map&&<PotholeMap point={point} onPick={({lat,lng})=>set({...value,latitude:lat,longitude:lng,location_source:'Manual',gps_accuracy:null})}/>}
  </div>
}
