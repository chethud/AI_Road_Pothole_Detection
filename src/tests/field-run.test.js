import {describe,expect,it} from 'vitest'
import {fieldRunCsv,kilometers,planFieldRun} from '../utils/fieldRun'

const start={latitude:0,longitude:0}
const record=(id,longitude,severity,status='Pending')=>({id,pothole_code:id,latitude:0,longitude,
  estimated_severity:severity,status,location_name:id})
const records=[record('near',.01,'Low'),record('urgent',.03,'High'),record('missing',null,'High'),
  record('verify',.04,'Medium','Repaired'),{...record('verified',.05,'Medium','Repaired'),repair_verified_at:'2026-12-11'}]

describe('Field Run Planner',()=>{
  it('orders urgent repairs first and can switch to nearest stop',()=>{
    const priority=planFieldRun(records,start,{mode:'repair',order:'priority',limit:1})
    expect(priority.stops[0].id).toBe('urgent')
    expect(priority.skipped).toBe(1)
    expect(priority.remaining).toBe(1)
    const nearest=planFieldRun(records,start,{mode:'repair',order:'nearest',limit:2})
    expect(nearest.stops.map(row=>row.id)).toEqual(['near','urgent'])
    expect(nearest.totalKm).toBeCloseTo(kilometers(start,records[1]),6)
  })
  it('only plans completed repairs still awaiting verification',()=>{
    const plan=planFieldRun(records,start,{mode:'verify',order:'priority',limit:4})
    expect(plan.stops.map(row=>row.id)).toEqual(['verify'])
    expect(plan.skipped).toBe(0)
  })
  it('protects CSV text and keeps numeric longitude and visit status',()=>{
    const csv=fieldRunCsv([{...record('r',-.01,'Low'),location_name:'=quoted "value"',legKm:1}],['r'])
    expect(csv).toContain('"\'=quoted ""value"""')
    expect(csv).toContain('"-0.01","No","1.000","Yes"')
  })
})
