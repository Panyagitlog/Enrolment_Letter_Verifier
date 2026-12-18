import { useCallback,useEffect,useRef,useState } from 'react';
import { api } from '../services/api.js';
export function useSoftwareUpdates({auto=false}={}){
 const [state,setState]=useState({status:'idle'}),[version,setVersion]=useState(''),[packaged,setPackaged]=useState(false),busy=useRef(false),latest=useRef(state);
 latest.current=state;
 const run=useCallback(async (operation,status)=>{if(busy.current)return;busy.current=true;setState(s=>({...s,status,message:''}));try{setState(await operation());}catch(e){setState(s=>({...s,status:'error',message:e.message||'Update failed.'}));}finally{busy.current=false;}},[]);
 const check=useCallback(()=>run(api.checkUpdate,'checking'),[run]);
 useEffect(()=>{api.appInfo().then(r=>{setVersion(r.version);setPackaged(r.packaged===true);}).catch(()=>{});const stop=api.progress(e=>{if(e.kind==='update')setState(e);});check();const timer=setInterval(()=>{if(!busy.current&&!['downloaded','installing'].includes(latest.current.status))check();},5*60*1000);return()=>{stop();clearInterval(timer);};},[check]);
 useEffect(()=>{if(!auto||!packaged)return;if(state.status==='available')run(api.downloadUpdate,'downloading');else if(state.status==='downloaded')run(()=>api.installUpdate(true),'installing');},[auto,packaged,state.status,run]);
 return {version,updates:{currentVersion:version,...state},check,onUpdate:()=>state.status==='downloaded'?run(()=>api.installUpdate(false),'installing'):run(api.downloadUpdate,'downloading'),busy:['checking','downloading','installing'].includes(state.status)};
}
