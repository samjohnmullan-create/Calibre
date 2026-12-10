import {useCallback,useEffect,useRef,useState} from "react";
import {parsePersonalLayerSelection,updatePersonalLayerSelection} from "@/lib/ek/atlas-display";

/** Local, per-map viewing preferences survive reloads within a browser
 * session. The stored data is only layer IDs, never feature or lore content. */
export function usePersonalAtlasLayers(mapId:string){
 const key="ek-atlas-hidden-layers-"+mapId;
 const [hidden,setHidden]=useState<string[]>([]),current=useRef<string[]>([]);
 useEffect(()=>{
  let ids:string[]=[];
  try{ids=parsePersonalLayerSelection(JSON.parse(sessionStorage.getItem(key)??"[]"));}catch{/* Storage may be disabled. */}
  current.current=ids;setHidden(ids);
 },[key]);
 const select=useCallback((ids:readonly string[],shown:readonly string[])=>{
  const next=updatePersonalLayerSelection(current.current,ids,shown);
  if(next.length===current.current.length&&next.every((id,i)=>id===current.current[i]))return;
  current.current=next;setHidden(next);
  try{sessionStorage.setItem(key,JSON.stringify(next));}catch{/* Still works for this view. */}
 },[key]);
 const reveal=useCallback((id:string)=>select([id],[id]),[select]);
 return {hidden,select,reveal};
}
