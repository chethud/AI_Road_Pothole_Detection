import {useState} from 'react'
import {Link,useParams} from '@/navigation'
import {Download,Image,Video} from 'lucide-react'
import toast from 'react-hot-toast'
import {Badge,EmptyState,Panel,Result,date,percent} from '../components/ui'
import {useData} from '../hooks/useData'
import {download,errorText} from '../services/api'

export function History(){
  const [source,setSource]=useState(''),[page,setPage]=useState(1)
  const state=useData('/detections/history',{source,page})
  return <>
    <div className="page-intro spread"><div><h1>Detection history</h1><p>Review the images and videos analyzed in this workspace.</p></div><button onClick={state.reload}>Refresh</button></div>
    <Panel>
      <label>Media type<select value={source} onChange={event=>{setSource(event.target.value);setPage(1)}}><option value="">All media</option><option>Image</option><option>Video</option></select></label>
    </Panel>
    <Panel title="Analysis runs">
      <Result state={state}>{data=>data.items.length?<>
        <div className="table-wrap"><table><thead><tr><th>File</th><th>Type</th><th>Analyzed at</th><th>Status</th><th>Candidates</th><th>Result</th></tr></thead>
          <tbody>{data.items.map(item=><tr key={item.id}>
            <td><span className="record-code">{item.source_type==='Image'?<Image size={17}/>:<Video size={17}/>} {item.filename}</span></td>
            <td>{item.source_type}</td><td>{date(item.created_at)}</td><td><Badge value={item.status}/></td>
            <td>{item.candidate_count??'—'}</td><td><Link to={'/history/'+item.id}>View result</Link></td>
          </tr>)}</tbody>
        </table></div>
        <div className="actions"><button disabled={page===1} onClick={()=>setPage(page-1)}>Previous</button><span>Page {page} of {Math.ceil(data.total/data.size)}</span><button disabled={page*data.size>=data.total} onClick={()=>setPage(page+1)}>Next</button></div>
      </>:<EmptyState>No analysis runs in this view. Analyze an image or video to start your history.</EmptyState>}</Result>
    </Panel>
  </>
}

export function HistoryDetail(){
  const {id}=useParams()
  const state=useData('/detections/history/'+id)
  return <>
    <Link to="/history">Back to History</Link>
    <Result state={state}>{run=>{
      const result=run.result||{}, candidates=result.detections||[]
      return <>
        <div className="page-intro spread"><div><h1 className="history-filename">{run.filename}</h1><p>{run.source_type} · {date(run.created_at)}</p></div><Badge value={run.status}/></div>
        <Panel title="Analysis result" actions={run.can_download?
          <button onClick={()=>download('/detect/video/'+run.id+'/result','potholewatch.'+(result.format||'avi'),{download:true}).catch(error=>toast.error(errorText(error)))}><Download size={16}/>Download processed video</button>:
          ['Queued','Processing'].includes(run.status)&&<button onClick={state.reload}>Refresh status</button>}>
          {run.candidate_count!=null&&<p>{run.candidate_count} {run.source_type==='Video'?'tracked candidates':'detections'}{result.inference_ms!=null?' · '+Math.round(result.inference_ms)+' ms inference':''}{result.processed_frames!=null?' · '+result.processed_frames+' frames processed':''}</p>}
          {result.error&&<p className="notice" role="alert">{result.error}</p>}
          {run.status==='Interrupted'&&<p className="notice">Processing was interrupted. Run the analysis again to get results.</p>}
          {result.original&&<div className="columns"><div><h3>Original</h3><img src={result.original} alt="Original image preview"/></div>
            <div><h3>Annotated</h3><img src={result.annotated} alt="Annotated image preview"/></div></div>}
          {result.preview&&!candidates.length&&<img className="history-preview" src={result.preview} alt="First frame of the video"/>}
          {run.status==='Completed'&&run.source_type==='Video'&&!run.can_download&&<p>Archived frame previews are available. The temporary processed video has expired.</p>}
          {run.status==='Completed'&&!candidates.length&&<EmptyState>No pothole candidates were detected.</EmptyState>}
        </Panel>
        {candidates.length>0&&<Panel title="Detected candidates"><div className="detection-list">{candidates.map((item,index)=><article key={item.id} className="detection-card">
          {item.preview&&<img loading="lazy" src={item.preview} alt={'Candidate '+(index+1)+' video frame'}/>}
          <strong>Candidate {index+1}</strong><p><Badge value={item.estimated_severity}/> {percent(item.confidence)} confidence</p>
          {item.seconds!=null&&<small>{item.seconds}s into video</small>}
        </article>)}</div></Panel>}
      </>
    }}</Result>
  </>
}
