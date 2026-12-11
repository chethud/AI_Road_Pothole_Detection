import {useEffect,useState} from 'react'
export default function useGeolocation(enabled){
  const [state,set]=useState({status:'Off',point:null})
  useEffect(()=>{
    if(!enabled){set({status:'Off',point:null});return}
    if(!navigator.geolocation){set({status:'Unavailable',point:null});return}
    set({status:'Searching',point:null})
    const id=navigator.geolocation.watchPosition(({coords,timestamp})=>{
      set({status:coords.accuracy>50?'Low accuracy':'Active',point:{
        latitude:coords.latitude,longitude:coords.longitude,gps_accuracy:coords.accuracy,location_source:'Device',timestamp
      }})
    },error=>set({status:error.code===1?'Permission denied':'Unavailable',point:null}),{enableHighAccuracy:true,maximumAge:0,timeout:15000})
    return ()=>navigator.geolocation.clearWatch(id)
  },[enabled])
  return state
}
