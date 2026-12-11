import {describe,expect,it} from 'vitest'
import {buildQueues} from '../screens/Inspection'
describe('Inspection desk',()=>{
  it('prioritizes unresolved severity and advances records after review',()=>{
    const pending={id:'pending',status:'Pending',estimated_severity:'Low'}
    const urgent={id:'urgent',status:'In Progress',estimated_severity:'Medium',verified_severity:'High',location_verified:true}
    const repaired={id:'repaired',status:'Repaired',estimated_severity:'Medium',location_verified:true}
    const queues=buildQueues({located:[urgent,repaired],unknown:[pending]})
    expect(queues.locate.map(item=>item.id)).toEqual(['pending'])
    expect(queues.repair.map(item=>item.id)).toEqual(['urgent','pending'])
    expect(queues.verify.map(item=>item.id)).toEqual(['repaired'])
    const updated={...pending,location_verified:true,status:'Repaired',repair_verified_at:'2026-12-11'}
    const after=buildQueues({located:[urgent,repaired,updated],unknown:[]})
    expect(after.locate).toEqual([])
    expect(after.repair.map(item=>item.id)).toEqual(['urgent'])
    expect(after.verify.map(item=>item.id)).toEqual(['repaired'])
  })
})
