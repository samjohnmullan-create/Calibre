import {createContext,useCallback,useContext,useEffect,useMemo,useRef,type ReactNode} from "react";
import {audioLeaveState,type AudioWorkStatus} from "@/lib/ek/audio-workspace";
type Guard={register:(id:symbol,read:()=>AudioWorkStatus)=>()=>void;allowLeave:()=>boolean};
const AudioWorkContext=createContext<Guard|null>(null);
/** One registry per Audio Studio; other uses of its shared editors are unchanged. */
export function useAudioWorkGuard(){
 const readers=useRef(new Map<symbol,()=>AudioWorkStatus>());
 const register=useCallback<Guard["register"]>((id,read)=>{readers.current.set(id,read);return ()=>{readers.current.delete(id);};},[]);
 const status=useCallback(()=>audioLeaveState([...readers.current.values()].map(read=>read())),[]);
 const allowLeave=useCallback(()=>{const state=status();if(state==="busy"){window.alert("An audio operation is still running. Finish it before switching tools or subjects.");return false;}return state==="clear"||window.confirm("Leave this audio workspace? Unapplied settings and temporary recordings may be lost. Save or download anything you want to keep first.");},[status]);
 useEffect(()=>{const handle=(e:BeforeUnloadEvent)=>{if(status()!=="clear"){e.preventDefault();e.returnValue="";}};window.addEventListener("beforeunload",handle);return()=>window.removeEventListener("beforeunload",handle);},[status]);
 return useMemo(()=>({register,allowLeave}),[register,allowLeave]);
}
export function AudioWorkProvider({guard,children}:{guard:Guard;children:ReactNode}){return <AudioWorkContext.Provider value={guard}>{children}</AudioWorkContext.Provider>;}
export function useAudioWorkStatus(dirty:boolean,busy=false){
 const guard=useContext(AudioWorkContext),id=useRef(Symbol("audio-work")),current=useRef({dirty,busy});current.current={dirty,busy};
 useEffect(()=>guard?.register(id.current,()=>current.current),[guard]);
}
export function useAudioLeave(){const guard=useContext(AudioWorkContext);return guard?.allowLeave??(()=>true);}
