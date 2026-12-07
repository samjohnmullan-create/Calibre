import { projectOnGlobe, type GlobeView } from "./globe";
import type { Pt } from "./geometry";

const valid=(p:Pt)=>p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
type Projected=ReturnType<typeof projectOnGlobe>;
/** Project the existing flat boundary, sampled in the same UV space as the artwork.
 * Clip each run at the horizon. Never join visible sections across the far side. */
export function globeBoundaryPaths(ring:Pt[],view:GlobeView,fit:Pt=[1,1]):Pt[][] {
 if(ring.length<3||ring.length>400||!ring.every(valid)||fit.some(n=>!Number.isFinite(n)||n<=0||n>1))return [];
 const runs:Pt[][]=[];let run:Pt[]=[];
 const finish=()=>{if(run.length>1)runs.push(run);run=[];};
 const project=(p:Pt)=>projectOnGlobe(p,view,fit);
 const add=(p:Projected)=>{const v:Pt=[p.x,p.y];const last=run.at(-1);if(!last||Math.hypot(last[0]-v[0],last[1]-v[1])>1e-8)run.push(v);};
 const interpolate=(a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
 const horizon=(a:Pt,b:Pt,front:boolean)=>{let lo=0,hi=1;for(let i=0;i<16;i++){const mid=(lo+hi)/2;if((project(interpolate(a,b,mid)).depth>=0)===front)lo=mid;else hi=mid;}return project(interpolate(a,b,(lo+hi)/2));};
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  // Follow the authored segment in map coordinates, not a great-circle shortcut.
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(b[0]-a[0])*360*fit[0],Math.abs(b[1]-a[1])*180*fit[1])/2));
  let prev=a,pa=project(a);
  for(let j=1;j<=n;j++){
   const next=interpolate(a,b,j/n),pb=project(next);
   if(pa.depth>=0&&pb.depth>=0){add(pa);add(pb);}
   else if(pa.depth>=0){add(pa);add(horizon(prev,next,true));finish();}
   else if(pb.depth>=0){finish();add(horizon(prev,next,false));add(pb);}
   else finish();
   prev=next;pa=pb;
  }
 }
 finish();return runs;
}
