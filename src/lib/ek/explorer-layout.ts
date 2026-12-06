import type {Edge,Pt} from "./graph";
export type ExplorerNode={id:string;label:string;group:string;members?:string[]};
export type ExplorerEdge=Edge&{count?:number};
export type PositionMap=Record<string,Pt>;
export const NODE_WIDTH=156,NODE_HEIGHT=88;
export function overlaps(a:Pt,b:Pt){return Math.abs(a.x-b.x)<NODE_WIDTH-0.001&&Math.abs(a.y-b.y)<NODE_HEIGHT-0.001;}
const good=(p:Pt|undefined):p is Pt=>!!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<=1000000&&Math.abs(p.y)<=1000000;
/** Place the highest-priority nodes first. Search nearby free slots, never clamp the
 * layout into a fixed canvas. Labels occupy the same collision box as their token. */
export function separateNodes(ids:readonly string[],desired:PositionMap,pinned:ReadonlySet<string>=new Set(),moving?:string):PositionMap{
 const unique=[...new Set(ids)],order=[...unique.filter(id=>pinned.has(id)&&id!==moving),...unique.filter(id=>id===moving),...unique.filter(id=>!pinned.has(id)&&id!==moving)];
 const result:PositionMap={},cells=new Map<string,Pt[]>();
 const bucket=(x:number,y:number)=>x+":"+y;
 const free=(p:Pt)=>{const x=Math.floor(p.x/NODE_WIDTH),y=Math.floor(p.y/NODE_HEIGHT);for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)if((cells.get(bucket(x+i,y+j))??[]).some(q=>overlaps(p,q)))return false;return true;};
 const add=(id:string,p:Pt)=>{result[id]=p;const key=bucket(Math.floor(p.x/NODE_WIDTH),Math.floor(p.y/NODE_HEIGHT));const v=cells.get(key)??[];v.push(p);cells.set(key,v);};
 for(const id of order){
  const initial=desired[id],p=good(initial)?initial:{x:0,y:0};
  if(free(p)){add(id,{...p});continue;}
  // Half-cell steps allow nearby tokens to yield without rebuilding distant groups.
  let best:Pt|undefined,dist=Infinity;
  for(let ring=1;ring<=unique.length+1&&!best;ring++){
   for(let i=-ring;i<=ring;i++)for(let j=-ring;j<=ring;j++){
    if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
    const q={x:p.x+i*NODE_WIDTH/2,y:p.y+j*NODE_HEIGHT/2},d=Math.hypot(q.x-p.x,q.y-p.y);
    if(d<dist&&free(q)){best=q;dist=d;}
   }
  }
  add(id,best??{x:p.x+(unique.length+2)*NODE_WIDTH,y:p.y});
 }
 return result;
}
/** A deterministic, roomy ring layout for neighbourhoods; compact group blocks for overviews.
 * No simulation continues while the user reads. */
export function explorerPositions(nodes:readonly ExplorerNode[],focus?:string):PositionMap{
 const pos:PositionMap={};
 if(focus&&nodes.some(n=>n.id===focus)){
  pos[focus]={x:0,y:0};let index=0,ring=1;
  const others=nodes.filter(n=>n.id!==focus);
  while(index<others.length){
   const r=ring*190,capacity=Math.max(6,Math.floor(2*Math.PI*r/165)),count=Math.min(capacity,others.length-index);
   for(let i=0;i<count;i++){const angle=-Math.PI/2+2*Math.PI*i/count;pos[others[index+i]!.id]={x:Math.cos(angle)*r,y:Math.sin(angle)*r};}
   index+=count;ring++;
  }
 }else{
  const groups=new Map<string,ExplorerNode[]>();for(const n of nodes){const list=groups.get(n.group)??[];list.push(n);groups.set(n.group,list);}
  const cols=Math.max(1,Math.ceil(Math.sqrt(nodes.length))),sorted=[...groups.values()].flat();
  sorted.forEach((n,i)=>{pos[n.id]={x:(i%cols)*(NODE_WIDTH+16),y:Math.floor(i/cols)*(NODE_HEIGHT+14)};});
 }
 return separateNodes(nodes.map(n=>n.id),pos,new Set(),focus);
}
export function graphBounds(pos:PositionMap){
 const points=Object.values(pos);if(!points.length)return {minX:-100,minY:-60,maxX:100,maxY:60};
 return {minX:Math.min(...points.map(p=>p.x))-NODE_WIDTH/2-18,maxX:Math.max(...points.map(p=>p.x))+NODE_WIDTH/2+18,minY:Math.min(...points.map(p=>p.y))-NODE_HEIGHT/2-18,maxY:Math.max(...points.map(p=>p.y))+NODE_HEIGHT/2+18};
}
export function graphNeighborhood<T extends {id:string;name:string}>(lore:readonly T[],edges:readonly Edge[],focus:string,depth:number,limit:number){
 const byId=new Map(lore.map(l=>[l.id,l])),adj=new Map<string,Set<string>>();
 const link=(a:string,b:string)=>{const v=adj.get(a)??new Set<string>();v.add(b);adj.set(a,v);};
 for(const e of edges)if(byId.has(e.source_id)&&byId.has(e.target_id)&&e.source_id!==e.target_id){link(e.source_id,e.target_id);link(e.target_id,e.source_id);}
 if(!byId.has(focus))return {ids:[],total:0};
 const seen=new Set([focus]),queue=[{id:focus,level:0}];
 for(let i=0;i<queue.length;i++){
  const cur=queue[i]!;if(cur.level>=depth)continue;
  const neighbors=[...(adj.get(cur.id)??[])].sort((a,b)=>(byId.get(a)?.name??a).localeCompare(byId.get(b)?.name??b)||a.localeCompare(b));
  for(const id of neighbors)if(!seen.has(id)){seen.add(id);queue.push({id,level:cur.level+1});}
 }
 return {ids:queue.slice(0,Math.max(1,limit)).map(q=>q.id),total:queue.length};
}
export function clusterGraph(nodes:readonly ExplorerNode[],edges:readonly Edge[]){
 const groups=new Map<string,ExplorerNode[]>(),owner=new Map<string,string>();
 for(const n of nodes){const g=groups.get(n.group)??[];g.push(n);groups.set(n.group,g);}
 const clusters=[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([group,members])=>{const id="cluster:"+group;for(const n of members)owner.set(n.id,id);return {id,label:group,group,members:members.map(n=>n.id)};});
 const links=new Map<string,ExplorerEdge>();
 for(const e of edges){const a=owner.get(e.source_id),b=owner.get(e.target_id);if(!a||!b||a===b)continue;const [source_id,target_id]=a<b?[a,b]:[b,a],key=JSON.stringify([source_id,target_id]);const v=links.get(key);if(v)v.count=(v.count??1)+1;else links.set(key,{source_id,target_id,rel_type:"cluster",count:1});}
 return {nodes:clusters,edges:[...links.values()]};
}
