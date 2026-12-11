const rank={High:0,Medium:1,Low:2}
const severity=row=>row.verified_severity||row.estimated_severity
const rad=n=>n*Math.PI/180
export function kilometers(a,b){
  const h=Math.sin(rad(b.latitude-a.latitude)/2)**2+
    Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2
  return 12742*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))
}
export function planFieldRun(rows,start,{mode,order,limit}){
  const candidates=rows.filter(row=>mode==='verify'?row.status==='Repaired'&&!row.repair_verified_at:row.status!=='Repaired')
  const pending=candidates.filter(row=>Number.isFinite(row.latitude)&&Number.isFinite(row.longitude))
  const skipped=candidates.length-pending.length, stops=[]
  let previous=start,totalKm=0
  while(pending.length&&stops.length<limit){
    pending.sort((a,b)=>(order==='priority'?(rank[severity(a)]??3)-(rank[severity(b)]??3):0)
      || kilometers(previous,a)-kilometers(previous,b) || a.pothole_code.localeCompare(b.pothole_code))
    const row=pending.shift()
    const legKm=kilometers(previous,row)
    stops.push({...row,legKm})
    totalKm+=legKm
    previous=row
  }
  return {stops,totalKm,skipped,remaining:pending.length}
}
export function fieldRunCsv(stops,visited){
  const cell=value=>{
    const raw=String(value??'')
    const safe=typeof value==='string'&&/^\s*[=+@-]|^[\t\r\n]/.test(raw)?"'"+raw:raw
    return '"'+safe.replaceAll('"','""')+'"'
  }
  const header=['Stop','Pothole ID','Location','Severity','Repair status','Latitude','Longitude','Location verified','Straight-line leg km','Visited']
  return [header,...stops.map((row,i)=>[i+1,row.pothole_code,row.location_name,severity(row),row.status,
    row.latitude,row.longitude,row.location_verified?'Yes':'No',row.legKm.toFixed(3),visited.includes(row.id)?'Yes':'No'])]
    .map(row=>row.map(cell).join(',')).join('\r\n')
}
