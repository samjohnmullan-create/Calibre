import {LoreEntryIcon} from "@/components/ek/LoreEntryIcon";
import {useEffect,useMemo,useState} from "react";
import {useNavigate} from "@tanstack/react-router";
import {useQuery} from "@tanstack/react-query";
import {Map as MapIcon} from "lucide-react";
import {CommandDialog,CommandEmpty,CommandGroup,CommandInput,CommandItem,CommandList} from "@/components/ui/command";
import {supabase} from "@/integrations/supabase/client";
import {useLoreIndex,useMaps} from "@/lib/ek/api";
import {typeDef} from "@/lib/ek/lore-types";
import {WORKSPACE_ICONS} from "./WorkspaceIcons";
import {workspaceMatches,WORKSPACE_DESCRIPTIONS,type WorkspaceItem} from "@/lib/ek/workspace-navigation";
import {normalizeSearch,prefixTsQuery,rankWorldLore} from "@/lib/ek/workspace-search";
export function SearchPalette({projectId,open,onOpenChange,workspaces,onWorkspace}:{projectId:string;open:boolean;onOpenChange:(o:boolean)=>void;workspaces:readonly WorkspaceItem[];onWorkspace:(item:WorkspaceItem)=>void}){
 const navigate=useNavigate(),[q,setQ]=useState(""),[debounced,setDebounced]=useState("");
 const {data:lore=[],isError:loreError}=useLoreIndex(projectId,open);
 const {data:maps=[],isError:mapsError}=useMaps(projectId,open);
 useEffect(()=>{const timer=setTimeout(()=>setDebounced(q),250);return()=>clearTimeout(timer);},[q]);
 useEffect(()=>{if(!open){setQ("");setDebounced("");}},[open,projectId]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();onOpenChange(!open);}};window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);},[open,onOpenChange]);
 const fts=prefixTsQuery(debounced),search=useQuery({queryKey:["fts",projectId,fts],enabled:open&&debounced.trim().length>2&&!!fts,queryFn:async({signal})=>{const {data,error}=await supabase.from("lore_entries").select("id").eq("project_id",projectId).textSearch("search",fts,{config:"simple"}).limit(40).abortSignal(signal);if(error)throw error;return (data??[]).map(d=>d.id);},retry:false,staleTime:30000});
 const deep=debounced===q?search.data??[]:[];
 const results=useMemo(()=>rankWorldLore(lore,q,deep,t=>typeDef(t).label),[lore,q,deep]);
 const mapResults=maps.filter(m=>q.trim()&&normalizeSearch(m.name).includes(normalizeSearch(q))).slice(0,10);
 const destinations=workspaces.filter(w=>workspaceMatches(w,q));
 const go=(fn:()=>void)=>{onOpenChange(false);setQ("");fn();};
 return <CommandDialog open={open} onOpenChange={onOpenChange} shouldFilter={false} title="Search your world">
 <CommandInput autoFocus placeholder="Find lore, maps or a creative workspace…" value={q} onValueChange={setQ}/>
 <CommandList className="max-h-[min(60dvh,460px)]">
 <CommandEmpty>{search.isFetching?"Searching lore text…":"No matching results."}</CommandEmpty>
 {destinations.length>0&&<CommandGroup heading="Workspaces">{destinations.map(w=>{const Icon=WORKSPACE_ICONS[w.id];return <CommandItem key={w.id} value={"workspace:"+w.id} onSelect={()=>go(()=>onWorkspace(w))}><Icon className="text-primary"/><span className="min-w-0"><span className="block font-medium">{w.label}</span><span className="block text-xs text-muted-foreground">{WORKSPACE_DESCRIPTIONS[w.id].description}</span></span></CommandItem>})}</CommandGroup>}
 {!!mapResults.length&&<CommandGroup heading="Maps">{mapResults.map(m=><CommandItem key={m.id} value={"map:"+m.id} onSelect={()=>go(()=>navigate({to:"/p/$projectId/atlas/$mapId",params:{projectId,mapId:m.id}}))}><MapIcon/><span className="truncate">{m.name}</span></CommandItem>)}</CommandGroup>}
 {!!results.length&&<CommandGroup heading={q.trim()?"Lore results":"Recent lore"}>{results.map(e=>{const T=typeDef(e.type);return <CommandItem key={e.id} value={"lore:"+e.id} onSelect={()=>go(()=>navigate({to:"/p/$projectId/lore/$entryId",params:{projectId,entryId:e.id}}))}><LoreEntryIcon type={e.type} properties={e.properties} className="size-6"/><span className="min-w-0 flex-1"><span className="block truncate">{e.name}</span><span className="block text-xs text-muted-foreground">{T.label}{e.is_secret?" · Secret":""}</span></span></CommandItem>})}</CommandGroup>}
 </CommandList>
 <div className="border-t px-3 py-2 text-xs text-muted-foreground" role="status">{loreError||mapsError||search.isError?"Some results could not be loaded.":search.isFetching?"Searching entry text…":"Search names, summaries, tags and entry text. Ctrl/⌘ K to open."}</div>
 </CommandDialog>;
}
