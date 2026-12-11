import {useEffect,useState} from 'react'
import L from 'leaflet'
import {MapContainer,TileLayer,Circle,CircleMarker,Polyline,Popup,Tooltip,useMap,useMapEvents} from 'react-leaflet'
import {Link} from '@/navigation'
import {Badge, Evidence, date, level, percent} from './ui'
import useGeolocation from '../hooks/useGeolocation'
import 'leaflet/dist/leaflet.css'
const colors={Low:'#16a34a',Medium:'#d97706',High:'#dc2626'}
function Controls({rows,point,onPick,center,plan}){
  const map=useMap()
  const [following,setFollowing]=useState(false)
  const {status,point:device}=useGeolocation(following)
  const deviceLat=device?.latitude, deviceLon=device?.longitude
  useMapEvents({click:event=>{
    if(!onPick)return
    setFollowing(false)
    onPick(event.latlng)
  }})
  useEffect(()=>{
    if(point)map.setView([point.lat,point.lng],Math.max(map.getZoom(),14))
  },[map,point])
  useEffect(()=>{
    if(following&&deviceLat!=null&&deviceLon!=null)map.setView([deviceLat,deviceLon],Math.max(map.getZoom(),15))
  },[map,following,deviceLat,deviceLon])
  function fitRecords(){
    setFollowing(false)
    if(plan){
      map.fitBounds(L.latLngBounds([plan.start,...rows].map(row=>[row.latitude,row.longitude])),{padding:[28,28],maxZoom:16})
    }else if(rows.length){
      map.fitBounds(L.latLngBounds(rows.map(row=>[row.latitude,row.longitude])),{padding:[28,28],maxZoom:16})
    }else{
      map.setView(center,12)
    }
  }
  const devicePosition=following&&device?[deviceLat,deviceLon]:null
  return <>
    <div className="map-controls">
      <button type="button" onClick={fitRecords}>{plan?'Fit stops':'Fit records'}</button>
      {!plan&&<button type="button" aria-pressed={following} onClick={()=>setFollowing(!following)}>{following?'Stop following':'Follow live location'}</button>}
      {following&&<span role="status">{status==='Searching'?'Finding your location...':status==='Permission denied'?'Location permission denied':status==='Unavailable'?'Location unavailable':device?'Live location (accuracy '+Math.round(device.gps_accuracy)+' m)':''}{status==='Low accuracy'?' - Low accuracy':''}</span>}
    </div>
    {devicePosition&&<>
      <Circle center={devicePosition} radius={device.gps_accuracy} interactive={false} pathOptions={{color:'#2563eb',weight:1,fillOpacity:.13}}/>
      <CircleMarker center={devicePosition} radius={8} pathOptions={{color:'white',weight:2,fillColor:'#2563eb',fillOpacity:1}}
        eventHandlers={{click:event=>L.DomEvent.stopPropagation(event.originalEvent)}}>
        <Tooltip>Your live location</Tooltip>
        <Popup>Your live location<br/>{deviceLat.toFixed(5)}, {deviceLon.toFixed(5)}<br/>Accuracy {Math.round(device.gps_accuracy)} m</Popup>
      </CircleMarker>
    </>}
  </>
}
function Markers({rows}){
  const map=useMap()
  const [zoom,setZoom]=useState(map.getZoom())
  useMapEvents({zoomend:()=>setZoom(map.getZoom())})
  const groups=new Map()
  for(const row of rows){
    const pixel=map.project([row.latitude,row.longitude],zoom)
    const key=zoom>=18?row.id:Math.floor(pixel.x/55)+':'+Math.floor(pixel.y/55)
    const group=groups.get(key)||[]
    group.push(row)
    groups.set(key,group)
  }
  return [...groups.entries()].map(([key,group])=>{
    if(group.length===1)return <RecordMarker row={group[0]} key={key}/>
    const center=group.reduce(([lat,lon],row)=>[lat+row.latitude/group.length,lon+row.longitude/group.length],[0,0])
    const samePoint=group.every(row=>row.latitude===group[0].latitude&&row.longitude===group[0].longitude)
    return <CircleMarker key={key} center={center} radius={15} pathOptions={{color:'#fff',weight:2,fillColor:'#245cdf',fillOpacity:1}}
      eventHandlers={samePoint?{}:{click:()=>map.setView(center,Math.min(18,zoom+2))}}>
      <Tooltip permanent direction="center" className="cluster-count">{group.length}</Tooltip>
      {samePoint&&<Popup><strong>{group.length} records at this location</strong><ul>{group.map(row=><li key={row.id}><Link to={'/records/'+row.id}>{row.pothole_code}</Link> <Badge value={level(row)}/></li>)}</ul></Popup>}
    </CircleMarker>
  })
}
function RecordMarker({row}){
  return <CircleMarker center={[row.latitude,row.longitude]} radius={8}
    pathOptions={{color:row.status==='Repaired'?'#334155':'#fff',weight:2,fillColor:colors[level(row)],fillOpacity:.95}}>
    <Popup><strong>{row.pothole_code}</strong><p>{row.location_name||'Unnamed location'}</p>
      <Evidence path={row.annotated_image_path}/><p><Badge value={level(row)}/> <Badge value={row.status}/></p>
      <p>{row.latitude.toFixed(5)}, {row.longitude.toFixed(5)} · {row.location_verified?'Verified':'Approximate'}</p>
      <p>GPS accuracy {row.gps_accuracy!=null?row.gps_accuracy+' m':'unknown'} · Confidence {percent(row.confidence)}</p>
      <p>{date(row.first_detected_at)} · {row.observation_count} observation(s)</p>
      <Link to={'/records/'+row.id}>Details & repair status</Link>
    </Popup>
  </CircleMarker>
}
function PlanMarkers({start,rows,visited}){
  const map=useMap()
  const key=JSON.stringify([start,...rows].map(row=>[row.latitude,row.longitude]))
  useEffect(()=>{
    map.fitBounds(L.latLngBounds(JSON.parse(key)),{padding:[30,30],maxZoom:16})
  },[map,key])
  const positions=JSON.parse(key)
  return <>
    <Polyline positions={positions} interactive={false} pathOptions={{color:'#176485',dashArray:'7 5',weight:3}}/>
    <CircleMarker center={positions[0]} radius={9} bubblingMouseEvents={false} pathOptions={{color:'white',weight:2,fillColor:'#176485',fillOpacity:1}}>
      <Tooltip permanent direction="top" className="run-map-label">Start</Tooltip>
    </CircleMarker>
    {rows.map((row,index)=><CircleMarker key={row.id} center={positions[index+1]} radius={12} bubblingMouseEvents={false}
      pathOptions={{color:'white',weight:2,fillColor:colors[level(row)],fillOpacity:visited.includes(row.id) ? .45 : 1}}>
      <Tooltip permanent direction="center" className="cluster-count">{index+1}</Tooltip>
      <Popup><strong>{row.location_name||row.pothole_code}</strong><p>{visited.includes(row.id)?'Visited':'Awaiting visit'}</p>
        <Link to={'/records/'+row.id+'?focus=repair'} target="_blank" rel="noopener">Open record</Link></Popup>
    </CircleMarker>)}
  </>
}
export default function PotholeMap({rows=[],center=[12.2958,76.6394],point,onPick,plan}){
  const [tiles,setTiles]=useState(true)
  const valid=rows.filter(row=>row.latitude!=null&&row.longitude!=null)
  return <div>
    {!tiles&&<p className="notice">Base map tiles are unavailable. Saved markers are still shown.</p>}
    <MapContainer center={center} zoom={12} scrollWheelZoom={false} className="map">
      <TileLayer url={process.env.NEXT_PUBLIC_TILE_URL||"https://tile.openstreetmap.org/{z}/{x}/{y}.png"}
        attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}
        eventHandlers={{tileerror:()=>setTiles(false),load:()=>setTiles(true)}}/>
      {point&&<CircleMarker center={[point.lat,point.lng]} radius={9} pathOptions={{color:'#2563eb',fillOpacity:1}}/>}
      {plan?<PlanMarkers {...plan} rows={valid}/>:<Markers rows={valid}/>}
      <Controls rows={valid} point={point} onPick={onPick} center={center} plan={plan}/>
    </MapContainer>
    <div className="legend"><Badge value="Low"/><Badge value="Medium"/><Badge value="High"/><span>{plan?'Faded marker indicates a visited stop':'Dark outline indicates a repaired record'}</span></div>
  </div>
}
