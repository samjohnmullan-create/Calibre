import { useEffect,useState } from "react";
import { supabase } from "@/integrations/supabase/client";
export type StudioPanels={chapters:boolean;header:boolean;beats:boolean;director:boolean;dock:boolean};
// Keep the desktop chapter navigator and lore dock, but start chapter details,
// outline and director controls collapsed. Existing saved preferences win.
const DEFAULT:StudioPanels={chapters:true,header:false,beats:false,director:false,dock:true};
export function useStudioPanels(){
 const [panels,setPanels]=useState(DEFAULT),[key,setKey]=useState<string|null>(null);
 useEffect(()=>{let live=true;void supabase.auth.getSession().then(({data})=>{if(!live||!data.session)return;const k=`fi-studio-${data.session.user.id}`;try{const v=JSON.parse(localStorage.getItem(k)??"null");if(v) setPanels({...DEFAULT,...v});}catch{/* defaults */}setKey(k);});return()=>{live=false;};},[]);
 const set=(part:Partial<StudioPanels>)=>setPanels(current=>{const next={...current,...part};if(key)try{localStorage.setItem(key,JSON.stringify(next));}catch{/* unavailable storage */}return next;});
 return [panels,set] as const;
}
