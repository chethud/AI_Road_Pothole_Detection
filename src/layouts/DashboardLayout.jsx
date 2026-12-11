import {useState} from 'react'
import {NavLink,useLocation,useNavigate} from '@/navigation'
import {Activity,Camera,ClipboardCheck,ClipboardList,FileDown,History,Image,LayoutDashboard,LogOut,Map,Menu,Moon,Route,Signpost,Search,Settings,Sun,Video,Wrench} from 'lucide-react'
import {useAuth} from '../context/AuthContext'
import {useTheme} from '../context/ThemeContext'
import {useData} from '../hooks/useData'
const pages=[
  ['Dashboard','/',LayoutDashboard],['Inspection Desk','/inspection',ClipboardCheck],['Field Run Planner','/field-run',Signpost],['Image Detection','/image',Image],['Video Detection','/video',Video],
  ['Live Detection','/live',Camera],['Map View','/map',Map],['Pothole Records','/records',ClipboardList],
  ['Repair Management','/repairs',Wrench],['Analytics','/analytics',Activity],['Reports','/reports',FileDown],
  ['History','/history',History],['Settings','/settings',Settings]
]
export default function DashboardLayout({children}){
  const {profile,logout}=useAuth()
  const {theme,setTheme}=useTheme()
  const [menu,setMenu]=useState(false),[query,setQuery]=useState('')
  const model=useData('/model/status')
  const location=useLocation(),navigate=useNavigate()
  const title=pages.find(([,path])=>location.pathname===path)?.[0]||(location.pathname.startsWith('/history/')?'Detection history':'Pothole details')
  return <div className="shell">
    {menu&&<button className="backdrop" aria-label="Close navigation" onClick={()=>setMenu(false)}/>}
    <aside className={'sidebar '+(menu?'open':'')}>
      <NavLink to="/" className="brand" onClick={()=>setMenu(false)}><span className="brand-icon"><Route size={23}/></span><span>PotholeWatch<small>Road monitoring system</small></span></NavLink>
      <div className="nav-label">FIELD OPERATIONS</div>
      <nav aria-label="Main navigation">{pages.map(([label,path,Icon])=><NavLink onClick={()=>setMenu(false)} end={path==='/'} key={path} to={path}><Icon size={17}/>{label}</NavLink>)}</nav>
      <div className="sidebar-bottom"><button onClick={logout}><LogOut size={17}/>Sign out</button></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><button className="mobile-toggle icon" aria-label="Open navigation" onClick={()=>setMenu(true)}><Menu size={21}/></button><strong>{title}</strong>
        <form className="search" role="search" onSubmit={e=>{e.preventDefault();navigate('/records?q='+encodeURIComponent(query))}}><Search size={16}/><input aria-label="Search pothole records" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search records"/></form>
        <div className="top-controls"><span className="system-status"><span className={model.data?.loaded?'dot green':'dot'}/>{model.data?.loaded?'AI loaded':model.data?.weights_present?'AI ready to load':'AI not loaded'}</span>
        <span className="system-status" title="Location permissions are requested in detection and map tools">GPS on demand</span>
        <button className="icon" aria-label="Toggle light or dark theme" onClick={()=>setTheme(theme==='light'?'dark':'light')}>{theme==='light'?<Moon size={17}/>:<Sun size={17}/>}</button>
        <NavLink to="/settings" className="avatar" title={profile.full_name} aria-label={'Administrator profile, '+profile.full_name}>{profile.full_name?.trim().charAt(0).toUpperCase()||'A'}</NavLink></div>
      </header>
      <main className="content">{children}</main>
    </div>
  </div>
}
