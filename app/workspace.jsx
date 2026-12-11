'use client'
import {lazy,Suspense} from 'react'
import {Toaster} from 'react-hot-toast'
import {AuthProvider} from '@/context/AuthContext'
import {ThemeProvider} from '@/context/ThemeContext'
import {ErrorBoundary,LoadingSpinner,ProtectedRoute} from '@/components/ui'
import DashboardLayout from '@/layouts/DashboardLayout'
import AuthPage from '@/screens/Auth'
const from=(module,name)=>lazy(()=>module().then(value=>({default:value[name]})))
const Overview=lazy(()=>import('@/screens/Overview'))
const Inspection=lazy(()=>import('@/screens/Inspection'))
const FieldRun=lazy(()=>import('@/screens/FieldRun'))
const Settings=lazy(()=>import('@/screens/Settings'))
const views={
  inspection:Inspection,'field-run':FieldRun,settings:Settings,
  map:from(()=>import('@/screens/Overview'),'MapPage'),
  image:from(()=>import('@/screens/Detection'),'ImageDetection'),
  video:from(()=>import('@/screens/Detection'),'VideoDetection'),
  live:from(()=>import('@/screens/Detection'),'LiveDetection'),
  records:from(()=>import('@/screens/Records'),'Records'),
  'records-detail':from(()=>import('@/screens/Records'),'Details'),
  repairs:from(()=>import('@/screens/Records'),'Repairs'),
  reports:from(()=>import('@/screens/Records'),'Reports'),
  history:from(()=>import('@/screens/History'),'History'),
  'history-detail':from(()=>import('@/screens/History'),'HistoryDetail')
}
const authModes={login:'login',signup:'signup','forgot-password':'forgot','reset-password':'reset'}
export default function Workspace({name}){
  const View=views[name]||Overview, authMode=authModes[name]
  return <ErrorBoundary><ThemeProvider><AuthProvider><Suspense fallback={<LoadingSpinner/>}>
    {authMode?<AuthPage key={authMode} mode={authMode}/>:<ProtectedRoute><DashboardLayout>
      <View key={name} analytics={name==='analytics'}/>
    </DashboardLayout></ProtectedRoute>}
  </Suspense><Toaster position="bottom-right"/></AuthProvider></ThemeProvider></ErrorBoundary>
}
