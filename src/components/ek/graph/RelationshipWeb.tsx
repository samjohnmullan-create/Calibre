import {useEffect,useMemo,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {getRouteApi,Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {LoreTokenSvg} from "@/components/ek/LoreToken";
import {typeDef,relLabel} from "@/lib/ek/lore-types";
import {TOKEN_DISPLAY_RADIUS} from "@/lib/ek/token";
import {clusterGraph,explorerPositions,graphBounds,graphNeighborhood,separateNodes,type ExplorerNode,type ExplorerEdge,type PositionMap} from "@/lib/ek/explorer-layout";
import type {Edge,Pt} from "@/lib/ek/graph";
import type {LoreEntry} from "@/lib/ek/api";
import {Maximize,Minimize,Minus,Plus,Pin,PinOff,RotateCcw,Search} from "lucide-react";

type Entry=Pick<LoreEntry,"id"|"name"|"type"|"properties"|"realm_id">;
type Camera={x:number;y:number;scale:number};
const HOSTILE=new Set(["enemy_of","claims"]),BONDS=new Set(["allied_with","married_to","parent_of","member_of","worships","sibling_of","half_sibling_of","adoptive_parent_of","guardian_of","betrothed_to","lover_of","friend_of","mentor_of","serves","sworn_to"]);
const cap=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const selectClass="min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
function restoreLayout(key:string,base:PositionMap){
 let positions={...base},pins=new Set<string>();
 try{const raw=JSON.parse(localStorage.getItem(key)??"null");if(raw&&typeof raw==="object"){
  for(const id of Object.keys(base)){const p=raw.positions?.[id];if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=1000000&&Math.abs(p.y)<=1000000)positions[id]={x:p.x,y:p.y};}
  if(Array.isArray(raw.pins))pins=new Set(raw.pins.filter((id:unknown):id is string=>typeof id==="string"&&Object.hasOwn(base,id)));
 }}catch{/* blocked storage */}
 return {positions:separateNodes(Object.keys(base),positions,pins),pins};
}
function GraphCanvas({nodes,edges,lore,focus,selected,onSelect,onDragSelect,storageKey,expanded,onExpand}:{nodes:ExplorerNode[];edges:ExplorerEdge[];lore:Map<string,Entry>;focus?:string;selected:string|null;onSelect:(node:ExplorerNode)=>void;onDragSelect:(id:string)=>void;storageKey:string;expanded:boolean;onExpand:()=>void}){
 const baseline=useMemo(()=>explorerPositions(nodes,focus),[nodes,focus]);
 const [pos,setPos]=useState<PositionMap>(baseline),posRef=useRef(pos),[pins,setPins]=useState<Set<string>>(new Set()),pinsRef=useRef(pins);
 const svg=useRef<SVGSVGElement>(null),[size,setSize]=useState({w:360,h:420}),sizeRef=useRef(size);
 const [camera,setCamera]=useState<Camera>({x:180,y:210,scale:1}),cameraRef=useRef(camera);
 const [dragging,setDragging]=useState<string|null>(null),[remembered,setRemembered]=useState(false),[labels,setLabels]=useState<"smart"|"all">("smart");
 const pointers=useRef(new Map<number,Pt>());
 const gesture=useRef<{node?:string;point:Pt;camera:Camera;origin?:Pt;moved:boolean;pinch?:{mid:Pt;distance:number}}|null>(null);
 const nodeById=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
 const ids=useMemo(()=>nodes.map(n=>n.id),[nodes]);
 const changePos=(v:PositionMap)=>{posRef.current=v;setPos(v);};
 const changeCamera=(v:Camera)=>{cameraRef.current=v;setCamera(v);};
 const changePins=(v:Set<string>)=>{pinsRef.current=v;setPins(v);};
 function fit(p:PositionMap=posRef.current,readable=false){
  const {w,h}=sizeRef.current,b=graphBounds(p);
  const s=cap(Math.min(w/(b.maxX-b.minX),h/(b.maxY-b.minY)),.035,1.5);
  const center=readable&&focus&&p[focus]?p[focus]:{x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2};
  const scale=readable?Math.max(.72,s):s;
  changeCamera({x:w/2-center.x*scale,y:h/2-center.y*scale,scale});
 }
 useEffect(()=>{
  if(!svg.current)return;
  const ro=new ResizeObserver(([r])=>{if(!r)return;const next={w:Math.max(1,r.contentRect.width),h:Math.max(1,r.contentRect.height)};sizeRef.current=next;setSize(next);fit(posRef.current,true);});ro.observe(svg.current);return()=>ro.disconnect();
 },[]);
 useEffect(()=>{const loaded=restoreLayout(storageKey,baseline);changePos(loaded.positions);changePins(loaded.pins);fit(loaded.positions,true);setRemembered(false);},[storageKey,baseline]);
 function remember(p=posRef.current,locked=pinsRef.current){try{localStorage.setItem(storageKey,JSON.stringify({positions:p,pins:[...locked]}));setRemembered(true);}catch{setRemembered(false);}}
 function reset(){changePos(baseline);changePins(new Set());try{localStorage.removeItem(storageKey);}catch{}setRemembered(false);fit(baseline,true);}
 function zoom(factor:number,around={x:sizeRef.current.w/2,y:sizeRef.current.h/2}){
  const c=cameraRef.current,scale=cap(c.scale*factor,.035,4);
  changeCamera({scale,x:around.x-(around.x-c.x)*scale/c.scale,y:around.y-(around.y-c.y)*scale/c.scale});
 }
 function local(e:ReactPointerEvent<SVGSVGElement>):Pt{const rect=e.currentTarget.getBoundingClientRect();return {x:(e.clientX-rect.left)*sizeRef.current.w/Math.max(1,rect.width),y:(e.clientY-rect.top)*sizeRef.current.h/Math.max(1,rect.height)};}
 function pair(){const [a,b]=[...pointers.current.values()];return a&&b?{mid:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:undefined;}
 function down(e:ReactPointerEvent<SVGSVGElement>){
  if(e.pointerType==="mouse"&&e.button!==0)return;
  const point=local(e);pointers.current.set(e.pointerId,point);e.currentTarget.setPointerCapture(e.pointerId);
  if(pointers.current.size>1){gesture.current={point,camera:cameraRef.current,moved:true,pinch:pair()};setDragging(null);return;}
  const node=(e.target as Element).closest("[data-node]")?.getAttribute("data-node")??undefined;
  gesture.current={node,point,camera:cameraRef.current,origin:node?posRef.current[node]:undefined,moved:false};
 }
 function move(e:ReactPointerEvent<SVGSVGElement>){
  if(!pointers.current.has(e.pointerId)||!gesture.current)return;
  const point=local(e);pointers.current.set(e.pointerId,point);const g=gesture.current;
  const pinch=pair();if(pinch&&g.pinch){const scale=cap(g.camera.scale*pinch.distance/g.pinch.distance,.035,4);changeCamera({scale,x:pinch.mid.x-(g.pinch.mid.x-g.camera.x)*scale/g.camera.scale,y:pinch.mid.y-(g.pinch.mid.y-g.camera.y)*scale/g.camera.scale});return;}
  const dx=point.x-g.point.x,dy=point.y-g.point.y;if(Math.hypot(dx,dy)>5)g.moved=true;
  if(!g.moved)return;
  if(g.node&&g.origin&&!pinsRef.current.has(g.node)){
   if(!dragging){setDragging(g.node);onDragSelect(g.node);}const desired={...posRef.current,[g.node]:{x:g.origin.x+dx/g.camera.scale,y:g.origin.y+dy/g.camera.scale}};
   changePos(separateNodes(ids,desired,pinsRef.current,g.node));
  }else if(!g.node)changeCamera({...g.camera,x:g.camera.x+dx,y:g.camera.y+dy});
 }
 function up(e:ReactPointerEvent<SVGSVGElement>,cancel=false){
  if(!pointers.current.has(e.pointerId))return;
  pointers.current.delete(e.pointerId);const g=gesture.current;
  if(g?.moved&&g.node&&g.origin&&!pinsRef.current.has(g.node))remember();
  if(!cancel&&g&&!g.moved&&g.node){const n=nodeById.get(g.node);if(n)onSelect(n);}
  const remaining=[...pointers.current.values()][0];gesture.current=remaining?{point:remaining,camera:cameraRef.current,moved:true}:null;setDragging(null);
 }
 const picked=selected&&nodeById.has(selected)?selected:focus&&nodeById.has(focus)?focus:null;
 const togglePin=()=>{if(!picked)return;const next=new Set(pinsRef.current);if(next.has(picked))next.delete(picked);else next.add(picked);changePins(next);remember(posRef.current,next);};
 const adjacent=new Set(edges.flatMap(e=>e.source_id===picked?[e.target_id]:e.target_id===picked?[e.source_id]:[]));
 return <div className="overflow-hidden rounded-xl border bg-card">
  <div className="flex flex-wrap items-center gap-1 border-b p-2" role="toolbar" aria-label="Relationship diagram controls">
   <Button type="button" variant="ghost" size="icon" aria-label="Zoom out" onClick={()=>zoom(.8)}><Minus/></Button><output className="min-w-10 text-center text-xs tabular-nums">{Math.round(camera.scale*100)}%</output><Button type="button" variant="ghost" size="icon" aria-label="Zoom in" onClick={()=>zoom(1.25)}><Plus/></Button>
   <Button type="button" variant="outline" size="sm" onClick={()=>fit()}>Fit all</Button>
   <Button type="button" variant="outline" size="sm" disabled={!picked} onClick={togglePin}>{picked&&pins.has(picked)?<PinOff className="size-3.5"/>:<Pin className="size-3.5"/>}{picked&&pins.has(picked)?"Unpin":"Pin"}</Button>
   <Button type="button" variant="ghost" size="icon" title="Reset layout" aria-label="Reset layout" onClick={reset}><RotateCcw/></Button>
   <Button type="button" variant="ghost" size="icon" aria-label={expanded?"Exit fullscreen":"Fullscreen"} onClick={onExpand}>{expanded?<Minimize/>:<Maximize/>}</Button>
   <Button type="button" variant="ghost" size="sm" onClick={()=>setLabels(x=>x==="smart"?"all":"smart")}>{labels==="smart"?"Smart labels":"All labels"}</Button>
  </div>
  <svg ref={svg} viewBox={"0 0 "+size.w+" "+size.h} className={(expanded?"h-[64dvh]":"h-[min(62dvh,650px)] min-h-[330px]")+" block w-full touch-none select-none cursor-grab active:cursor-grabbing"} role="group" aria-label="Interactive relationship network" onPointerDown={down} onPointerMove={move} onPointerUp={e=>up(e)} onPointerCancel={e=>up(e,true)} onLostPointerCapture={e=>{if(pointers.current.has(e.pointerId))up(e,true);}} onWheel={e=>{if(e.ctrlKey||e.metaKey){const r=e.currentTarget.getBoundingClientRect();zoom(e.deltaY>0?.9:1.1,{x:e.clientX-r.left,y:e.clientY-r.top});}}}>
   <g transform={"translate("+camera.x+" "+camera.y+") scale("+camera.scale+")"}>
    {edges.map((e,i)=>{const a=pos[e.source_id],b=pos[e.target_id];if(!a||!b)return null;const active=!picked||e.source_id===picked||e.target_id===picked;return <g key={i} opacity={active ? .85 : .22}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth={e.count?Math.min(6,1+Math.log2(e.count+1)):1.5} strokeDasharray={HOSTILE.has(e.rel_type)?"5 4":undefined} className={HOSTILE.has(e.rel_type)?"stroke-destructive":BONDS.has(e.rel_type)?"stroke-primary":"stroke-muted-foreground"}/></g>;})}
    {nodes.map(n=>{const p=pos[n.id];if(!p)return null;const l=lore.get(n.id),active=picked===n.id,locked=pins.has(n.id),show=labels==="all"||camera.scale>=.58||active||adjacent.has(n.id)&&camera.scale>=.33||!!n.members;
      const r=TOKEN_DISPLAY_RADIUS;
      return <g key={n.id} data-node={n.id} transform={"translate("+p.x+" "+p.y+")"} className={locked?"cursor-pointer":"cursor-move"} tabIndex={0} role="button" aria-label={n.label+(locked?", pinned":"")+(n.members?", "+n.members.length+" entries":"")} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(n);}}}>
        <rect x={-78} y={-30} width={156} height={82} rx={8} fill="transparent"/>
        {active&&<circle r={r+7} fill="none" className="stroke-primary" strokeWidth={2.5}/>}
        {n.members?<><circle r={r} className="fill-accent stroke-primary" strokeWidth={2}/><text y={4} textAnchor="middle" className="fill-foreground text-[12px] font-semibold">{n.members.length}</text></>:<LoreTokenSvg properties={l?.properties} type={l?.type??""} name={n.label} r={r} active={active}/>}
        {locked&&<circle cx={r} cy={-r} r={4} className="fill-primary stroke-background" strokeWidth={1.5}/>}
        {show&&<foreignObject x={-73} y={r+5} width={146} height={26} pointerEvents="none"><div className={"truncate rounded px-1 py-0.5 text-center text-[13px] leading-5 "+(active?"bg-accent font-semibold text-foreground":"bg-card/90 text-foreground")}>{n.label}</div></foreignObject>}
        <title>{n.label}{n.members?" · "+n.members.length+" entries":l?" · "+typeDef(l.type).label:""}</title>
      </g>;
    })}
   </g>
  </svg>
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground"><span>Drag a token to move neighbours aside · drag background to pan · pinch to zoom</span><span>{dragging?"Moving":remembered?"Layout saved on this device":pins.size?pins.size+" pinned":""}</span><span className="inline-flex items-center gap-1"><span className="w-4 border-t-2 border-primary"/>Bonds</span><span className="inline-flex items-center gap-1"><span className="w-4 border-t-2 border-dashed border-destructive"/>Rivalries</span></div>
 </div>;
}
export function RelationshipWeb({projectId,lore,edges,realmNames={},initialFocus}:{projectId:string;lore:Entry[];edges:Edge[];realmNames?:Record<string,string>;initialFocus?:string}){
 const {user}=getRouteApi("/_authenticated").useRouteContext();
 const [mode,setMode]=useState<"focus"|"overview"|"full">("focus"),[focus,setFocus]=useState(initialFocus??""),[selected,setSelected]=useState<string|null>(initialFocus??null),[depth,setDepth]=useState(1),[query,setQuery]=useState(""),[group,setGroup]=useState(""),[page,setPage]=useState(0),[expanded,setExpanded]=useState(false),[detailsLimit,setDetailsLimit]=useState(24),[arrange,setArrange]=useState(false);
 const index=useMemo(()=>new Map(lore.map(l=>[l.id,l])),[lore]);
 const validEdges=useMemo(()=>edges.filter(e=>index.has(e.source_id)&&index.has(e.target_id)),[edges,index]);
 const all=useMemo(()=>{const degree=new Map<string,number>();for(const e of validEdges){degree.set(e.source_id,(degree.get(e.source_id)??0)+1);degree.set(e.target_id,(degree.get(e.target_id)??0)+1);}return [...degree.keys()].map(id=>index.get(id)!).sort((a,b)=>(degree.get(b.id)??0)-(degree.get(a.id)??0)||a.name.localeCompare(b.name));},[validEdges,index]);
 const root=index.has(focus)?focus:all[0]?.id??"";
 const toNode=(e:Entry):ExplorerNode=>({id:e.id,label:e.name,group:(e.realm_id?realmNames[e.realm_id]??"World":"Unassigned")+" · "+typeDef(e.type).category});
 const allNodes=useMemo(()=>all.map(toNode),[all,realmNames]);
 const choices=useMemo(()=>lore.filter(l=>l.name.toLowerCase().includes(query.toLowerCase().trim())).sort((a,b)=>a.name.localeCompare(b.name)),[lore,query]);
 const neighborhood=useMemo(()=>graphNeighborhood(lore,validEdges,root,depth,lore.length),[lore,validEdges,root,depth]);
 const clusters=useMemo(()=>clusterGraph(allNodes,validEdges),[allNodes,validEdges]);
 const pageSize=mode==="focus"?23:100;
 const candidates=mode==="focus"?neighborhood.ids.filter(id=>id!==root):allNodes.filter(n=>!group||n.group===group).map(n=>n.id);
 const pages=Math.max(1,Math.ceil(candidates.length/pageSize)),actualPage=Math.min(page,pages-1);
 const graph=useMemo(()=>{
  if(mode==="overview")return {nodes:clusters.nodes,edges:clusters.edges};
  const ids=new Set(candidates.slice(actualPage*pageSize,(actualPage+1)*pageSize));if(mode==="focus"&&root)ids.add(root);
  const nodes=[...ids].map(id=>index.get(id)).filter((e):e is Entry=>!!e).map(toNode);
  if(mode==="focus")nodes.sort((a,b)=>Number(b.id===root)-Number(a.id===root));
  return {nodes,edges:validEdges.filter(e=>ids.has(e.source_id)&&ids.has(e.target_id))};
 },[mode,clusters,actualPage,pageSize,candidates.join(","),root,index,validEdges,realmNames]);
 useEffect(()=>{if(initialFocus&&index.has(initialFocus)){setFocus(initialFocus);setSelected(initialFocus);setMode("focus");setPage(0);}},[initialFocus]);
 useEffect(()=>{if(!expanded)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setExpanded(false);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[expanded]);
 function explore(id:string){setFocus(id);setSelected(id);setMode("focus");setGroup("");setPage(0);setDetailsLimit(24);setQuery("");}
 function choose(n:ExplorerNode){if(n.members){setGroup(n.group);setMode("full");setPage(0);setSelected(null);}else if(arrange||mode==="full"){setSelected(n.id);setDetailsLimit(24);}else{explore(n.id);}}
 const detail=index.get(selected??root),connections=detail?validEdges.filter(e=>e.source_id===detail.id||e.target_id===detail.id):[];
 const scope=mode+":"+ (mode==="focus"?root+":"+depth:group)+":"+actualPage;
 const storageKey="fi-network-v2:"+user.id+":"+projectId+":"+scope;
 if(!all.length&&!root)return <p className="rounded-xl border p-4 text-sm text-muted-foreground">No visible connections match these filters.</p>;
 return <section className={expanded?"fixed inset-0 z-[100] overflow-y-auto bg-background p-3 sm:p-5":"min-w-0 space-y-3"}>
  <div className="space-y-2">
   <div className="flex flex-wrap gap-1">{(["focus","overview","full"] as const).map(v=><Button key={v} type="button" size="sm" variant={mode===v?"default":"outline"} onClick={()=>{setMode(v);setPage(0);setGroup("");setSelected(v==="focus"?root:null);}}>{v==="focus"?"Focus":v==="overview"?"World clusters":"Full network"}</Button>)}<Button type="button" size="sm" variant={arrange?"default":"outline"} aria-pressed={arrange} onClick={()=>setArrange(v=>!v)}>{arrange?"Arranging":"Arrange / pin"}</Button></div>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="block text-xs"><span className="flex items-center gap-1"><Search className="size-3"/>Find a lore entry</span><Input className="mt-1 h-11" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search names…"/>{query.trim()&&<div className="mt-1 max-h-44 overflow-auto rounded-md border">{choices.slice(0,50).map(e=><button key={e.id} type="button" className="block w-full border-b p-2 text-left text-sm hover:bg-accent" onClick={()=>explore(e.id)}>{e.name}<span className="ml-2 text-xs text-muted-foreground">{typeDef(e.type).label}</span></button>)}{!choices.length&&<p className="p-2 text-xs">No matching lore.</p>}</div>}</label>
    {mode==="focus"?<label className="block text-xs">Connections<select className={selectClass+" mt-1"} value={depth} onChange={e=>{setDepth(Number(e.target.value));setPage(0);}}><option value={1}>Direct connections</option><option value={2}>Two levels</option><option value={3}>Three levels</option></select></label>:mode==="full"?<label className="block text-xs">Group<select className={selectClass+" mt-1"} value={group} onChange={e=>{setGroup(e.target.value);setPage(0);}}><option value="">All groups</option>{clusters.nodes.map(n=><option key={n.id} value={n.group}>{n.label} ({n.members.length})</option>)}</select></label>:<p className="self-end text-xs text-muted-foreground">Tap a cluster to open its entries.</p>}
   </div>
   <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground"><span>{graph.nodes.length} visible {mode==="overview"?"clusters": "items"} · {graph.edges.length} connections{mode==="focus"?" · "+neighborhood.total+" reachable":mode==="full"?" · "+candidates.length+" in scope":""}</span>{mode!=="overview"&&pages>1&&<div className="flex items-center gap-1"><Button size="sm" variant="ghost" disabled={!actualPage} onClick={()=>setPage(actualPage-1)}>Previous</Button><span>{actualPage+1} / {pages}</span><Button size="sm" variant="ghost" disabled={actualPage+1>=pages} onClick={()=>setPage(actualPage+1)}>Next</Button></div>}</div>
  </div>
  <GraphCanvas key={scope+":"+graph.nodes.map(n=>n.id).join("|")} nodes={graph.nodes} edges={graph.edges} lore={index} focus={mode==="focus"?root:undefined} selected={selected} onSelect={choose} onDragSelect={id=>{if(index.has(id))setSelected(id);}} storageKey={storageKey} expanded={expanded} onExpand={()=>setExpanded(v=>!v)}/>
  {mode!=="overview"&&detail&&<div className="mt-3 space-y-2 rounded-lg border p-3"><div className="flex flex-wrap items-center gap-2"><Link className="font-medium text-primary hover:underline" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:detail.id}}>{detail.name} · open lore</Link>{(mode!=="focus"||detail.id!==root)&&<Button type="button" variant="outline" size="sm" onClick={()=>explore(detail.id)}>Focus on this entry</Button>}<span className="text-xs text-muted-foreground">{connections.length} direct links</span></div><div className="max-h-64 overflow-y-auto">{connections.slice(0,detailsLimit).map((e,i)=>{const id=e.source_id===detail.id?e.target_id:e.source_id;return <button type="button" key={i} className="block w-full border-b py-2 text-left text-sm hover:bg-accent" onClick={()=>explore(id)}>{index.get(id)?.name}<span className="ml-2 text-xs text-muted-foreground">{relLabel(e.rel_type,e.target_id===detail.id)}</span></button>;})}</div>{connections.length>detailsLimit&&<Button size="sm" variant="outline" onClick={()=>setDetailsLimit(n=>n+24)}>Show more links</Button>}</div>}
 </section>;
}
