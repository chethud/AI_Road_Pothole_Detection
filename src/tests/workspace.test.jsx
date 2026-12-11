import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {MemoryRouter,Route,Routes} from 'react-router-dom'
import {DetectionResult,validFile} from '../screens/Detection'
import AuthPage from '../screens/Auth'
import {Filters,ProtectedRoute,RecordsTable,Result} from '../components/ui'
import {validateSettings} from '../screens/Settings'

const state=vi.hoisted(()=>({profile:null,loading:false,health:{demo:true},login:vi.fn(),error:''}))
vi.mock('../context/AuthContext',()=>({useAuth:()=>state}))
vi.mock('../components/LocationFields',()=>({LocationFields:()=>null}))
afterEach(cleanup)

describe('Operator flows',()=>{
  it('renders demo login and toggles password visibility',()=>{
    render(<MemoryRouter><AuthPage/></MemoryRouter>)
    const input=screen.getByLabelText('Demo password')
    expect(input.type).toBe('password')
    fireEvent.click(screen.getByLabelText('Show password'))
    expect(input.type).toBe('text')
    fireEvent.change(input,{target:{value:'demo-password'}})
    fireEvent.click(screen.getByRole('button',{name:'Sign in'}))
    expect(state.login).toHaveBeenCalledWith('','demo-password',false)
  })
  it('redirects unauthenticated users',()=>{
    render(<MemoryRouter initialEntries={['/']}><Routes>
      <Route path="/" element={<ProtectedRoute><p>Private</p></ProtectedRoute>}/>
      <Route path="/login" element={<p>Sign in required</p>}/>
    </Routes></MemoryRouter>)
    expect(screen.getByText('Sign in required')).toBeTruthy()
  })
  it('shows loading, empty table, and API errors',()=>{
    const {rerender}=render(<Result state={{loading:true}}>{()=>null}</Result>)
    expect(screen.getByRole('status')).toBeTruthy()
    rerender(<RecordsTable rows={[]}/>)
    expect(screen.getByText('No records match these filters.')).toBeTruthy()
    rerender(<Result state={{error:'Database unavailable'}}>{()=>null}</Result>)
    expect(screen.getByRole('alert').textContent).toContain('Database unavailable')
  })
  it('validates upload types and renders detection confidence',()=>{
    expect(validFile(new File(['x'],'invalid.exe'))).toContain('JPG')
    expect(validFile(new File(['x'],'road.webp'))).toBe('')
    render(<DetectionResult detections={[{id:'d',estimated_severity:'High',confidence:.92}]} elapsed={25}/>)
    expect(screen.getByText('92% confidence')).toBeTruthy()
    expect(screen.getByText('High')).toBeTruthy()
  })
  it('updates map and pothole filters by severity and date',()=>{
    const set=vi.fn()
    render(<Filters filters={{}} set={set}/>)
    fireEvent.change(screen.getByLabelText('Severity'),{target:{value:'High'}})
    expect(set).toHaveBeenCalledWith({severity:'High'})
    fireEvent.change(screen.getByLabelText('From'),{target:{value:'2026-01-01'}})
    expect(set).toHaveBeenCalledWith({start:'2026-01-01'})
  })
  it('enforces severity threshold order',()=>{
    expect(validateSettings({low_severity_threshold:.2,high_severity_threshold:.1})).toContain('exceed')
    expect(validateSettings({low_severity_threshold:.02,high_severity_threshold:.08})).toBe('')
  })
})
