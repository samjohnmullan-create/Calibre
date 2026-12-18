import {useState} from "react";
import type {MapRow} from "@/lib/ek/api";
import {activeVisual} from "@/lib/ek/atlas-visual-revisions";
import {childSyncStatus,hierarchyLabel,pendingDescendantUpdates,type RenderTarget} from "@/lib/ek/atlas-render-hierarchy";
import {Button} from "@/components/ui/button";
import {BUILTIN_STYLES} from "@/lib/ek/map-styles";
import {Input} from "@/components/ui/input";

export function RenderManager({map,maps,targets,onRender,onOpen,onRefresh,onParentRefresh,canRender}:{map:MapRow;maps:MapRow[];targets:RenderTarget[];onRender:(t:RenderTarget)=>void;onOpen:(m:MapRow)=>void;onRefresh:()=>void;onParentRefresh?:()=>void;canRender:boolean}){
 const [search,setSearch]=useState("");
 const children=maps.filter(c=>c.parent_map_id===map.id&&c.project_id===map.project_id&&c.realm_id===map.realm_id);
 const styleName=(m:MapRow)=>BUILTIN_STYLES.find(s=>s.ref===m.style_ref)?.name??(m.style_ref?"Custom style":"Default style");
 const named=new Set(targets.flatMap(t=>t.maps.map(m=>m.id)));
 const shown=activeVisual(map),matches=(name:string)=>name.toLowerCase().includes(search.trim().toLowerCase());
 const row=(c:MapRow)=><div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2"><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{hierarchyLabel(c.scale)} · {styleName(c)} · {c.width&&c.height?((activeVisual(c)?.width??c.width)+" × "+(activeVisual(c)?.height??c.height)):"No artwork"} · {childSyncStatus(map,c)}{pendingDescendantUpdates(c,maps)?" · deeper updates pending":""}</p></div><Button variant="outline" size="sm" disabled={!c.image_path} onClick={()=>onOpen(c)}>Open</Button></div>;
 return <div className="space-y-3">
 <div className="rounded-lg border p-3 space-y-2"><h3 className="font-semibold">{map.name}</h3><p className="text-xs text-muted-foreground">{hierarchyLabel(map.scale)} · {styleName(map)} · {map.width&&map.height?(shown?.width??map.width)+" × "+(shown?.height??map.height):"Not rendered"} · {children.filter(c=>childSyncStatus(map,c)==="Update available").length} child updates available</p>
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!canRender} onClick={onRefresh}>Synchronise / render this map</Button>{onParentRefresh&&<Button variant="outline" disabled={!canRender} onClick={onParentRefresh}>Update parent</Button>}</div>
 <p className="text-xs text-muted-foreground">Render areas independently, then blend reviewed children upwards for free or request a new parent render. Children and original geography stay unchanged.</p></div>
 <Input aria-label="Search render areas" placeholder="Find a continent, state, region or local area" value={search} onChange={e=>setSearch(e.target.value)}/>
 {targets.filter(t=>matches(t.name)).map(t=><section key={t.id} className="rounded-lg border p-3 space-y-2"><div className="flex flex-wrap items-center gap-2"><div className="flex-1 min-w-0"><h3 className="text-sm font-medium break-words">{t.name}</h3><p className="text-xs text-muted-foreground">{hierarchyLabel(t.scale)} · {t.maps.length?"Independent render":"Not rendered"}</p>{(t.reason||!t.rect)&&<p className="text-xs text-amber-600">{t.reason??"Outline cannot fit a supported frame. Select a smaller area."}</p>}</div>{<Button variant={t.maps.length?"outline":"default"} disabled={!canRender||!t.rect||!!t.reason} onClick={()=>onRender(t)} size="sm">{t.maps.length?"Other style":"Render area"}</Button>}</div>{t.maps.map(row)}</section>)}
 {children.filter(c=>!named.has(c.id)&&matches(c.name)).map(row)}
 {!targets.length&&!children.length&&<p className="text-sm text-muted-foreground">No saved geographical outlines or child maps here yet. Use Divide on the map to create named subdivisions, or generate a custom crop.</p>}
 <p className="text-xs text-muted-foreground">World → continent / island → country → state / province → region → local area. Missing levels are optional. Existing maps are never reparented automatically.</p>
 </div>;
}
