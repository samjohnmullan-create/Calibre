import {clipDetailGeometry} from "./atlas-detail-context";
import {polarIceAt, type PolarSettings} from "./polar-settings";
import type {Pt, Rect} from "./geometry";
import type {WorldMask} from "./atlas-world-masks";
import {mapDetailLevel, scaleWidthKm} from "./atlas-map-scale";
import {plannedLandMask} from "./world-geography";
import {oceanZones} from "./atlas-ocean-zones";

export type OceanView = {
  scale: string;
  /** Width of the destination map, before cropping for an in-place edit. */
  spanKm?: number | null;
  crop?: Rect;
  repaintWidth?: number;
  /** Preserve registered floating polar ice in the parent frame. */
  polarSettings?: PolarSettings;
  /** Mix with the surveyed depth layer only, never with generated AI sea. */
  bathymetry?: "normal" | "vivid";
  /** Retain verified-looking AI water only inside the registered ocean. */
  generatedWater?: boolean;
  /** A local artwork touch-up: only the immediate shoreline is changed. */
  shoreOnly?: boolean;
  masks?: readonly WorldMask[];
  /** River paths in this output frame, not the original map. */
  rivers?: readonly {pts: Pt[]}[];
};

const clamp = (t:number) => Math.max(0,Math.min(t,1));
function smooth(t:number) { t=clamp(t); return t*t*(3-2*t); }
const mix = (a:number,b:number,t:number) => a+(b-a)*t;

export function oceanProfile(view:OceanView,pixels:number) {
  const span=scaleWidthKm(view.scale,view.spanKm)??150;
  const kmPerPixel=span/(view.repaintWidth??pixels);
  const level=mapDetailLevel(view.scale,span);
  const surf=level==="local"&&kmPerPixel<=.005;
  // Draw a smaller part of the depth range as the field of view narrows.
  // The shore is the only measured depth contour. Everything else is visual.
  const shelfKm=Math.min(70,Math.max(.16,.093*span**.83));
  return {span,kmPerPixel,level,surf,shelfKm};
}

// Exact Euclidean distance to the continental union. Horizontal sweeps
// followed by the lower envelope of squared-distance parabolas down each
// column avoid the octagonal halos of a chamfer filter around small islands.
// Land (including lake basins) is zero. Positive values are eighths of a pixel.
export function offshoreDistance(w:number,h:number,continents:Pt[][],wrap=false) {
  if(!Number.isInteger(w)||!Number.isInteger(h)||Math.min(w,h)<2||
    Math.max(w,h)>8192||w*h>16777216)throw Error("This map exceeds the ocean preview limit.");
  const d=new Uint16Array(w*h);
  for(let top=0;top<h;top+=128) {
    const rows=Math.max(2,Math.min(128,h-top));
    const rings=continents.map(ring=>ring.map(([x,y]):Pt=>[x,(y*h-top)/rows]));
    const land=plannedLandMask({landmasses:rings,lakes:[]},w,rows);
    for(let y=0;y<Math.min(h-top,rows);y++){
      const row=(top+y)*w;
      let last=-32768, first=w;
      for(let x=0;x<w;x++) {
        if(land[y*w+x]){last=x;first=Math.min(first,x);}
        d[row+x]=x-last;
      }
      let next=wrap&&first<w?w+first:32768;
      for(let x=w-1;x>=0;x--){
        if(!d[row+x])next=x;
        d[row+x]=Math.min(d[row+x],next-x,wrap&&last>=0?x+w-last:32768);
      }
    }
  }
  const sites=new Int32Array(h),cut=new Float64Array(h),f=new Float64Array(h);
  for(let x=0;x<w;x++){
    let k=0;
    cut[0]=-Infinity;sites[0]=0;f[0]=d[x]*d[x];
    for(let y=1;y<h;y++){
      const a=d[y*w+x];
      f[y]=a*a+y*y;
      let s;
      for(;;){
        const p=sites[k];
        s=(f[y]-f[p])/(2*(y-p));
        if(s>cut[k])break;
        k--;
      }
      sites[++k]=y;cut[k]=s;
    }
    cut[k+1]=Infinity;k=0;
    for(let y=0;y<h;y++) {
      while(cut[k+1]<y)k++;
      const p=sites[k];
      d[y*w+x]=Math.min(65535,Math.round(8*Math.sqrt(Math.max(0,f[p]+y*(y-2*p)))));
    }
  }
  return d;
}

// A fixed, periodic noise table keeps the map stable across repeat renders
// and the antimeridian. Sample in map coordinates, never screen coordinates.
const field=(()=>{
  let seed=187;
  return Float32Array.from({length:65536},()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return seed/4294967296-.5;
  });
})();
function noise(x:number,y:number,period=256){
  const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
  const a=i&(period-1)&255,b=(i+1)&(period-1)&255,c=(j&255)<<8,e=((j+1)&255)<<8;
  return mix(mix(field[c+a],field[c+b],u),mix(field[e+a],field[e+b],u),v);
}

// Only mapped river courses reaching real seawater seed a plume. Clip at
// the current frame so a river outside a selection cannot affect the image.
function riverMouths(paths:OceanView["rivers"],d:Uint16Array,w:number,h:number) {
  const out:{x:number;y:number}[]=[];
  for(const path of paths??[])for(const pts of clipDetailGeometry(path.pts,"line",[1,0,0,0,1,0])){
    let dry=false;
    const initial=out.length;
    for(let i=1;i<pts.length;i++){
      const [a,b]=pts[i-1],[u,v]=pts[i];
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(u-a)*w,Math.abs(v-b)*h)));

      for(let j=0;j<=steps;j++){
        const x=Math.floor(mix(a,u,j/steps)*w),y=Math.floor(mix(b,v,j/steps)*h);
        if(x<0||x>=w||y<0||y>=h){dry=false;continue;}
        const dist=d[y*w+x];
        if(dry&&dist){out.push({x,y});break;}
        dry=!dist;
      }
      if(out.length!==initial)break;
    }
  }
  return out;
}

function sample(a:Int8Array,i:number,w:number,u:number,v:number){
  return .01*mix(mix(a[i],a[i+1],u),mix(a[i+w],a[i+w+1],u),v);
}

// The source reference and the final satellite shader must agree on where
// masks fade. A current bends the falloff without moving any control point
// or pulling a neighbouring mark into the frame.
export function oceanPaint(w:number,h:number,masks:readonly WorldMask[],crop?:Rect) {
  const zones=oceanZones(w,h,masks,crop,(x,y)=>{
    const bend=noise(x*32,y*32,32);
    const stream=noise(x*64+bend,y*128+2*bend,64);
    return clamp(.5+.68*bend+stream+.52*noise(x*256+stream,y*384+bend));
  });
  if(!zones)return null;
  // Reuse one sample for the three signed channels in the inner pixel loop.
  const out={depth:0,reef:0,magic:0};
  return (x:number,y:number)=>{
    const X=Math.max(0,Math.min(zones.width-1.00001,(x+.5)*zones.width/w-.5));
    const Y=Math.max(0,Math.min(zones.height-1.00001,(y+.5)*zones.height/h-.5));
    const ix=Math.floor(X),iy=Math.floor(Y),p=iy*zones.width+ix;
    out.depth=sample(zones.depth,p,zones.width,X-ix,Y-iy);
    out.reef=sample(zones.reef,p,zones.width,X-ix,Y-iy);
    out.magic=sample(zones.magic,p,zones.width,X-ix,Y-iy);
    return out;
  };
}

/** Conservative true-colour water filter; never used to locate a coastline. */
export function generatedOceanConfidence(r:number,g:number,b:number,a:number) {
  if(a<250||Math.max(r,g,b)<28)return 0;
  return smooth((Math.min(g,b)-r-8)/22)*smooth((b-g*.7)/25)*smooth((Math.max(g,b)-28)/30);
}

// Only the narrow water-side transition needs adjacent terrain. Keep a
// bounded halo so mobile exports do not allocate a second full image.
export const SHORE_SAMPLE_HALO=20;
export type ShoreSource={top:number;data:Uint8ClampedArray};

/** Sample dry terrain immediately behind the shoreline, using a distance
 * gradient rather than using colour to decide where land is located. */
function shoreContact(source:ShoreSource,w:number,h:number,d:Uint16Array,x:number,y:number,raw:number,wrap:boolean){
  const col=(u:number)=>wrap?(u+w)%w:Math.max(0,Math.min(w-1,u));
  const at=(u:number,v:number)=>d[Math.max(0,Math.min(h-1,v))*w+col(u)];
  const u=at(x+1,y)-at(x-1,y),v=at(x,y+1)-at(x,y-1),len=Math.hypot(u,v);
  if(!len)return null;
  const reach=raw/8+1.4;
  const X=Math.round(x-u/len*reach),Y=Math.round(y-v/len*reach);
  const rows=source.data.length/(w*4);
  let r=0,g=0,b=0,total=0,wr=0,wg=0,wb=0,water=0;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    const a=col(X+dx),q=Y+dy;
    if(q<source.top||q>=source.top+rows||q<0||q>=h||at(a,q))continue;
    const i=((q-source.top)*w+a)*4,red=source.data[i],green=source.data[i+1],blue=source.data[i+2];
    if(source.data[i+3]<250)continue;
    const weight=1/(1+dx*dx+dy*dy);
    // A high-resolution render may place real blue water slightly inside a
    // coarse registered outline. Do not paint a second beach over that blue
    // contact or snap its colour to the procedural ocean at the vector edge.
    // This is a colour sample only, never a new land/water classification.
    const blueWater=blue>red+18&&blue>=green*.87&&green>red+4;
    if(blueWater||generatedOceanConfidence(red,green,blue,255)>.25){
      wr+=red*weight;wg+=green*weight;wb+=blue*weight;water+=weight;
    }else{r+=red*weight;g+=green*weight;b+=blue*weight;total+=weight;}
  }
  if(!total&&!water)return null;
  return {
    substrate:total&&water<total*.8?{r:r/total,g:g/total,b:b/total}:null,
    water:water?{r:wr/water,g:wg/water,b:wb/water,share:water/(total+water)}:null,
  };
}

/** The visible seabed melts into the water column rather than drawing a
 * uniform beige or turquoise stroke. Width is physically bounded (with
 * a subpixel minimum for orbital artwork), not a proportion of an island. */
export function shoreTransition(pxKm:number){
  return Math.min(10,Math.max(2.4,.035/Math.max(.0001,pxKm)));
}

/** Rebuild water at the final raster resolution after the geography lock.
 * Geography alone determines where sea is allowed. Optionally blend suitable
 * generated water texture into this registered ocean, never into land. */
export function oceanSurface(w:number,h:number,continents:Pt[][],view:OceanView) {
  const {span,level,surf,shelfKm}=oceanProfile(view,w);
  const frame=view.repaintWidth?view.crop:undefined;
  const dx=frame?frame.x1-frame.x0:1,dy=frame?frame.y1-frame.y0:1;
  const W=w/dx,H=h/dy, left=(frame?.x0??0)*W,top=(frame?.y0??0)*H;
  const orbital=view.scale==="world";
  const distance=offshoreDistance(w,h,continents,orbital&&!frame);
  const paint=oceanPaint(w,h,view.masks??[],view.crop);
  const mouths=riverMouths(view.rivers,distance,w,h);
  const pxKm=span/W;
  const shelf=Math.max(1.15,shelfKm/pxKm);
  const transitionWidth=shoreTransition(pxKm);
  // A small raster-space allowance is for colour continuity only. It is
  // not a larger physical beach and does not change registered geography.
  const seamWidth=Math.min(SHORE_SAMPLE_HALO-4,Math.max(8,transitionWidth*1.8));
  const plume=Math.max(2,Math.min(.16*W,14/pxKm,shelf*1.8));
  const near=level==="wide"?0:1-smooth((Math.log10(span)-.5)/2.3);
  const wave=.056/pxKm;
  const resolved=surf?smooth((.006-pxKm)/.004):0;
  const deepFreq=level==="wide"?8:4;
  // The distance gradient points out to sea. Sample the fetch on that
  // bearing to avoid multiple bright breakers inside sheltered narrows.
  const at=(x:number,y:number)=>distance[Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x)))]*.125;
  const probe=Math.min(Math.max(2,wave*.42),w*.065);
  function fetchAt(x:number,y:number) {
    const u=(at(x+probe,y)-at(x-probe,y))/(2*probe);
    const v=(at(x,y+probe)-at(x,y-probe))/(2*probe);
    const near=at(x+u*probe*2,y+v*probe*2),far=at(x+u*probe*5,y+v*probe*5);
    return smooth((near*.7+far*.3)/probe-.45);
  }
  return function shade(data:Uint8ClampedArray,y0:number,generated?:Uint8ClampedArray,shore?:ShoreSource){
    const useGenerated=view.generatedWater&&generated?.length===data.length;
    const rows=data.length/(4*w);
    let count=0;
    for(let row=0;row<rows;row++){
      const y=y0+row;
      const sy=(top+y)/Math.max(1,H-1),t=sy*H/W;
      const latitude=orbital?Math.sin(Math.PI*sy):1;
      const worldY=view.crop?mix(view.crop.y0,view.crop.y1,(y+.5)/h):(y+.5)/h;
      const frozen=view.polarSettings&&(worldY<.11||worldY>.89);
      const localMouths=mouths.filter(p=>Math.abs(y-p.y)<plume);
      for(let x=0;x<w;x++){
        const raw=distance[y*w+x],i=(row*w+x)*4;
        if(!raw||data[i+3]<250)continue;
        if(frozen&&polarIceAt(view.polarSettings,view.crop?mix(view.crop.x0,view.crop.x1,(x+.5)/w):(x+.5)/w,worldY))continue;
        const dist=raw*.125-.5;
        // No changed water at all beyond the narrow shore during a free
        // touch-up. Crossfade to the existing artwork before reaching that edge.
        const touchup=view.shoreOnly?1-smooth((dist-transitionWidth*.75)/(Math.max(seamWidth,transitionWidth*2)-transitionWidth*.75)):1;
        if(!touchup)continue;
        const s=(x+left)/Math.max(1,W-1);
        const a=noise(s*deepFreq,t*deepFreq+13,deepFreq);
        const b=noise(s*16+a,t*16+28,16);
        const warp=s+(.032*a+.014*b),v=t+.032*b;
        const basin=noise(warp*8,v*8,8)+.34*noise(warp*32,v*32,32);
        const drift=latitude*(basin*13+a*7);
        let red=7+drift*.48,green=33+latitude*8+drift,blue=68+latitude*10+drift*1.36;
        const tint=paint?.(x,y);
        const depth=tint?.depth??0,reef=tint?.reef??0,magic=tint?.magic??0;
        const guidance=Math.min(1,Math.max(Math.abs(depth),Math.abs(reef),Math.abs(magic)));
        const contact=shore&&dist<seamWidth&&!view.bathymetry?shoreContact(shore,w,h,distance,x,y,raw,orbital&&!frame):null;
        const substrate=dist<transitionWidth*1.5?contact?.substrate:null;
        if(dist<shelf*7||depth||reef||magic||surf&&dist<wave*5){
          const swash=noise(warp*64,v*64,64);
          const fine=noise(warp*256+swash,v*256+b);
          const detail=noise(s*1024+fine,t*1024+swash);
          const banks=clamp(.51+a*.8+b*.58+swash*.35+fine*.18+detail*.08);
          const extent=shelf*(.17+1.72*banks*banks+near*(1.28-.62*banks));
          const offshore=dist/extent;
          // Connect banks and reefs to existing shoal structure. Darker
          // channels crossing a painted area break up long uniform bands.
          const bankFlow=depth||reef||magic?smooth(.53+swash*.82+fine*.32+
            noise(warp*32+b,v*64+a,32)*1.35):1;
          const shallow=Math.max(0,-reef)*(.38+.62*bankFlow);
          const coral=Math.max(0,reef)*(.11+.89*bankFlow);
          const flat=Math.max(0,depth)*(.5+.5*bankFlow),abyss=Math.max(0,-depth);
          const mottling=swash*.55+fine*.52+detail*.2;
          const patch=smooth((.36+mottling)*1.7);
          const falloff=smooth((7-dist/shelf)/3);
          const transition=falloff/(1+offshore*offshore*1.1);
          const edge=falloff/(1+offshore*4.8);
          const bank=clamp((transition*.95+edge*.08)*(1-abyss*.93)+flat*(.57+patch*.25)+shallow*.9+coral*(.48+.5*patch));
          const clarity=(orbital ? .18+.82*latitude : 1)*clamp(.16+banks*.92+.4*near);
          const shelfTone=bank*(.5+clarity*.56);
          const sand=clamp((edge*(.22+near*.81)+shallow*.68+coral*patch*.84)*(1-abyss))*clarity;
          const current=(mottling+detail*.14)*(10+near*16)*bank;
          red+=shelfTone*6+sand*73+current*.7;
          green+=shelfTone*(80+near*30)+sand*66+current;
          blue+=shelfTone*65+sand*46+current*.85;
          // High-orbit bathymetry is a subtle tonal change, not dark
          // brush-shaped trenches cut into the ocean photograph.
          const abyssTone=abyss*(orbital?.48:1);
          red-=abyssTone*3;green-=abyssTone*13;blue-=abyssTone*15;
          // Sediment and the visible bed soften the waterline in sheltered
          // shallows. Vary the reach along the shore and leave exposed
          // deep water darker. The effect never crosses the dry stencil.
          const reach=Math.min(16,1.8+shelf*.095)*(1.15+banks+mottling*.58);
          const washContact=.36*smooth(1-dist/(1.55+.85*banks));
          const wash=clamp(washContact+smooth(1-dist/reach)*(.27+.41*banks)*(.38+.62*clarity))
            *(1-abyss)*(orbital?latitude:1);
          const waterWash=wash*(contact?.water&&contact.water.share>.55 ? .08 : substrate ? .35 : 1);
          red=mix(red,151+15*detail,waterWash);
          green=mix(green,191+10*detail,waterWash);
          blue=mix(blue,175+6*detail,waterWash);
          if(coral>0){
            const lace=coral*smooth((Math.abs(fine+detail*.45)-.12)*5);
            red+=lace*38;green+=lace*31;blue+=lace*21;
          }
          for(const mouth of localMouths){
            const u=(x-mouth.x)/plume,vv=(y-mouth.y)/plume;
            const reach=Math.sqrt(u*u+vv*vv);
            const sediment=smooth((1-reach)*(.95+mottling*.8))*.79;
            red=mix(red,153,sediment);green=mix(green,176,sediment);blue=mix(blue,150,sediment);
          }
          if(surf&&dist<wave*5) {
            // A swell bends towards the coast. Break it into discontinuous
            // crests and a trailing lace of foam, fading in sheltered inlets.
            const X=(left+x)/wave,Y=(top+y)/wave;
            const r=dist/wave;
            const rough=noise(X*13,Y*13)+.6*noise(X*27,Y*27)+.36*noise(X*56,Y*56);
            const swell=noise(X*.46+3,Y*.46+1);
            const rolling=(at(x+probe,y)+at(x-probe,y)+at(x,y+probe)+at(x,y-probe))*.25;
            const swellDist=mix(dist,rolling,.84*smooth(r));
            const phase=swellDist/wave*(1.05+.15*swell)+.36*swell+.13*noise(X*1.3,Y*1.3)+.051*rough;
            const exposure=fetchAt(x,y);
            const crest=phase+.06-Math.floor(phase+.06);
            const reach=Math.min(1,smooth((3.5-r)*.55)+.18)*smooth(5-r)*exposure;
            const breaking=smooth((.3+swell*.58+noise(X*1.8,Y*1.8)*.56+rough*.58)*2);
            const head=smooth(1-Math.abs(crest-.11)/.105);
            const wash=smooth(1-crest/.52)*smooth(crest/.08)*smooth((rough+.16)*2.3);
            const trail=smooth((rough+.2)*1.45)*smooth((.84-crest)*2)*smooth(crest/.3);
            const foam=resolved*clamp((head*.77+wash*.82+trail*.45)*breaking*reach+smooth(1-r/.19)*(.45+rough*.56));
            const caustics=(noise(X*40+rough,Y*37)+rough*.83)*13;
            const shadow=24*smooth(1-Math.abs(crest-.025)/.064)*breaking*reach;
            const light=resolved*(caustics-shadow)*smooth(5-r);
            red+=light;green+=light;blue+=light;

            red=mix(red,226,foam);green=mix(green,248,foam);blue=mix(blue,247,foam);
          }
          if(magic){
            // Indigo and cyan filaments move with the underlying banks.
            // Even at full strength preserve depth and the shoal texture.
            const tendril=noise(warp*128+.6*bankFlow+.16*fine,v*256+1.7*swash+.2*fine,128);
            const iridescence=smooth(.43+1.25*tendril+.84*mottling);
            const m=Math.abs(magic)*(.11+.38*iridescence+.13*patch)*(.52+.48*bankFlow);
            red=mix(red,magic>0?55:46,m);
            green=mix(green,magic>0?76+iridescence*49:77,m);
            blue=mix(blue,magic>0?166+iridescence*22:116,m);
          }
        }
        if(orbital&&latitude<.17&&!depth&&!magic&&!reef){
          const polar=smooth(latitude/.17);
          red=mix(7,red,polar);green=mix(33,green,polar);blue=mix(68,blue,polar);
        }
        if(view.bathymetry){
          const source=view.bathymetry==="normal" ? .58 : .35;
          red=mix(red,data[i],source);
          green=mix(green,data[i+1],source);
          blue=mix(blue,data[i+2],source);
        }
        if(useGenerated&&generated&&!view.bathymetry){
          const confidence=generatedOceanConfidence(generated[i],generated[i+1],generated[i+2],generated[i+3]);
          const coastal=1-smooth((dist-shelf*.6)/(shelf*3.4));
          // Let the shoreline treatment survive the AI water blend. At
          // the waterline there may be real wet sediment, not just blue sea.
          const shoreBlend=substrate ? .24+.76*smooth(dist/transitionWidth) : 1;
          // At planetary scale, reduce the transfer of broad AI colour
          // blocks and avoid a sudden switch from generated ocean to
          // procedural water exactly at a marine-mask edge. Coastal
          // texture remains stronger than the distant open sea.
          const transfer=orbital?.25+.27*coastal:.60+.25*coastal;
          const guideInfluence=orbital?.28:.75;
          const amount=confidence*transfer*shoreBlend*(1-guideInfluence*guidance)*(orbital?smooth(latitude/.17):1);
          red=mix(red,generated[i],amount);green=mix(green,generated[i+1],amount);blue=mix(blue,generated[i+2],amount);
        }
        if(substrate){
          const {r,g,b}=substrate;
          const luma=.3*r+.59*g+.11*b;
          const sand=smooth((r-g+9)/30)*smooth((g-b+2)/35)*smooth((luma-65)/90);
          const warm=smooth((r-b)/42);
          // Sand and fine sediment can extend farther underwater; rocky or
          // vegetated banks keep a narrower, darker water contact. Tint the
          // material by water, never copy a strip of opaque dry land.
          const irregular=.82+.36*noise(warp*128,v*128,128);
          const reach=transitionWidth*(.45+.85*sand)*irregular;
          const bed=(1-smooth(dist/Math.max(1,reach)))*(.16+.25*sand);
          const contact=.48*(1-smooth(dist/1.7));
          const amount=(contact+(1-contact)*bed)*(1-.85*guidance)*(1-Math.max(0,-depth))*(orbital?smooth(latitude/.17):1);
          red=mix(red,mix(luma,r,.55)*(.88+.12*warm),amount);
          green=mix(green,mix(luma,g,.55)*.92+12,amount);
          blue=mix(blue,mix(luma,b,.45)*.8+23,amount);
        }
        if(contact?.water&&(!view.shoreOnly||generatedOceanConfidence(data[i],data[i+1],data[i+2],data[i+3])>.1)){
          const wet=contact.water;
          // Let the actual underwater colour bridge the stencil. Fade over
          // a short irregular distance into existing offshore texture instead
          // of drawing a straight contrasting translucent-looking strip.
          const irregular=.84+.26*noise(warp*128,v*128,128);
          const reach=seamWidth*irregular;
          const amount=smooth((wet.share-.35)/.55)*(1-smooth(dist/reach))*(1-.75*guidance)*(orbital?smooth(latitude/.17):1);
          red=mix(red,wet.r,amount);green=mix(green,wet.g,amount);blue=mix(blue,wet.b,amount);
        }
        if(view.shoreOnly){
          red=mix(data[i],red,touchup);green=mix(data[i+1],green,touchup);blue=mix(data[i+2],blue,touchup);
        }
        if(orbital&&!frame&&x===w-1&&!paint&&!view.shoreOnly){
          // Exact closure for open-water rows, including coastal shelves.
          if(distance[y*w]&&data[row*w*4+3]===255){
            red=data[row*w*4];green=data[row*w*4+1];blue=data[row*w*4+2];
          }
        }
        data[i]=red;data[i+1]=green;data[i+2]=blue;data[i+3]=255;
        count++;
      }
    }
    return count;
  };
}
