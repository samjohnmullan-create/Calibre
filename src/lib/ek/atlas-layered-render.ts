import type {WorldPlan} from "./world-plan";
import {physicalGrid,plannedLandMask} from "./world-geography";
import {modelOceanDepths} from "./world-geology";
import {classifyBiome,NATURAL_BIOMES,FANTASY_BIOMES,temperatureC,bandMoisture,latAt} from "./climate";
import {environmentalLandColor,environmentalWaterColor,visualCoastDistances,visualDepthAt,type AtlasEnvironmentStyle} from "./atlas-environment-style";
import {biomeBlendField,biomeColorWeight,biomeTransitionNoise} from "./atlas-biome-blend";
import {coastalMaterialFields,coastalMaterialColor} from "./atlas-coastal-materials";
import {planBiomeDef} from "./world-plan";
import {polarIceAt,POLAR_ICE_RGB} from "./polar-settings";
import {isWater} from "./landmass";
import {elevColor} from "./elevation";
import {SURFACE_RAMPS} from "./globe-survey";

export const layeredStyles=["builtin:satellite","builtin:painted","builtin:topographic","builtin:parchment","builtin:modern","builtin:sketch"] as const;
export type LayeredStyle=typeof layeredStyles[number];
export function layeredStyleRef(ref:string):LayeredStyle{return layeredStyles.includes(ref as LayeredStyle)?ref as LayeredStyle:"builtin:painted";}
export type LayeredRaster={width:number;height:number;water:Uint8ClampedArray;land:Uint8ClampedArray;mainland:Uint8Array;wet:Uint8Array;style:LayeredStyle;shoreMaterials?:Uint8Array};
const clamp=(v:number,a=0,b=1)=>Math.min(b,Math.max(a,v));
type RGB=[number,number,number];
const mix=(a:ArrayLike<number>,b:ArrayLike<number>,t:number):RGB=>[0,1,2].map(k=>a[k]*(1-t)+b[k]*t) as RGB;
const hex=(v:string):RGB=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16)) as RGB;
function sample(field:Float32Array,w:number,h:number,x:number,y:number,wrap=true){
 const px=x*w-.5,py=y*h-.5,x0=Math.floor(px),y0=Math.floor(py),dx=px-x0,dy=py-y0;
 const at=(u:number,v:number)=>field[Math.max(0,Math.min(h-1,v))*w+(wrap?(u+w)%w:Math.max(0,Math.min(w-1,u)))];
 return (at(x0,y0)*(1-dx)+at(x0+1,y0)*dx)*(1-dy)+(at(x0,y0+1)*(1-dx)+at(x0+1,y0+1)*dx)*dy;
}
function grain(x:number,y:number,seed:number){let v=seed^Math.imul(x,374761393)^Math.imul(y,668265263);v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967295-.5;}
function textureNoise(x:number,y:number,z:number,seed:number){
 const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),smooth=(t:number)=>t*t*(3-2*t),u=smooth(x-ix),v=smooth(y-iy),w=smooth(z-iz);
 let n=0;for(let dz=0;dz<2;dz++)for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)n+=grain(ix+dx,iy+dy,seed^Math.imul(iz+dz,1597334677))*(dx?u:1-u)*(dy?v:1-v)*(dz?w:1-w);
 return n*2;
}
/** Separate opaque ocean and terrestrial texture passes. Exact vector land,
 * lakes and rivers are composited by the browser renderer afterwards. AI
 * artwork can contribute a bounded luminance texture, never its geometry. */
export function layeredRaster(plan:WorldPlan,styleRef:string,longest=1024,texture?:Uint8ClampedArray,environment?:AtlasEnvironmentStyle):LayeredRaster{
 if(!plan.landmasses?.length)throw Error("An approved land layer is required.");
 const width=Math.min(1024,Math.max(128,Math.round(longest/2)*2)),height=width/2,style=layeredStyleRef(styleRef);
 const g=physicalGrid(plan,2,true,256),depth=modelOceanDepths(plan,2,true,environment?512:256);
 const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},width,height),wet=plannedLandMask(plan,width,height);
 const land=new Uint8ClampedArray(width*height*4),water=new Uint8ClampedArray(land.length),seed=plan.coastlineSeed??plan.geology?.seed??2718;
 const parchment=style==="builtin:parchment"||style==="builtin:sketch",topo=style==="builtin:topographic",modern=style==="builtin:modern",satellite=style==="builtin:satellite";
 const colorful=!!environment&&!parchment&&!topo&&!modern;
 const coastDistances=environment?visualCoastDistances(mainland,width,height):undefined;
 const shores=environment&&colorful&&environment.coastalMaterials!=="off"?coastalMaterialFields(plan,mainland,width,height):undefined;
 const shoreMaterials=shores?new Uint8Array(width*height):undefined;
 const cellKm=(plan.spanKm??40000)/width;
 const variationAt=(u:number,v:number)=>{const lat=(.5-v)*Math.PI,lon=u*2*Math.PI,c=Math.cos(lat);return textureNoise(c*Math.cos(lon)*9,c*Math.sin(lon)*9,Math.sin(lat)*9,seed+827);};
 const colors=new Map<string,RGB>();
 const colorOf=(color:string)=>{if(!colors.has(color))colors.set(color,hex(color));return colors.get(color)!;};
 // Blend natural biome colours across neighbouring land cells, not ocean
 // cells. Explicit authored zones are applied separately at full resolution.
 const naturalColors=new Float32Array(g.land.length*3);
 for(let i=0;i<g.land.length;i++)if(g.land[i]){const biome=classifyBiome(g.temperature[i],g.rain[i],g.heightM[i]),base=colorOf(biome.color);naturalColors.set(environment&&colorful?environmentalLandColor(biome.id,base,variationAt((i%g.width+.5)/g.width,(Math.floor(i/g.width)+.5)/g.height),g.rain[i],environment):base,i*3);}
 const naturalAt=(u:number,v:number,fallback:RGB):RGB=>{
  const px=u*g.width-.5,py=v*g.height-.5,x0=Math.floor(px),y0=Math.floor(py),dx=px-x0,dy=py-y0;
  const color:RGB=[0,0,0];let weight=0;
  for(let yy=0;yy<2;yy++)for(let xx=0;xx<2;xx++){
   const i=Math.max(0,Math.min(g.height-1,y0+yy))*g.width+(x0+xx+g.width)%g.width;
   if(!g.land[i])continue;const w=(xx?dx:1-dx)*(yy?dy:1-dy);weight+=w;for(let k=0;k<3;k++)color[k]+=naturalColors[3*i+k]*w;
  }
  return weight>1e-6?color.map(c=>c/weight) as RGB:fallback;
 };
 const sampleDry=(field:Float32Array,u:number,v:number,fallback:number)=>{
  const px=u*g.width-.5,py=v*g.height-.5,x0=Math.floor(px),y0=Math.floor(py),dx=px-x0,dy=py-y0;
  let sum=0,weight=0;
  for(let yy=0;yy<2;yy++)for(let xx=0;xx<2;xx++){const i=Math.max(0,Math.min(g.height-1,y0+yy))*g.width+(x0+xx+g.width)%g.width;if(!g.land[i])continue;const w=(xx?dx:1-dx)*(yy?dy:1-dy);sum+=field[i]*w;weight+=w;}
  return weight>1e-6?sum/weight:fallback;
 };
 const naturalZones=biomeBlendField(plan,wet,width,height,false),fantasyZones=biomeBlendField(plan,wet,width,height,true);
 const naturalDefs=naturalZones.kinds.map(id=>{const own=plan.customBiomes?.find(c=>c.id===id);return own?planBiomeDef(own):NATURAL_BIOMES.find(c=>c.id===id);});
 const fantasyColors=fantasyZones.kinds.map(id=>plan.customBiomes?.find(c=>c.id===id)?.color??FANTASY_BIOMES.find(c=>c.id===id)?.color);
 const customIds=new Set(plan.customBiomes?.map(c=>c.id)??[]);
 const textureAt=(i:number,landHere:boolean)=>{
  if(!texture||texture.length!==land.length)return 0;
  const k=i*4;if(texture[k+3]<250||isWater(texture[k],texture[k+1],texture[k+2])===landHere)return 0;
  const x=i%width,y=Math.floor(i/width),lum=(j:number)=>(texture[j*4]*.2126+texture[j*4+1]*.7152+texture[j*4+2]*.0722)/255;
  const around=(lum(y*width+(x+width-4)%width)+lum(y*width+(x+4)%width)+lum(Math.max(0,y-4)*width+x)+lum(Math.min(height-1,y+4)*width+x))/4;
  // Only small local contrast, not the source image's coast, colour,
  // labels, elevation or large-scale gradients, is used.
  return clamp((lum(i)-around)*.26,-.07,.07);
 };
 for(let y=0;y<height;y++){
  const v=(y+.5)/height,lat=(.5-v)*Math.PI,cosLat=Math.cos(lat),z=Math.sin(lat);
  for(let x=0;x<width;x++){
   const u=(x+.5)/width,i=y*width+x,k=i*4,lon=u*2*Math.PI,a=cosLat*Math.cos(lon),b=cosLat*Math.sin(lon);
   const rough=.50*textureNoise(a*22,b*22,z*22,seed)+.32*textureNoise(a*83,b*83,z*83,seed+31)+.18*textureNoise(a*220,b*220,z*220,seed+77);
   const detail=grain(x,y,seed);
   const modeled=depth?sample(depth.depthM,depth.width,depth.height,u,v):3600;
   const shore=coastDistances?visualDepthAt(Math.max(0,coastDistances[i]-.5)*cellKm):modeled;
   // Fine island shelves survive even when an island is smaller than the
   // bathymetry grid. Keep the model offshore; only refine its visual shore.
   const d=coastDistances?(depth?mix([modeled,0,0],[shore,0,0],clamp(1-Math.max(0,coastDistances[i]-2)/8))[0]:shore):modeled,deep=Math.sqrt(clamp(d/4600));
   let ocean:RGB=parchment?mix([181,193,175],[120,152,157],deep):modern?mix([157,207,218],[74,132,177],deep):mix([66,143,155],[17,42,70],deep);
   if(environment&&colorful)ocean=environmentalWaterColor(d,latAt(plan.latitudes,v),rough,environment);
   if(polarIceAt(plan.polarSettings,u,v)&&(!environment||!mainland[i]))ocean=[...POLAR_ICE_RGB];
   const oshade=1+rough*.021+detail*.025+textureAt(i,false);
   water.set([ocean[0]*oshade,ocean[1]*oshade,ocean[2]*oshade,255],k);
   if(!mainland[i])continue;
   const latitude=latAt(plan.latitudes,v),alt=Math.max(0,environment?sampleDry(g.heightM,u,v,0):sample(g.heightM,g.width,g.height,u,v)),temp=environment?sampleDry(g.temperature,u,v,temperatureC(latitude,alt)):sample(g.temperature,g.width,g.height,u,v),rain=Math.max(0,environment?sampleDry(g.rain,u,v,bandMoisture(latitude)*1900):sample(g.rain,g.width,g.height,u,v));
   const nearest=Math.min(g.height-1,Math.floor(v*g.height))*g.width+Math.min(g.width-1,Math.floor(u*g.width));
   const biome=classifyBiome(temp,rain,alt),authored=naturalDefs[naturalZones.labels[i]],anomaly=fantasyColors[fantasyZones.labels[i]];
   const base=colorOf(biome.color),variation=environment?variationAt(u,v):0;
   const boundaryNoise=naturalZones.distance[i]||fantasyZones.distance[i]?biomeTransitionNoise(x,y,width,height,seed):0;
   let rgb=naturalAt(u,v,environment&&colorful?environmentalLandColor(biome.id,base,variation,rain,environment):base);
   if(authored){
    const ownColor=colorOf(authored.color),material=environment&&colorful&&!customIds.has(authored.id)?environmentalLandColor(authored.id,ownColor,variation,rain,environment):ownColor;
    rgb=mix(rgb,material,biomeColorWeight(naturalZones,i,boundaryNoise));
   }
   if(parchment)rgb=mix([220,201,157],[157,125,87],clamp(alt/5000)*.65);
   else if(topo)rgb=elevColor(alt,SURFACE_RAMPS.elevation);
   else if(modern)rgb=mix(rgb,[239,230,199],.25);
   else {
    const rock=clamp((alt-950)/4000)*.76;
    rgb=mix(rgb,temp<0?[197,193,180]:environment?mix([112,111,106],[181,153,118],clamp(variation*.5+.5)):[156,139,112],rock);
    const snow=clamp((-temp+Math.max(0,alt-3300)/750)/9);
    if(snow>0)rgb=mix(rgb,[235,241,239],snow*.94);
    if(satellite)rgb=mix(rgb,[125,126,90],.10*(1-snow));
   }
   const du=1/g.width,dv=1/g.height;
   const ha=sample(g.heightM,g.width,g.height,u-du,v),hb=sample(g.heightM,g.width,g.height,u+du,v),hc=sample(g.heightM,g.width,g.height,u,v-dv),hd=sample(g.heightM,g.width,g.height,u,v+dv);
   const gradient=(hb-ha+hd-hc)/2;
   const textureStrength=environment&&colorful?({low:.7,medium:1,high:1.6}[environment.paletteRichness])*(biome.id.includes("forest")?1.2:1):1;
   const shade=clamp(1+gradient/2400,.58,1.34)+(rough*.065+detail*.055)*(parchment ? .55 : 1)*textureStrength+textureAt(i,true);
   // Fill all accepted mainland pixels. Model raster rounding near the
   // shore never changes the output land mask.
   if((!environment&&!g.land[nearest])||!wet[i])rgb=parchment?[215,199,158]:mix(rgb,[163,171,115],.28);
   if(anomaly)rgb=mix(rgb,colorOf(anomaly),((parchment||topo) ? .38 : .83)*biomeColorWeight(fantasyZones,i,boundaryNoise));
   let finalShade=shade;
   // Only the land side of permanent ocean coasts receives littoral
   // material. Keep inland lakes, custom/fantasy biomes and ice unchanged.
   if(shores&&shoreMaterials&&environment&&wet[i]&&shores.inland[i]>0&&shores.inland[i]<=Math.max(2,5*width/1024)){
    const nearby=[sampleDry(g.heightM,u-du,v,alt),sampleDry(g.heightM,u+du,v,alt),sampleDry(g.heightM,u,v-dv,alt),sampleDry(g.heightM,u,v+dv,alt),alt];
    const coast=coastalMaterialColor({base:rgb,distance:shores.inland[i],width,altitude:alt,relief:Math.max(...nearby)-Math.min(...nearby),temperature:temp,rain,biome:authored?.id??biome.id,variation:variation*.75+rough*.25,mouth:shores.mouths[i],protectedBiome:!!anomaly||!!authored&&customIds.has(authored.id),settings:environment});
    rgb=coast.color;shoreMaterials[i]=coast.material;
    // Avoid losing pale sand under dark relief shading; retain texture.
    finalShade=shade+(clamp(shade,.92,1.1)-shade)*coast.strength;
   }
   land.set([rgb[0]*finalShade,rgb[1]*finalShade,rgb[2]*finalShade,255],k);
  }
 }
 return {width,height,water,land,mainland,wet,style,...(shoreMaterials?{shoreMaterials}:{})};
}
