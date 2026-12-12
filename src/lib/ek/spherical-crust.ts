import type {Pt} from "./geometry";
import type {ProceduralCoastlineSettings} from "./procedural-coastlines";

/** Continuous, domain-warped spherical crust field. No isolated polygon templates.
 * This is original generative cartography, not a plate tectonics simulation. */
function random(seed:number){let n=seed>>>0;return ()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function hash(x:number,y:number,z:number,s:number){let h=s^Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/2147483648-1;}
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const fade=(t:number)=>t*t*(3-2*t);
function noise(x:number,y:number,z:number,s:number){const a=Math.floor(x),b=Math.floor(y),c=Math.floor(z),u=fade(x-a),v=fade(y-b),w=fade(z-c);
 return mix(mix(mix(hash(a,b,c,s),hash(a+1,b,c,s),u),mix(hash(a,b+1,c,s),hash(a+1,b+1,c,s),u),v),mix(mix(hash(a,b,c+1,s),hash(a+1,b,c+1,s),u),mix(hash(a,b+1,c+1,s),hash(a+1,b+1,c+1,s),u),v),w);}
export function sphericalCrust(settings:ProceduralCoastlineSettings,w=384,h=192){
 const {seed,count,composition,poles}=settings,rng=random(seed),out=new Float32Array(w*h);
 const f=.78+Math.sqrt(Math.max(1,count))*.51;
 const phi=rng()*Math.PI*2,tilt=(rng()-.5)*1.1;
 for(let y=0;y<h;y++){const lat=(.5-(y+.5)/h)*Math.PI,z=Math.sin(lat),r=Math.cos(lat);
 for(let x=0;x<w;x++){const lon=((x+.5)/w-.5)*Math.PI*2,xx=r*Math.cos(lon+phi),yy=r*Math.sin(lon+phi),zz=z;
 const dx=xx+.36*noise(xx*1.9+7,yy*1.9,zz*1.9,seed+117),dy=yy+.36*noise(xx*1.9,yy*1.9+11,zz*1.9,seed+227),dz=zz+.36*noise(xx*1.9,yy*1.9,zz*1.9+17,seed+337);
 let a=noise(dx*f+3.2,dy*f+8.3,dz*f-5.7,seed)*.75+noise(dx*f*2.04,dy*f*2.04,dz*f*2.04,seed+10)*.32+noise(dx*f*4.13,dy*f*4.13,dz*f*4.13,seed+20)*.16+noise(dx*f*8.23,dy*f*8.23,dz*f*8.23,seed+30)*.083+noise(dx*f*16.4,dy*f*16.4,dz*f*16.4,seed+40)*.034;
 if(composition==="central")a+=.20*(r*Math.cos(lon)-.25);
 else if(composition==="hemispheres")a+=.13*Math.sin(lon*2+phi)*r+.07*Math.sin(lat*2+tilt);
 else if(composition==="asymmetric")a+=.18*(xx*Math.cos(tilt)+zz*Math.sin(tilt));
 // Constrain the actual pole, not the entire high-latitude band. Noise is
 // evaluated on a sphere so the longitude seam and poles are continuous.
 const pole=z>0?poles.north:poles.south, t=Math.max(0,Math.min(1,(Math.abs(z)-.965)/.035));
 if(pole!=="lore")a=mix(a,pole==="land"?1:-1,fade(t)*.999);
 out[y*w+x]=a;
 }}
 return out;
}
export function sphericalComponents(mask:Uint8Array,w:number,h:number,wrap=true){
 const labels=new Int32Array(w*h).fill(-1),queue=new Int32Array(mask.length),parts:{id:number;n:number;first:number}[]=[];
 for(let i=0;i<mask.length;i++)if(mask[i]&&labels[i]<0){const id=parts.length;let end=1;queue[0]=i;labels[i]=id;
 for(let k=0;k<end;k++){const j=queue[k],x=j%w,y=Math.floor(j/w);
 for(const n of [x>0?j-1:wrap?j+w-1:-1,x<w-1?j+1:wrap?j-w+1:-1,y>0?j-w:-1,y<h-1?j+w:-1])if(n>=0&&mask[n]&&labels[n]<0){labels[n]=id;queue[end++]=n;}
 }
 parts.push({id,n:end,first:i});
 }
 return {labels,parts};
}
/** A spherical connected landmass touching either actual pole is polar
 * geography, not a mainland or island. Seam-connected pieces count once.
 * A landmass joining both poles is one polar component, two land poles. */
export function sphericalLandmassCounts(mask:Uint8Array,w:number,h:number,requestedCount?:number){
 const cc=sphericalComponents(mask,w,h,true),poleIds=new Set<number>();
 for(let x=0;x<w;x++){if(cc.labels[x]>=0)poleIds.add(cc.labels[x]);const south=cc.labels[(h-1)*w+x];if(south>=0)poleIds.add(south);}
 const nonPolar=cc.parts.filter(p=>!poleIds.has(p.id));
 const landPixels=cc.parts.reduce((n,p)=>n+p.n,0);
 const minMajor=Math.max(w*h*.012,requestedCount?landPixels/(Math.max(1,requestedCount)*5):0);
 const majorCount=nonPolar.filter(p=>p.n>=minMajor).length;
 return {polarCount:poleIds.size,nonPolarCount:nonPolar.length,majorCount,secondaryCount:nonPolar.length-majorCount};
}
export function sphericalMask(settings:ProceduralCoastlineSettings,w=384,h=192){
 const values=sphericalCrust(settings,w,h),sorted=Array.from(values).sort((a,b)=>a-b),aim=settings.balance==="mostly ocean with islands" ? .17 : settings.balance==="mostly land with inland seas" ? .68 : .35;
 const threshold=sorted[Math.floor((1-aim)*(sorted.length-1))],mask=Uint8Array.from(values,v=>Number(v>=threshold));
 // Make the first and last sample rows agree with the exact pole, even
 // if a very unusual threshold would otherwise make a mixed polar row.
 for(const [row,pole] of [[0,settings.poles.north],[h-1,settings.poles.south]] as const){
  if(pole==="land")mask.fill(1,row*w,(row+1)*w);
  if(pole==="ice"||pole==="ocean")mask.fill(0,row*w,(row+1)*w);
 }
 const cc=sphericalComponents(mask,w,h),min=settings.islands==="sparse"?Math.max(16,w*h*.0012):settings.islands==="archipelago"?Math.max(4,w*h*.00010):Math.max(8,w*h*.00025);
 const polarIds=new Set([cc.labels[0],cc.labels[w*(h-1)]]);
 for(let i=0;i<mask.length;i++)if(mask[i]&&!polarIds.has(cc.labels[i])&&cc.parts[cc.labels[i]].n<min)mask[i]=0;
 // Place the cartographic seam where it crosses the least nonpolar land.
 // A continent that does cross it is split only for the flat projection;
 // its spherical component is counted once.
 let seam=0,best=Infinity;
 for(let x=0;x<w;x++){let cost=0;for(let y=Math.floor(.12*h);y<.88*h;y++)cost+=mask[y*w+x]+mask[y*w+(x+w-1)%w];
  if(cost<best){best=cost;seam=x;}
 }
 const rotated=mask.map((_,i)=>mask[Math.floor(i/w)*w+(i%w+seam)%w]);
 // The legacy vector plan has no interior rings. Fill enclosed inland
 // holes at this stage and leave lakes for hydrology. Do not claim they
 // are preserved from the field; the approved preview is the final mask.
 const water=sphericalComponents(Uint8Array.from(rotated,v=>1-v),w,h,false),outside=new Set<number>();
 for(let y=0;y<h;y++){outside.add(water.labels[y*w]);outside.add(water.labels[y*w+w-1]);}
 for(let x=0;x<w;x++){outside.add(water.labels[x]);outside.add(water.labels[(h-1)*w+x]);}
 for(let i=0;i<rotated.length;i++)if(!rotated[i]&&!outside.has(water.labels[i]))rotated[i]=1;
 const cc2=sphericalComponents(rotated,w,h),coverage=rotated.reduce((a,b)=>a+b,0)/rotated.length,counts=sphericalLandmassCounts(rotated,w,h,settings.count),largest=cc2.parts.reduce((n,p)=>Math.max(n,p.n),0);
 return {mask:rotated,...counts,coverage,largestShare:largest/(w*h*coverage||1),seam};
}
const signedArea=(r:Pt[])=>r.reduce((a,p,i)=>{const q=r[(i+1)%r.length];return a+p[0]*q[1]-q[0]*p[1]},0)/2;
const same=(a:Pt,b:Pt)=>a[0]===b[0]&&a[1]===b[1];
/** Binary marching squares with four-connected saddle cases. Trace both
 * sides of the globe seam in the planar frame. Never invent a hull. */
export function traceSphericalMask(mask:Uint8Array,w:number,h:number){
 const stride=2*w+3,next=new Map<number,number>();
 const table:number[][][]=[[],[[0,3]],[[1,0]],[[1,3]],[[2,1]],[[0,3],[2,1]],[[2,0]],[[2,3]],[[3,2]],[[0,2]],[[1,0],[3,2]],[[1,2]],[[3,1]],[[0,1]],[[3,0]],[]];
 const at=(x:number,y:number)=>x>=1&&x<=w&&y>=1&&y<=h?mask[(y-1)*w+x-1]:0;
 for(let y=0;y<=h;y++)for(let x=0;x<=w;x++){
  const code=at(x,y)+2*at(x+1,y)+4*at(x+1,y+1)+8*at(x,y+1);
  if(code===0||code===15)continue;
  const e=[2*y*stride+2*x+1,(2*y+1)*stride+2*x+2,(2*y+2)*stride+2*x+1,(2*y+1)*stride+2*x];
  for(const [a,b] of table[code]){if(next.has(e[a]))throw Error("Ambiguous coastline contour.");next.set(e[a],e[b]);}
 }
 const rings:Pt[][]=[];
 const snap=(v:number,n:number)=>v<=.50001/n?0:v>=1-.50001/n?1:v;
 while(next.size){
  const start=next.keys().next().value!,r:Pt[]=[];let i=start;
  do{const j=next.get(i);if(j===undefined)throw Error("Unclosed coastline contour.");next.delete(i);
   const p:Pt=[snap((i%stride-1)/(2*w),w),snap((Math.floor(i/stride)-1)/(2*h),h)];
   if(!r.length||!same(p,r[r.length-1]))r.push(p);i=j;
  }while(i!==start);
  if(r.length>1&&same(r[0],r[r.length-1]))r.pop();
  if(r.length>=3&&signedArea(r)>1e-6)rings.push(r);
 }
 return rings.sort((a,b)=>signedArea(b)-signedArea(a));
}
function segmentDistance(p:Pt,a:Pt,b:Pt){
 const dx=2*(b[0]-a[0]),dy=b[1]-a[1],px=2*(p[0]-a[0]),py=p[1]-a[1],t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(px-t*dx,py-t*dy);
}
const edge=(p:Pt)=>p[0]===0||p[0]===1||p[1]===0||p[1]===1;
/** Preserve frame crossings and pole corners while simplifying contours.
 * All approximation is visible before approval and checked against the mask. */
export function simplifySphericalRing(ring:Pt[],eps:number){
 const n=ring.length,anchors=new Set<number>([0]);
 let far=1,d=-1;
 for(let i=0;i<n;i++){const p=ring[i],a=ring[(i+n-1)%n],b=ring[(i+1)%n],dist=Math.hypot(2*(p[0]-ring[0][0]),p[1]-ring[0][1]);if(dist>d){far=i;d=dist;}
  if(edge(p)&&(!edge(a)||!edge(b)||(p[0]!==a[0]&&p[1]!==a[1])||(p[0]!==b[0]&&p[1]!==b[1])||((p[0]===0||p[0]===1)&&(p[1]===0||p[1]===1))))anchors.add(i);
 }
 anchors.add(far);
 const cuts=[...anchors].sort((a,b)=>a-b);cuts.push(n);
 const pts=[...ring,ring[0]],out:Pt[]=[];
 function reduce(a:number,b:number){
  let k=-1,dist=eps;for(let i=a+1;i<b;i++){const v=segmentDistance(pts[i],pts[a],pts[b]);if(v>dist){k=i;dist=v;}}
  if(k>=0){reduce(a,k);out.push(pts[k]);reduce(k,b);}
 }
 for(let i=0;i<cuts.length-1;i++){out.push(pts[cuts[i]]);reduce(cuts[i],cuts[i+1]);}
 return out.map(([x,y]):Pt=>[Math.round(x*1000000)/1000000,Math.round(y*1000000)/1000000]);
}
