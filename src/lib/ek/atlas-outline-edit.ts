import type {Pt} from "./geometry";
const EPS=1e-10;
const equal=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1])<EPS;
const cross=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(a:Pt,b:Pt,p:Pt)=>Math.abs(cross(a,b,p))<EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
function intersects(a:Pt,b:Pt,c:Pt,d:Pt){
 const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);
 return x*y<0&&z*w<0||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
}
export function outlineError(points:readonly Pt[],area:boolean):string|null{
 if(points.length<(area?3:2))return area?"An outline needs at least three points.":"A line needs at least two points.";
 if(points.length>2500)return "This outline is too complex for interactive editing; simplify it first.";
 if(points.some(p=>p.length!==2||p.some(n=>!Number.isFinite(n)||n<0||n>1)))return "Keep every point inside the map.";
 const n=points.length,edges=area?n:n-1;
 for(let i=0;i<edges;i++)if(equal(points[i]!,points[(i+1)%n]!))return "Two neighbouring points are identical.";
 if(!area)return null;
 let signed=0;for(let i=0;i<n;i++)signed+=points[i]![0]*points[(i+1)%n]![1]-points[i]![1]*points[(i+1)%n]![0];
 for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){
  if(i===0&&j===n-1)continue;
  if(intersects(points[i]!,points[(i+1)%n]!,points[j]!,points[(j+1)%n]!))return "The outline crosses or touches itself. Move the points apart before saving.";
 }
 return Math.abs(signed)<EPS?"The outline has no measurable area.":null;
}
export function insertOutlinePoint(points:readonly Pt[],index:number|null,area:boolean):{points:Pt[];index:number}|null{
 if(points.length<2||points.length>=2500)return null;
 const i=index===null?0:Math.max(0,Math.min(area?points.length-1:points.length-2,index));
 const a=points[i]!,b=points[(i+1)%points.length]!;
 const point:Pt=[(a[0]+b[0])/2,(a[1]+b[1])/2];
 return {points:[...points.slice(0,i+1),point,...points.slice(i+1)],index:i+1};
}
export function removeOutlinePoint(points:readonly Pt[],index:number|null,area:boolean):Pt[]|null{
 if(index===null||index<0||index>=points.length||points.length<=(area?3:2))return null;
 return points.filter((_,i)=>i!==index);
}
/** Normalize only a redundant closing coordinate; never smooth or mutate
 * the user's authoritative shape when entering the editor. */
export function editableOutline(points:readonly Pt[],area:boolean):Pt[]{
 return (area&&points.length>3&&equal(points[0]!,points.at(-1)!)?points.slice(0,-1):[...points]).map(p=>[...p]);
}
