import {request} from '../services/api'
export function infer(path,file,options={},signal){
  const data=new FormData()
  data.append('file',file,file.name||'frame.jpg')
  for(const [key,value] of Object.entries(options))data.append(key,value)
  return request('/detect/'+path,{method:'POST',data,signal})
}
export function saveDetection(id,location){
  return request('/detections/save',{method:'POST',data:{...location,detection_id:id}})
}
