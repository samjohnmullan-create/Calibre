import {useState} from "react";
import {ChevronDown,ChevronRight,Eye,EyeOff,Focus,Search} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {groupVisibilityItems,type AtlasVisibilityItem} from "@/lib/ek/atlas-display";

/** Reusable local overlay chooser for the flat map, globe and final artwork
 * review. Group folding is independent of visibility. No database writes. */
export function LayerVisibilityList({items,selected,onChange,disabled=false}:{items:readonly AtlasVisibilityItem[];selected:readonly string[];onChange:(ids:string[])=>void;disabled?:boolean}){
 const [query,setQuery]=useState(""),[expanded,setExpanded]=useState<string[]>([]);
 const active=new Set(selected),enabled=items.filter(i=>!i.disabled),groups=groupVisibilityItems(items,query);
 const count=enabled.filter(i=>active.has(i.id)).length;
 function set(ids:string[],show:boolean){
  const next=new Set(selected);
  for(const id of ids){if(show)next.add(id);else next.delete(id);}
  onChange([...next]);
 }
 const toggleGroup=(id:string)=>setExpanded(prev=>prev.includes(id)?prev.filter(x=>x!==id):[...prev,id]);
 return <div className="min-w-0 space-y-2" aria-label="Layer visibility controls">
  <div className="flex flex-wrap items-center gap-1.5">
   <span className="mr-auto text-xs font-medium tabular-nums">{count} / {enabled.length} visible</span>
   <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={disabled||count===enabled.length} onClick={()=>set(enabled.map(i=>i.id),true)}>Show all</Button>
   <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={disabled||!count} onClick={()=>set(enabled.map(i=>i.id),false)}>Hide all</Button>
  </div>
  <div className="relative"><Search className="pointer-events-none absolute left-2 top-3 size-4 text-muted-foreground"/><Input aria-label="Find map layer" value={query} onChange={e=>setQuery(e.target.value)} className="h-10 pl-8" placeholder="Find a layer…"/></div>
  {groups.map(group=>{
   const rows=group.items,available=rows.filter(i=>!i.disabled),visible=available.filter(i=>active.has(i.id)).length,open=!!query.trim()||expanded.includes(group.label);
   return <section key={group.label} className="min-w-0 rounded-md border">
    <div className="flex min-w-0 items-center gap-1 p-1">
     <button type="button" className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded px-1.5 text-left hover:bg-accent" onClick={()=>toggleGroup(group.label)} aria-expanded={open} aria-label={(open?"Collapse ":"Expand ")+group.label}>{open?<ChevronDown className="size-4 shrink-0"/>:<ChevronRight className="size-4 shrink-0"/>}<span className="min-w-0 flex-1 text-sm font-medium break-words">{group.label}</span><span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{visible}/{available.length}</span></button>
     <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" title={(visible?"Hide ":"Show ")+group.label} aria-label={(visible?"Hide ":"Show ")+group.label} aria-pressed={visible>0} disabled={disabled||!available.length} onClick={()=>set(available.map(i=>i.id),!visible)}>{visible?<Eye className="size-4"/>:<EyeOff className="size-4 text-muted-foreground"/>}</Button>
    </div>
    {open&&<div className="border-t px-1 pb-1">{rows.map(item=>{
     const shown=active.has(item.id)&&!item.disabled;
     return <div key={item.id} className="flex min-w-0 items-center gap-1 border-b px-1 py-1 last:border-b-0">
      <span className="size-2.5 shrink-0 rounded-full border" style={{background:item.color??"currentColor"}}/>
      <button type="button" className="min-h-11 min-w-0 flex-1 text-left text-sm disabled:opacity-60" disabled={disabled||item.disabled} aria-label={(shown?"Hide ":"Show ")+item.label} onClick={()=>set([item.id],!shown)}><span className="block break-words">{item.label}{item.count!==undefined&&<span className="ml-1 text-xs text-muted-foreground">({item.count})</span>}</span>{item.detail&&<span className="block text-[11px] text-muted-foreground">{item.detail}</span>}</button>
      <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" title={shown?"Hide layer":"Show layer"} aria-label={(shown?"Hide ":"Show ")+item.label+" visibility"} aria-pressed={shown} disabled={disabled||item.disabled} onClick={()=>set([item.id],!shown)}>{shown?<Eye className="size-4"/>:<EyeOff className="size-4 text-muted-foreground"/>}</Button>
      <Button type="button" size="icon" variant="ghost" className="h-10 w-10 shrink-0" title="Show only this layer" aria-label={"Show only "+item.label} disabled={disabled||item.disabled} onClick={()=>onChange([...selected.filter(id=>!enabled.some(i=>i.id===id)),item.id])}><Focus className="size-4"/></Button>
     </div>;
    })}</div>}
   </section>;
  })}
  {!groups.length&&<p className="px-2 py-3 text-xs text-muted-foreground">{items.length?"No matching layers.":"No overlays on this map yet."}</p>}
 </div>;
}
