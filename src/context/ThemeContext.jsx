import {createContext,useContext,useEffect,useState} from 'react'
const Theme=createContext()
export const useTheme=()=>useContext(Theme)
export function ThemeProvider({children}){
  const [theme,setTheme]=useState(()=>localStorage.getItem('pw-theme')||'light')
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('pw-theme',theme)},[theme])
  return <Theme.Provider value={{theme,setTheme}}>{children}</Theme.Provider>
}
